import { serve } from '@hono/node-server'
import { createApp } from '../server/app.js'
import { CLIENT_ID, CLIENT_SECRET, IDP_DOMAIN, installMockIdp } from './mock-idp.js'

// The real backend, pointed at the mock identity provider. Test-only values.
// Own ports, so the tests never collide with a dev server you have running.
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5179)
const API_PORT = Number(process.env.E2E_API_PORT ?? 8797)
process.env.SSOJET_DOMAIN = IDP_DOMAIN
process.env.SSOJET_CLIENT_ID = CLIENT_ID
process.env.SSOJET_CLIENT_SECRET = CLIENT_SECRET
process.env.SSOJET_SESSION_ENCRYPTION_KEY = 'e2e-session-key-0123456789abcdef-0123456789'
process.env.APP_BASE_URL = `http://localhost:${WEB_PORT}`

await installMockIdp()
serve({ fetch: createApp().fetch, port: API_PORT }, () => console.log(`e2e API ready on ${API_PORT}`))
