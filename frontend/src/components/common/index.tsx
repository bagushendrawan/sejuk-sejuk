import { cloneElement, useId } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { Inbox as TrayIcon, CirclePlus, UserCheck, Wrench, CheckCircle2, BadgeCheck, LockKeyhole, Clock, CircleX } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Empty as EmptyState,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from '@/components/ui/empty'
import {
  Field as FormField,
  FieldDescription,
  FieldLabel,
} from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { label } from '../../services/api'

export function Status({ value }: { value: string }) {
  const Icon = ({ new: CirclePlus, assigned: UserCheck, in_progress: Wrench, job_done: CheckCircle2, reviewed: BadgeCheck, closed: LockKeyhole, postponed: Clock, cancelled: CircleX } as Partial<Record<string, typeof CirclePlus>>)[value]
  return (
    <Badge variant="secondary" className={`status-${value}`}>
      {Icon && <Icon size={14} aria-hidden="true" />}
      {label(value)}
    </Badge>
  )
}
export function Notice({
  children,
  error = false,
}: {
  children: ReactNode
  error?: boolean
}) {
  return (
    <Alert
      className="notice"
      variant={error ? 'destructive' : 'default'}
      role={error ? 'alert' : 'status'}
    >
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}
export function Empty({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <EmptyState className="border border-border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TrayIcon aria-hidden="true" />
        </EmptyMedia>
        <h3>{title}</h3>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
    </EmptyState>
  )
}
export function Field({
  label: text,
  children,
  hint,
}: {
  label: string
  children: ReactElement<{ id?: string; 'aria-describedby'?: string }>
  hint?: string
}) {
  const fieldId = useId()
  const id = children.props.id ?? fieldId
  const descriptionId = hint ? `${id}-description` : undefined
  return (
    <FormField className="field">
      <FieldLabel htmlFor={id}>{text}</FieldLabel>
      {cloneElement(children, {
        id,
        'aria-describedby':
          [children.props['aria-describedby'], descriptionId]
            .filter(Boolean)
            .join(' ') || undefined,
      })}
      {hint && <FieldDescription id={descriptionId}>{hint}</FieldDescription>}
    </FormField>
  )
}

export function Loading({ children = 'Loading…' }: { children?: string }) {
  return (
    <div className="loading" role="status" aria-busy="true">
      <span className="sr-only">{children}</span>
      <Skeleton aria-hidden="true" className="h-4 w-2/5" />
      <Skeleton aria-hidden="true" className="h-4 w-4/5" />
    </div>
  )
}
export function ErrorText({ error }: { error: string }) {
  return error ? <Notice error>{error}</Notice> : null
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.'
}
