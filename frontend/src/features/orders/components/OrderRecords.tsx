import { Card } from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useState } from 'react'
import { Field, Status } from '../../../components/common'
import { ActionForm, TextInput } from '../../../components/common/ActionForm'
import {
  Pagination,
  RecordList,
  Resource,
} from '../../../components/common/Resource'
import type { PageMeta } from '../../../components/common/Resource'
import { ReceiptReview } from '../../ai/components/ReceiptReview'
import { WorkflowReview } from '../../ai/components/WorkflowSupervisor'
import { useResource } from '../../../hooks/useResource'
import { date, label, money, request } from '../../../services/api'
import type {
  OrderDetails,
  Report,
  Session,
  Version,
} from '../../../services/api'

type Payment = {
  id: string
  amount: number | string
  payment_method: string
  remarks?: string
  received_by: string
  created_at: string
  receipt_signed_url: string | null
}
type Feedback = {
  id: string
  score: number
  remarks?: string
  created_at: string
}
type Review = {
  id: string
  status: string
  remarks?: string
  created_at: string
}

function Payments({
  data,
  session,
  onSaved,
}: {
  data: OrderDetails
  session: Session
  onSaved: () => Promise<void>
}) {
  const [page, setPage] = useState(1)
  const token = session.access_token
  const path = 'report/order/' + encodeURIComponent(data.order.id)
  const payments = useResource<{ payments: Payment[]; meta: PageMeta }>(
    path + '/payments?page=' + page,
    token,
  )
  const summary = useResource<OrderDetails['payment_summary']>(
    path + '/payment-summary',
    token,
  )
  const canEdit = ['in_progress', 'job_done', 'reviewed'].includes(
    data.order.status,
  )
  function refresh() {
    payments.reload()
    summary.reload()
  }
  return (
    <>
      <Resource {...summary}>
        {summary.data && (
          <dl className="details">
            <div>
              <dt>Paid</dt>
              <dd>{money(summary.data.total_paid)}</dd>
            </div>
            <div>
              <dt>Outstanding</dt>
              <dd>{money(summary.data.outstanding)}</dd>
            </div>
            {Boolean(summary.data.overpaid) && (
              <div>
                <dt>Overpaid</dt>
                <dd>{money(summary.data.overpaid)}</dd>
              </div>
            )}
          </dl>
        )}
      </Resource>
      <Resource {...payments}>
        {payments.data && (
          <RecordList
            rows={payments.data.payments}
            title="No payments recorded"
            render={(payment) => {
              const endpoint =
                'report/payments/' + encodeURIComponent(payment.id)
              return (
                <li key={payment.id}>
                  <strong>
                    {money(payment.amount)} · {label(payment.payment_method)}
                  </strong>
                  <p>
                    {date(payment.created_at)}
                    {payment.remarks ? ' · ' + payment.remarks : ''}
                  </p>
                  {session.user.role === 'admin' ||
                  (session.user.role === 'technician' &&
                    payment.received_by === session.user.id) ? (
                    <ReceiptReview
                      key={payment.receipt_signed_url ?? payment.id}
                      token={token}
                      paymentId={payment.id}
                      receiptUrl={payment.receipt_signed_url}
                      canUpload={canEdit}
                      canCorrect={canEdit && session.user.role === 'admin'}
                      onCorrected={async () => {
                        refresh()
                        await onSaved()
                      }}
                    />
                  ) : (
                    payment.receipt_signed_url && (
                      <a
                        href={payment.receipt_signed_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View receipt ↗
                      </a>
                    )
                  )}
                  {canEdit && session.user.role === 'admin' && (
                    <Collapsible>
                      <CollapsibleTrigger
                        className="disclosure-trigger"
                        render={<Button variant="ghost" />}
                      >
                        Correct payment
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <ActionForm
                          title="Correct payment"
                          onSubmit={async (form) => {
                            await request(endpoint, token, {
                              method: 'PATCH',
                              body: {
                                ...Object.fromEntries(form),
                                amount: Number(form.get('amount')),
                              },
                            })
                            refresh()
                            await onSaved()
                          }}
                        >
                          <Field label="Amount (RM)">
                            <Input
                              name="amount"
                              type="number"
                              min="0.01"
                              step="0.01"
                              defaultValue={payment.amount}
                              required
                            />
                          </Field>
                          <TextInput
                            name="payment_method"
                            label="Payment method"
                            value={payment.payment_method}
                            required
                          />
                          <TextInput
                            name="remarks"
                            label="Remarks"
                            value={payment.remarks}
                          />
                          <TextInput
                            name="reason"
                            label="Reason for correction"
                            required
                          />
                        </ActionForm>
                      </CollapsibleContent>
                    </Collapsible>
                  )}
                </li>
              )
            }}
          />
        )}
        {payments.data && (
          <Pagination meta={payments.data.meta} onPage={setPage} />
        )}
      </Resource>
    </>
  )
}

function OrderHistory({ id, session }: { id: string; session: Session }) {
  const token = session.access_token
  const path = 'order/' + encodeURIComponent(id)
  const timeline = useResource<{
    events: { type: string; at: string; actor: string; summary: string }[]
  }>(path + '/timeline', token)
  const versions = useResource<{
    versions: (Version & {
      version: number
      change_reason?: string
      created_at: string
    })[]
  }>(path + '/versions', token)
  const reports = useResource<{ versions: Report[] }>(
    'report/' + path + '/history',
    token,
  )
  const reviews = useResource<{ reviews: Review[] }>(
    'review/' + path + '/history',
    token,
  )
  return (
    <div className="management-grid">
      <section>
        <h3>Activity</h3>
        <Resource {...timeline}>
          <RecordList
            rows={timeline.data?.events ?? []}
            title="No activity"
            render={(event, index) => (
              <li key={index}>
                <strong>{label(event.type.replaceAll('.', ' '))}</strong>
                <p>{date(event.at)}</p>
              </li>
            )}
          />
        </Resource>
      </section>
      <section>
        <h3>Order versions</h3>
        <Resource {...versions}>
          <RecordList
            rows={versions.data?.versions ?? []}
            title="No order history"
            render={(version) => (
              <li key={version.id}>
                <strong>
                  Version {version.version} · {date(version.created_at)}
                </strong>
                <p>
                  {version.service_type} · {money(version.quoted_price)} ·{' '}
                  {version.service_address}
                </p>
                <p>{version.problem_description}</p>
                {version.change_reason && <p>{version.change_reason}</p>}
              </li>
            )}
          />
        </Resource>
      </section>
      <section>
        <h3>Report versions</h3>
        <Resource {...reports}>
          <RecordList
            rows={reports.data?.versions ?? []}
            title="No report history"
            render={(report) => (
              <li key={report.id}>
                <strong>
                  Version {report.version} · {report.technician_name}
                </strong>
                <p>
                  {report.work_done} · {money(report.final_amount)}
                </p>
              </li>
            )}
          />
        </Resource>
      </section>
      <section>
        <h3>Review decisions</h3>
        <Resource {...reviews}>
          <RecordList
            rows={reviews.data?.reviews ?? []}
            title="No review history"
            render={(review) => (
              <li key={review.id}>
                <Status value={review.status} />
                <p>{date(review.created_at)}</p>
                {review.remarks && <p>{review.remarks}</p>}
              </li>
            )}
          />
        </Resource>
      </section>
    </div>
  )
}

function CustomerFeedback({
  data,
  session,
}: {
  data: OrderDetails
  session: Session
}) {
  const id = encodeURIComponent(data.order.id)
  const feedback = useResource<{ feedback: Feedback[] }>(
    'review/feedback?order_id=' + id,
    session.access_token,
  )
  const current = feedback.data?.feedback[0]
  return (
    <Resource {...feedback}>
      {current && (
        <p>
          <strong>{current.score}/5</strong> {current.remarks}
        </p>
      )}
      {session.user.role === 'admin' ? (
        <ActionForm
          title={
            current ? 'Update customer feedback' : 'Record customer feedback'
          }
          key={current?.id ?? 'new'}
          onSubmit={async (form) => {
            await request(
              'review/order/' + id + '/feedback',
              session.access_token,
              {
                method: current ? 'PATCH' : 'POST',
                body: {
                  ...Object.fromEntries(form),
                  score: Number(form.get('score')),
                },
              },
            )
            feedback.reload()
          }}
        >
          <Field label="Customer score">
            <Input
              name="score"
              type="number"
              min="1"
              max="5"
              step="1"
              defaultValue={current?.score}
              required
            />
          </Field>
          <TextInput
            name="remarks"
            label="Customer comments"
            value={current?.remarks}
          />
          {current && (
            <TextInput name="reason" label="Reason for editing" required />
          )}
        </ActionForm>
      ) : (
        !current && <p>No customer feedback has been recorded.</p>
      )}
    </Resource>
  )
}

export function OrderRecords({
  data,
  session,
  onSaved,
}: {
  data: OrderDetails
  session: Session
  onSaved: () => Promise<void>
}) {
  const [open, setOpen] = useState({
    history: false,
    payments: false,
    feedback: false,
  })
  const finished = ['job_done', 'reviewed', 'closed'].includes(
    data.order.status,
  )
  const phone = data.current_version.customer_phone.replace(/\D/g, '')
  const international = phone.startsWith('00')
    ? phone.slice(2)
    : phone.startsWith('0')
      ? '60' + phone.slice(1)
      : phone
  const names = data.report?.technician_name
  const completed = data.order.completed_at
  const whatsapp =
    finished && names && completed && /^[1-9]\d{7,14}$/.test(international)
      ? 'https://wa.me/' +
        international +
        '?text=' +
        encodeURIComponent(
          'Hi ' +
            data.current_version.customer_name +
            ', job ' +
            (data.order.order_no ?? data.order.id) +
            ' was completed by ' +
            names +
            ' at ' +
            date(completed) +
            '. Please let us know how we did. Thank you!',
        )
      : null
  return (
    <div className="detail-side records">
      {whatsapp && (
        <div>
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={whatsapp} target="_blank" rel="noreferrer" />}
          >
            Share completion on WhatsApp ↗
          </Button>
        </div>
      )}
      {data.report && (
        <Collapsible
          className="expandable"
          render={<Card />}
          open={open.payments}
          onOpenChange={(isOpen) => {
            setOpen((value) => ({ ...value, payments: isOpen }))
          }}
        >
          <CollapsibleTrigger
            className="disclosure-trigger"
            render={<Button variant="ghost" />}
          >
            Payment history and receipts
          </CollapsibleTrigger>
          <CollapsibleContent>
            {open.payments && (
              <Payments
                key={
                  data.payment_summary.total_paid +
                  ':' +
                  data.payment_summary.outstanding
                }
                data={data}
                session={session}
                onSaved={onSaved}
              />
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
      {finished && data.report && session.user.role !== 'technician' && (
        <WorkflowReview
          key={data.order.id}
          token={session.access_token}
          orderId={data.order.id}
        />
      )}
      {['reviewed', 'closed'].includes(data.order.status) && (
        <Collapsible
          className="expandable"
          render={<Card />}
          open={open.feedback}
          onOpenChange={(isOpen) => {
            setOpen((value) => ({ ...value, feedback: isOpen }))
          }}
        >
          <CollapsibleTrigger
            className="disclosure-trigger"
            render={<Button variant="ghost" />}
          >
            Customer feedback
          </CollapsibleTrigger>
          <CollapsibleContent>
            {open.feedback && (
              <CustomerFeedback data={data} session={session} />
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
      <Collapsible
        className="expandable"
        render={<Card />}
        open={open.history}
        onOpenChange={(isOpen) => {
          setOpen((value) => ({ ...value, history: isOpen }))
        }}
      >
        <CollapsibleTrigger
          className="disclosure-trigger"
          render={<Button variant="ghost" />}
        >
          Order history
        </CollapsibleTrigger>
        <CollapsibleContent>
          {open.history && (
            <OrderHistory id={data.order.id} session={session} />
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
