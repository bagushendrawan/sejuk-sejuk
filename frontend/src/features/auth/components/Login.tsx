import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { request } from '../../../services/api'
import type { Session, User } from '../../../services/api'
import { ErrorText, Field, message } from '../../../components/common'
import { ArrowRight, CalendarDays, Crown, HardHat, Sparkles, UserRound, UsersRound, Wrench, ChartNoAxesCombined, Eye, EyeOff, Snowflake, LogIn } from 'lucide-react'
import { demoAccounts } from './demo-accounts'

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    await login(String(form.get('email')), String(form.get('password')))
  }
  async function login(email: string, password: string) {
    setBusy(true)
    setError('')
    try {
      const data = await request<{
        user: User
        access_token: string
        expires_in: number
      }>('auth/login', undefined, {
        method: 'POST',
        body: { email, password },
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
        <div className="brand-logo" role="img" aria-label="Sejuk Sejuk Service Operations" />
        <div className="login-copy">
          <h2>Keep your service operations running smoothly</h2>
          <p>
            Everything your team needs to keep jobs moving, from the first call
            to the final review.
          </p>
          <ul className="login-features">
            <li><CalendarDays aria-hidden="true" /><span><strong>Manage service orders</strong><br />Track jobs from request to completion</span></li>
            <li><UsersRound aria-hidden="true" /><span><strong>Coordinate your team</strong><br />Assign, update, and monitor work</span></li>
            <li><ChartNoAxesCombined aria-hidden="true" /><span><strong>Gain insights</strong><br />Reports and performance in one place</span></li>
          </ul>
        </div>
      </div>
      <div className="login-form-wrap">
        <Card className="login-form">
          <span className="login-symbol"><Snowflake aria-hidden="true" /></span>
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
            <div className="login-password"><Field label="Password">
              <Input
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                required
              />
            </Field><Button type="button" variant="ghost" size="icon" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff /> : <Eye />}</Button></div>
            <ErrorText error={error} />
            <Button
              type="submit"
              variant="default"
              size="lg"
              className="full"
              disabled={busy}
            >
              <LogIn aria-hidden="true" /> {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <div className="demo-accounts">
            <div className="demo-heading"><span className="demo-heading-icon"><Sparkles aria-hidden="true" /></span><div><h2>Quick sign in · Demo accounts</h2><p>Use a demo profile to enter the workspace instantly.</p></div></div>
            {[
              { title: 'Workspace roles', icon: Crown, accounts: demoAccounts.slice(0, 2) },
              { title: 'Technician accounts', icon: Wrench, accounts: demoAccounts.slice(2) },
            ].map((group) => (
              <section className="demo-group" key={group.title}>
                <h3><group.icon aria-hidden="true" />{group.title}</h3>
                <div className="demo-grid">{group.accounts.map((account) => {
                  const role = account.label.split(' · ')[0]
                  const Icon = role === 'Admin' ? UserRound : role === 'Manager' ? UsersRound : HardHat
                  return <Button key={account.email} type="button" variant="outline" className="demo-account" disabled={busy} onClick={() => void login(account.email, account.password)}><span className="demo-account-icon"><Icon aria-hidden="true" /></span><span className="demo-account-text"><small>{role}</small><strong>{account.label}</strong></span><ArrowRight aria-hidden="true" /></Button>
                })}</div>
              </section>
            ))}
          </div>
          <p className="login-help">Need access? Contact your administrator.</p>
        </Card>
      </div>
    </main>
  )
}
