import { Card } from '@/components/ui/card'
import { FieldSet } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ErrorText, Field, Notice, message } from '.'

export function ActionForm({
  title,
  submitLabel = 'Save',
  submitDisabled = false,
  children,
  onSubmit,
}: {
  title: string
  submitLabel?: string
  submitDisabled?: boolean
  children?: ReactNode
  onSubmit: (form: FormData) => Promise<unknown>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitDisabled || busy) return
    const element = event.currentTarget
    const form = new FormData(element)
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await onSubmit(form)
      element.reset()
      setSaved(true)
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card className="detail-panel">
      <form onSubmit={submit}>
        <h2>{title}</h2>
        <FieldSet disabled={busy} className="action-fields">
          {children}
          <Button
            variant="default"
            size="lg"
            type="submit"
            disabled={submitDisabled}
          >
            {busy ? 'Saving…' : submitLabel}
          </Button>
        </FieldSet>
        <ErrorText error={error} />
        {saved && <Notice>Saved.</Notice>}
      </form>
    </Card>
  )
}

export function TextInput({
  name,
  label,
  value,
  required,
  type = 'text',
  autoComplete,
  minLength,
}: {
  name: string
  label: string
  value?: string | null
  required?: boolean
  type?: string
  autoComplete?: string
  minLength?: number
}) {
  return (
    <Field label={label}>
      <Input
        name={name}
        defaultValue={value ?? ''}
        required={required}
        type={type}
        autoComplete={autoComplete}
        minLength={minLength}
      />
    </Field>
  )
}

export function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim()
}
