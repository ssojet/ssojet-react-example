import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { CLIENT_ID, encodeCode, IDP_DOMAIN, USER } from './mock-idp.js'

const APP = `http://localhost:${process.env.E2E_WEB_PORT ?? 5179}`
const TOKENS = ['e2e-ACCESS-TOKEN', 'e2e-REFRESH-TOKEN']

/**
 * The browser half of the mock provider. Playwright only intercepts the first
 * request of a redirect chain, so this intercepts the app's own /auth/login:
 * the real backend answers it (setting its transaction cookie), and only the
 * identity provider's part, sign-in then redirect back with a code, is
 * simulated. It validates the authorize request as a real provider would and
 * records each one so tests can inspect it.
 */
async function mockAuthorize(context: BrowserContext) {
  const requests: URL[] = []
  await context.route(`${APP}/auth/login**`, async (route) => {
    const response = await route.fetch({ maxRedirects: 0 })
    const url = new URL(response.headers().location ?? '')
    if (url.host !== IDP_DOMAIN) {
      await route.fulfill({ response })
      return
    }
    requests.push(url)
    const q = url.searchParams
    const redirectUri = q.get('redirect_uri') ?? ''
    // What a real provider validates before issuing a code.
    if (
      q.get('client_id') !== CLIENT_ID ||
      q.get('response_type') !== 'code' ||
      q.get('code_challenge_method') !== 'S256' ||
      !q.get('code_challenge') ||
      !q.get('state') ||
      !q.get('nonce') ||
      redirectUri !== `${APP}/auth/callback`
    ) {
      await route.fulfill({ status: 400, body: 'bad authorize request' })
      return
    }
    const back = new URL(redirectUri)
    back.searchParams.set(
      'code',
      encodeCode({ nonce: q.get('nonce')!, challenge: q.get('code_challenge')!, redirectUri }),
    )
    back.searchParams.set('state', q.get('state')!)
    // Keep the backend's Set-Cookie (the login transaction); swap only the target.
    await route.fulfill({ response, headers: { ...response.headers(), location: back.toString() } })
  })
  return requests
}

async function sessionOf(page: Page) {
  const res = await page.request.get('/auth/session')
  return { res, body: await res.json(), text: await res.text() }
}

test('signed out: the home page offers login and /auth/session says so', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Log in with SSO' })).toBeVisible()
  const { res, body } = await sessionOf(page)
  expect(res.status()).toBe(200)
  expect(body).toEqual({ isAuthenticated: false, user: null })
  expect(res.headers()['cache-control']).toContain('no-store')
})

test('full login: SSO round trip, user shown, protected API works', async ({ page, context }) => {
  const authorize = await mockAuthorize(context)
  await page.goto('/')
  await page.getByRole('button', { name: 'Log in with SSO' }).click()

  await expect(page).toHaveURL(`${APP}/dashboard`)
  await expect(page.getByTestId('user-name')).toHaveText(USER.name)
  await expect(page.getByTestId('user-email')).toHaveText(USER.email)
  await expect(page.getByTestId('claims')).toContainText('"tenant_id": "acme"')
  expect(authorize).toHaveLength(1)

  await page.getByRole('button', { name: 'Call the protected API' }).click()
  await expect(page.getByTestId('api-message')).toHaveText(`Hello from the API, ${USER.name}`)
})

test('tokens never reach the browser', async ({ page, context }) => {
  await mockAuthorize(context)
  await page.goto('/dashboard')
  await expect(page.getByTestId('user-name')).toHaveText(USER.name)

  const { body, text } = await sessionOf(page)
  expect(body.isAuthenticated).toBe(true)
  for (const t of TOKENS) expect(text).not.toContain(t)
  expect(text).not.toMatch(/eyJ[\w-]+\.[\w-]+\./) // no JWT, so no ID token either

  const html = await page.content()
  for (const t of TOKENS) expect(html).not.toContain(t)

  // The session cookie is httpOnly: page scripts cannot read it.
  expect(await page.evaluate(() => document.cookie)).not.toContain('__ssojet_session')
  const cookie = (await context.cookies()).find((c) => c.name.startsWith('__ssojet_session'))
  expect(cookie?.httpOnly).toBe(true)
  expect(cookie?.sameSite).toBe('Lax')
})

test('a protected page sends a signed-out user to login and back', async ({ page, context }) => {
  const authorize = await mockAuthorize(context)
  await page.goto('/dashboard')
  await expect(page).toHaveURL(`${APP}/dashboard`)
  await expect(page.getByTestId('user-name')).toHaveText(USER.name)
  expect(authorize).toHaveLength(1)
})

test('logout ends the session for the app and the API', async ({ page, context }) => {
  await mockAuthorize(context)
  await page.goto('/dashboard')
  await expect(page.getByTestId('user-name')).toHaveText(USER.name)

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('button', { name: 'Log in with SSO' })).toBeVisible()
  expect((await sessionOf(page)).body.isAuthenticated).toBe(false)
  expect((await page.request.get('/api/profile')).status()).toBe(401)
})

test('login_hint is sent to the identity provider', async ({ page, context }) => {
  const authorize = await mockAuthorize(context)
  await page.goto('/')
  await page.getByLabel('Or continue with your work email').fill('ada@acme.test')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL(`${APP}/dashboard`)
  expect(authorize[0]?.searchParams.get('login_hint')).toBe('ada@acme.test')
})

