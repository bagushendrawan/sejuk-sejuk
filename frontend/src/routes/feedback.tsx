import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { ErrorText, Field, message } from '../components/common'
import { request } from '../services/api'

export const Route = createFileRoute('/feedback')({ component: FeedbackPage })

function FeedbackPage() {
  const [token] = useState(() => window.location.hash.slice(1))
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await request('review/customer-feedback', undefined, { method: 'POST', body: { token, score: Number(form.get('score')), remarks: String(form.get('remarks') ?? '') } })
      setDone(true)
      window.history.replaceState(null, '', window.location.pathname)
    } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  return <main className="login-form-wrap min-h-screen"><Card className="login-form feedback-form">
    <h1>How was your service?</h1>
    {done ? <p role="status">Thank you for your feedback.</p> : token ? <form onSubmit={submit}>
      <fieldset><legend>Rating</legend><div className="flex flex-wrap gap-4">{[1, 2, 3, 4, 5].map(score => <label key={score}><input type="radio" name="score" value={score} required /> {score} {score === 1 ? 'star' : 'stars'}</label>)}</div></fieldset>
      <Field label="Comments (optional)"><Textarea name="remarks" maxLength={1000} rows={4} /></Field>
      <ErrorText error={error} />
      <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Submit feedback'}</Button>
    </form> : <p>This feedback link is invalid. Please ask our team for a new link.</p>}
  </Card></main>
}
