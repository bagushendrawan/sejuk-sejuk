import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { request } from '../../../services/api'
import type { Session, User } from '../../../services/api'
import { ErrorText, Field, message } from '../../../components/common'

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const data = await request<{
        user: User
        access_token: string
        expires_in: number
      }>('auth/login', undefined, {
        method: 'POST',
        body: { email: form.get('email'), password: form.get('password') },
      })
      onLogin({
        user: data.user,
        access_token: data.access_token,
        expires_at: Date.now() + data.expires_in * 1000,
      })
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login-page">
      <div className="login-intro">
        <div className="brand">
          <span className="brand-mark">✳</span>
          <span>
            sejuk<span className="brand-light">sejuk</span>
            <small>SERVICE OPERATIONS</small>
          </span>
        </div>
        <div className="login-copy">
          <p>
            Everything your team needs to keep jobs moving, from the first call
            to the final review.
          </p>
        </div>
      </div>
      <div className="login-form-wrap">
        <Card className="login-form">
          <h1>Sign in to your workspace</h1>
          <p>Use your team account to continue.</p>
          <form onSubmit={submit}>
            <Field label="Email address">
              <Input
                type="email"
                name="email"
                autoComplete="username"
                placeholder="you@sejuksejuk.com"
                required
              />
            </Field>
            <Field label="Password">
              <Input
                type="password"
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                required
              />
            </Field>
            <ErrorText error={error} />
            <Button
              type="submit"
              variant="default"
              size="lg"
              className="full"
              disabled={busy}
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <p className="login-help">Need access? Contact your administrator.</p>
        </Card>
      </div>
    </main>
  )
}
