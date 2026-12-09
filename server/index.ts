import { serve } from '@hono/node-server'
import { createApp } from './app.js'

const port = Number(process.env.PORT ?? 8787)
serve({ fetch: createApp().fetch, port }, () => {
  console.log(`API on http://localhost:${port} (open the app at ${process.env.APP_BASE_URL})`)
})
