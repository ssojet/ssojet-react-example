import {
  ProtectedRoute,
  SignedIn,
  SignedOut,
  SignInButton,
  SignOutButton,
  useAuth,
  useUser,
} from '@ssojet/react'
import { type FormEvent, useState } from 'react'
import { Link, usePath } from './router'

export function App() {
  const path = usePath()
  return (
    <div className="page">
      <header>
        <Link to="/">SSOJet React example</Link>
        <nav>
          <Link to="/dashboard">Dashboard</Link>
          <SignedIn>
            <SignOutButton className="secondary" />
          </SignedIn>
          <SignedOut>
            <SignInButton returnTo="/dashboard" />
          </SignedOut>
        </nav>
      </header>
      <main>{path === '/dashboard' ? <Dashboard /> : <Home />}</main>
    </div>
  )
}

function Home() {
  const { isLoading, error } = useAuth()
  const user = useUser()
  if (isLoading) return <p className="muted">Checking your session…</p>
  return (
    <>
      {error && <p className="error">Could not reach the API ({error.code}).</p>}
      <SignedOut>
        <h1>Enterprise SSO in a React app</h1>
        <p>Log in with your company's identity provider.</p>
        <SignInButton returnTo="/dashboard">Log in with SSO</SignInButton>
        <ConnectionLogin />
      </SignedOut>
      <SignedIn>
        <h1>Welcome back, {user?.name ?? user?.email}</h1>
        <p>
          Open the <Link to="/dashboard">dashboard</Link> to see your profile.
        </p>
      </SignedIn>
    </>
  )
}

/** Sends the user straight to one customer's identity provider, or routes by email. */
function ConnectionLogin() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    login({ loginHint: email, returnTo: '/dashboard' })
  }
  return (
    <form onSubmit={onSubmit} className="hint">
      <label htmlFor="email">Or continue with your work email</label>
      <input
        id="email"
        type="email"
        required
        placeholder="you@company.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <button type="submit" className="secondary">
        Continue
      </button>
    </form>
  )
}

function Dashboard() {
  return (
    <ProtectedRoute
      fallback={<p className="muted">Redirecting to login…</p>}
      unauthenticated={<p className="error">You are signed out, and login did not complete.</p>}
    >
      <Profile />
    </ProtectedRoute>
  )
}

function Profile() {
  const user = useUser()
  const [apiMessage, setApiMessage] = useState<string | null>(null)

  const callApi = async () => {
    // The session cookie authenticates this call; React never handles a token.
    const res = await fetch('/api/profile', { credentials: 'include' })
    const body = (await res.json()) as { message?: string }
    setApiMessage(res.ok ? (body.message ?? '') : `API answered ${res.status}`)
  }

  return (
    <>
      <h1>Dashboard</h1>
      <dl>
        <dt>Name</dt>
        <dd data-testid="user-name">{user?.name ?? '—'}</dd>
        <dt>Email</dt>
        <dd data-testid="user-email">{user?.email ?? '—'}</dd>
        <dt>User ID</dt>
        <dd>{user?.sub}</dd>
      </dl>
      <h2>Claims</h2>
      <pre data-testid="claims">{JSON.stringify(user?.claims, null, 2)}</pre>
      <button type="button" onClick={callApi}>
        Call the protected API
      </button>
      {apiMessage && <p data-testid="api-message">{apiMessage}</p>}
    </>
  )
}
