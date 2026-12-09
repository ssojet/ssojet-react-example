# SSOJet React example

A React app with enterprise SSO login, built with
[`@ssojet/react`](https://github.com/ssojet/ssojet-react) in the browser and
[`@ssojet/hono`](https://github.com/ssojet/ssojet-hono) on the server.

- Log in with your company's identity provider (SAML or OIDC, through SSOJet)
- Or enter a work email to be routed to the right provider
- A protected dashboard, and a protected API called with the session cookie
- No token or secret ever reaches the browser

```
src/        React app (Vite)          useAuth, SignedIn/SignedOut, ProtectedRoute
server/     Hono API                  ssojet() adds /auth/login, /callback, /logout, /session
e2e/        Playwright tests          the full login, against a mock identity provider
```

## Run it

You need Node 20+ and an SSOJet application.

1. In the SSOJet dashboard, create (or open) an application and add this
   redirect URI: `http://localhost:5173/auth/callback`
2. Configure and start:

   ```bash
   cp .env.example .env      # fill in SSOJET_DOMAIN, client ID and secret, session key
   npm install
   npm run dev
   ```

3. Open http://localhost:5173 and click **Log in with SSO**.

`npm run dev` starts the API on port 8787 and the app on 5173. Vite proxies
`/auth` and `/api` to the API, so the browser sees one origin: the session
cookie is first-party and no CORS setup is needed.

## How the pieces fit

```tsx
// src/main.tsx
<SSOJetProvider>
  <App />
</SSOJetProvider>

// src/App.tsx
<SignedOut><SignInButton returnTo="/dashboard">Log in with SSO</SignInButton></SignedOut>
<ProtectedRoute fallback={<p>Redirecting to login…</p>}><Profile /></ProtectedRoute>
login({ loginHint: email })    // route by email domain
```

```ts
// server/app.ts
app.use('*', ssojet())
app.get('/api/profile', requiresAuth(), (c) => c.json({ user: c.var.ssojet.user }))
```

## Deploying with the API on another origin

If the app and API are on different hosts (e.g. `app.example.com` and
`api.example.com`), pass `baseUrl="https://api.example.com"` to
`<SSOJetProvider>`, allow the app's origin with credentials on the API, and
keep both on the same registrable domain. Details in the
[`@ssojet/react` README](https://github.com/ssojet/ssojet-react#front-end-and-backend-on-different-origins).

## Tests

```bash
npx playwright install chromium
npm run test:e2e
```

The tests run the real API and app against a mock identity provider, on their
own ports (5179 and 8797). They cover the full login, logout, the protected
page and API, routing by email, and the security properties: tokens never
reach the browser, the session cookie is `httpOnly`, `returnTo` cannot
redirect off-site, a forged `state` or a replayed callback is refused, and a
session that never sticks stops after one login redirect.

## License

[MIT](./LICENSE)