test('an off-site returnTo cannot redirect the user away (open redirect)', async ({ page, context }) => {
  await mockAuthorize(context)
  for (const evil of ['https://evil.example/', '//evil.example/', '/\\evil.example']) {
    await page.goto(`/auth/login?returnTo=${encodeURIComponent(evil)}`)
    await page.waitForLoadState('networkidle')
    expect(new URL(page.url()).origin).toBe(APP)
  }
})

test('a forged state is refused and signs nobody in', async ({ page }) => {
  const res = await page.request.get('/auth/callback?code=x&state=forged', { maxRedirects: 0 })
  expect(res.status()).toBe(400)
  expect(await res.json()).toEqual({ error: 'authentication_failed' })
  expect((await sessionOf(page)).body.isAuthenticated).toBe(false)
})

test('a callback without the login transaction cookie is refused', async ({
  page,
  context,
  playwright,
}) => {
  // Capture a genuine code and state, then replay them from a client that
  // never started the login (CSRF / login fixation).
  let callback = ''
  await context.route(`${APP}/auth/login**`, async (route) => {
    const response = await route.fetch({ maxRedirects: 0 })
    const q = new URL(response.headers().location ?? '').searchParams
    const back = new URL(q.get('redirect_uri')!)
    const redirectUri = back.toString()
    back.searchParams.set(
      'code',
      encodeCode({ nonce: q.get('nonce')!, challenge: q.get('code_challenge')!, redirectUri }),
    )
    back.searchParams.set('state', q.get('state')!)
    callback = back.toString()
    await route.fulfill({ status: 200, body: 'stopped' })
  })
  await page.goto('/auth/login')
  expect(callback).not.toBe('')

  const stranger = await playwright.request.newContext() // no cookies at all
  const res = await stranger.get(callback, { maxRedirects: 0 })
  expect(res.status()).toBe(400)
  await stranger.dispose()
})

test('if the session never sticks, the app stops after one login redirect', async ({ page, context }) => {
  const authorize = await mockAuthorize(context)
  // Simulate a browser that refuses the session cookie: the backend always
  // answers "signed out", even right after a successful login.
  await context.route(`${APP}/auth/session`, (route) =>
    route.fulfill({ json: { isAuthenticated: false, user: null } }),
  )
  await page.goto('/dashboard')
  await expect(page.getByText('login did not complete')).toBeVisible()
  await page.waitForTimeout(1_000)
  expect(authorize).toHaveLength(1)
})

test('the session survives a page reload', async ({ page, context }) => {
  await mockAuthorize(context)
  await page.goto('/dashboard')
  await expect(page.getByTestId('user-name')).toHaveText(USER.name)
  await page.reload()
  await expect(page.getByTestId('user-name')).toHaveText(USER.name)
})

test('the protected API refuses a signed-out caller', async ({ request }) => {
  const res = await request.get('/api/profile')
  expect(res.status()).toBe(401)
  expect(await res.text()).not.toContain(USER.email)
})

test('logging out in one tab is picked up by another tab on focus', async ({ context }) => {
  await mockAuthorize(context)
  const tabA = await context.newPage()
  await tabA.goto('/')
  await tabA.getByRole('button', { name: 'Log in with SSO' }).click()
  await expect(tabA.getByTestId('user-name')).toHaveText(USER.name)

  const tabB = await context.newPage()
  await tabB.goto('/')
  await expect(tabB.getByRole('heading', { name: `Welcome back, ${USER.name}` })).toBeVisible()

  await tabA.getByRole('button', { name: 'Log out' }).click()
  await expect(tabA.getByRole('button', { name: 'Log in with SSO' })).toBeVisible()

  // Tab B still shows the old state until it is used again; then it re-checks.
  await tabB.waitForTimeout(5_200) // past the 5 s focus throttle
  await tabB.bringToFront()
  await tabB.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(tabB.getByRole('button', { name: 'Log in with SSO' })).toBeVisible()
})

test('a login the identity provider refuses fails safely, without echoing its text', async ({
  page,
  context,
}) => {
  // The IdP sends the user back with an error and attacker-controllable text.
  await context.route(`${APP}/auth/login**`, async (route) => {
    const response = await route.fetch({ maxRedirects: 0 })
    const q = new URL(response.headers().location ?? '').searchParams
    const back = new URL(q.get('redirect_uri')!)
    back.searchParams.set('error', 'access_denied')
    back.searchParams.set('error_description', '<script>window.__pwned=1</script>')
    back.searchParams.set('state', q.get('state')!)
    await route.fulfill({ response, headers: { ...response.headers(), location: back.toString() } })
  })
  const res = await page.goto('/auth/login')
  expect(res?.status()).toBe(400)
  const body = await page.content()
  expect(body).toContain('authentication_failed')
  expect(body).not.toContain('<script>window.__pwned')
  expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined()
  expect((await sessionOf(page)).body.isAuthenticated).toBe(false)
})

test('when the API is down, the app says so and does not loop to login', async ({
  page,
  context,
}) => {
  let loginHits = 0
  await context.route(`${APP}/auth/session`, (route) => route.abort('connectionrefused'))
  await context.route(`${APP}/auth/login**`, (route) => {
    loginHits++
    return route.abort()
  })
  await page.goto('/')
  await expect(page.getByText('Could not reach the API (network_error).')).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByText('login did not complete')).toBeVisible()
  await page.waitForTimeout(1_000)
  expect(loginHits).toBe(0)
})
