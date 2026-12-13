import { CalendarClock, UserRoundPlus, XCircle } from 'lucide-react'
import { LocationPicker } from '../../../components/LocationMap'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Field } from '../../../components/common'
import {
  ActionForm,
  TextInput,
  formText,
} from '../../../components/common/ActionForm'
import { Pagination, Resource } from '../../../components/common/Resource'
import type { PageMeta } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { request } from '../../../services/api'
import type { Named, OrderDetails, Session } from '../../../services/api'

type Candidate = Named & {
  branch_name: string
  distance_km: number | null
  weekly_jobs: number
  active_jobs: number
}

function ActionDialog({
  title,
  children,
  icon,
}: {
  title: string
  children: ReactNode
  icon: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="order-action-button"
        onClick={() => dialog.current?.showModal()}
      >
        {icon} {title}
      </Button>
      <dialog
        ref={dialog}
        aria-label={title}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(42rem,calc(100%-2rem))] overflow-auto border bg-card p-5 text-card-foreground shadow-lg backdrop:bg-black/40"
      >
        <Button
          type="button"
          variant="ghost"
          onClick={() => dialog.current?.close()}
        >
          Close
        </Button>
        {children}
      </dialog>
    </>
  )
}

function malaysiaInput(value?: string | null) {
  return value
    ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16)
    : ''
}

export function OrderActions({
  data,
  session,
  onSaved,
}: {
  data: OrderDetails
  session: Session
  onSaved: () => Promise<void>
}) {
  const [page, setPage] = useState(1)
  const { order, current_version: version } = data
  const path = 'order/' + encodeURIComponent(order.id)
  const editable = ['new', 'assigned'].includes(order.status)
  const assigning = order.status === 'new'
  const eligible = useResource<{ technicians: Candidate[]; meta: PageMeta }>(
    editable ? path + '/recommended-technicians?page=' + page : null,
    session.access_token,
  )
  async function save(suffix: string, body: unknown, method = 'POST') {
    await request(path + suffix, session.access_token, { method, body })
    await onSaved()
    eligible.reload()
  }
  return (
    <>
      {editable && (
        <>
          <ActionDialog
            title={assigning ? 'Assign technician' : 'Reassign technician'}
            icon={<UserRoundPlus />}
          >
            <ActionForm
              key={version.id + order.status}
              title={assigning ? 'Assign technician' : 'Reassign technician'}
              submitLabel={assigning ? 'Assign job' : 'Reassign job'}
              submitDisabled={
                eligible.loading || !eligible.data?.technicians.length
              }
              onSubmit={(form) =>
                save(assigning ? '/assign' : '/reassign', {
                  ...Object.fromEntries(form),
                  expected_version_id: version.id,
                })
              }
            >
              <Resource {...eligible}>
                <Field label="Recommended technicians">
                  <NativeSelect
                    name="technician_id"
                    defaultValue=""
                    required
                    key={page}
                  >
                    <NativeSelectOption value="" disabled>
                      Select technician
                    </NativeSelectOption>
                    {(eligible.data?.technicians ?? []).map((person) => (
                      <NativeSelectOption key={person.id} value={person.id}>
                        {person.name} · {person.weekly_jobs} this week ·{' '}
                        {person.distance_km == null
                          ? 'distance unavailable'
                          : person.distance_km.toFixed(1) + ' km'}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {eligible.data && (
                  <Pagination meta={eligible.data.meta} onPage={setPage} />
                )}
              </Resource>
              {!assigning && (
                <TextInput
                  name="reason"
                  label="Reason for reassignment"
                  required
                />
              )}
            </ActionForm>
          </ActionDialog>
          <ActionDialog
            title="Edit or reschedule order"
            icon={<CalendarClock />}
          >
            <ActionForm
              key={version.id}
              title="Edit order"
              onSubmit={(form) => {
                const {
                  quoted_price,
                  scheduled_at,
                  due_at,
                  latitude,
                  longitude,
                  change_reason,
                  ...fields
                } = Object.fromEntries(form)
                return save(
                  '',
                  {
                    changes: {
                      ...fields,
                      quoted_price: Number(quoted_price),
                      scheduled_at: scheduled_at
                        ? new Date(
                            String(scheduled_at) + '+08:00',
                          ).toISOString()
                        : null,
                      due_at: due_at
                        ? new Date(String(due_at) + '+08:00').toISOString()
                        : null,
                      latitude: latitude ? Number(latitude) : null,
                      longitude: longitude ? Number(longitude) : null,
                    },
                    change_reason,
                    expected_version_id: version.id,
                  },
                  'PATCH',
                )
              }}
            >
              <TextInput
                name="service_address"
                label="Service address"
                value={version.service_address}
                required
              />
              <TextInput
                name="service_type"
                label="Service type"
                value={version.service_type}
                required
              />
              <Field label="Problem description">
                <Textarea
                  name="problem_description"
                  defaultValue={version.problem_description}
                  required
                />
              </Field>
              <Field label="Quoted price (RM)">
                <Input
                  type="number"
                  name="quoted_price"
                  min="0"
                  step="0.01"
                  defaultValue={version.quoted_price}
                  required
                />
              </Field>
              <TextInput
                name="scheduled_at"
                label="Scheduled time (Malaysia)"
                type="datetime-local"
                value={malaysiaInput(version.scheduled_at)}
              />
              <TextInput
                name="due_at"
                label="Due time (Malaysia)"
                type="datetime-local"
                value={malaysiaInput(version.due_at)}
              />
              <LocationPicker
                addressField="service_address"
                latitude={version.latitude}
                longitude={version.longitude}
              />
              <Field label="Admin notes">
                <Textarea
                  name="admin_notes"
                  defaultValue={version.admin_notes}
                />
              </Field>
              <TextInput
                name="change_reason"
                label="Reason for editing"
                required
              />
            </ActionForm>
            <ActionForm
              title="Postpone order"
              submitLabel="Postpone"
              onSubmit={(form) => {
                const due = formText(form, 'due_at')
                return save('/postpone', {
                  scheduled_at: new Date(
                    formText(form, 'scheduled_at') + '+08:00',
                  ).toISOString(),
                  ...(due
                    ? { due_at: new Date(due + '+08:00').toISOString() }
                    : { due_at: null }),
                  reason: formText(form, 'reason'),
                  expected_version_id: version.id,
                })
              }}
            >
              <TextInput
                name="scheduled_at"
                label="New scheduled time (Malaysia)"
                type="datetime-local"
                required
              />
              <TextInput
                name="due_at"
                label="New due time (Malaysia)"
                type="datetime-local"
                value={malaysiaInput(version.due_at)}
              />
              <TextInput
                name="reason"
                label="Reason for postponement"
                required
              />
            </ActionForm>
          </ActionDialog>
        </>
      )}
      {order.status === 'postponed' && (
        <ActionForm
          title="Resume order"
          submitLabel="Resume"
          onSubmit={() => save('/resume', {})}
        />
      )}
      {(editable || order.status === 'postponed') && (
        <ActionDialog title="Cancel order" icon={<XCircle />}>
          <ActionForm
            title="Cancel this service order"
            submitLabel="Cancel order"
            onSubmit={(form) =>
              save('/cancel', { reason: formText(form, 'reason') })
            }
          >
            <TextInput name="reason" label="Reason for cancellation" required />
          </ActionForm>
        </ActionDialog>
      )}
    </>
  )
}
