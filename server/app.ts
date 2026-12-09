import { requiresAuth, ssojet } from '@ssojet/hono'
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'

/**
 * The whole backend. `ssojet()` adds the four routes @ssojet/react uses:
 *   GET /auth/login     start login (accepts returnTo, connection_id, login_hint)
 *   GET /auth/callback  finish login, set the encrypted session cookie
 *   GET /auth/logout    clear the session
 *   GET /auth/session   who is signed in (JSON, never a token)
 */
export function createApp() {
  const app = new Hono()
  app.use('*', secureHeaders())
  app.use('*', ssojet())

  // An API route only a signed-in user can call. The browser sends the
  // session cookie; no token is handled in React.
  app.get('/api/profile', requiresAuth(), (c) => {
    const user = c.var.ssojet.user
    return c.json({ message: `Hello from the API, ${user?.name ?? user?.email ?? user?.sub}` })
  })

  return app
}
