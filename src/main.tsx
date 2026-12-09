import { SSOJetProvider } from '@ssojet/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The API is served from this origin through Vite's proxy, so no baseUrl. */}
    <SSOJetProvider>
      <App />
    </SSOJetProvider>
  </StrictMode>,
)
