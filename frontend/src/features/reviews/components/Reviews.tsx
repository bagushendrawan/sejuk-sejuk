import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import {
  ArrowLeftIcon,
  CheckIcon,
  ArrowCounterClockwiseIcon,
} from '@phosphor-icons/react'
import { useState } from 'react'
import { date, money, request } from '../../../services/api'
import type { Report, ReviewDetails, Session } from '../../../services/api'
import { Empty, ErrorText, Field, message } from '../../../components/common'

import { Pagination, Resource } from '../../../components/common/Resource'
import type { PageMeta } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { WorkflowReview } from '../../ai/components/WorkflowSupervisor'

export function Reviews({ session }: { session: Session }) {
  const [page, setPage] = useState(1)
  const pending = useResource<{ reports: Report[]; meta: PageMeta }>(
    'review/pending?page=' + page,
    session.access_token,
  )
  const reports = pending.data?.reports ?? []
  const [detail, setDetail] = useState<ReviewDetails | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [remarks, setRemarks] = useState('')
  async function open(id: string) {
    setBusy(true)
    setError('')
    try {
      setDetail(
        await request<ReviewDetails>(
          `review/report/${encodeURIComponent(id)}`,
          session.access_token,
        ),
      )
      setRemarks('')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function decide(decision: 'approve' | 'reject') {
    if (!detail) return
    if (decision === 'reject' && !remarks.trim()) {
      setError('Add a reason before requesting changes.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await request(
        `review/report/${detail.report.id}/${decision}`,
        session.access_token,
        {
          method: 'POST',
          body: { expected_report_id: detail.report.id, remarks },
        },
      )
      setDetail(null)
      if (reports.length === 1 && page > 1) setPage(page - 1)
      pending.reload()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  if (detail)
    return (
      <>
        <Button variant="link" className="back" onClick={() => setDetail(null)}>
          <ArrowLeftIcon aria-hidden="true" /> Back to reviews
        </Button>
        <div className="page-heading">
          <div>
            <span className="eyebrow">
              REVIEW / {detail.order.order_no ?? detail.report.order_id}
            </span>
            <h1>Review completed work</h1>
            <p>Check the service report before making a decision.</p>
          </div>
        </div>
        <ErrorText error={error} />
        <div className="detail-layout">
          <Card className="detail-panel">
            <h2>{detail.current_version.customer_name}</h2>
            <p>
              {detail.current_version.service_type} ·{' '}
              {detail.current_version.service_address}
            </p>
            <dl className="details">
              <div>
                <dt>Technician</dt>
                <dd>{detail.report.technician_name}</dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>{date(detail.report.submitted_at)}</dd>
              </div>
              <div>
                <dt>Quoted price</dt>
                <dd>{money(detail.current_version.quoted_price)}</dd>
              </div>
              <div>
                <dt>Final amount</dt>
                <dd>{money(detail.report.final_amount)}</dd>
              </div>
              <div className="wide">
                <dt>Work done</dt>
                <dd>{detail.report.work_done}</dd>
              </div>
              <div className="wide">
                <dt>Remarks</dt>
                <dd>{detail.report.remarks || 'None'}</dd>
              </div>
            </dl>
            <h3>Attachments</h3>
            {detail.attachments.length ? (
              <ul className="attachments">
                {detail.attachments.map((a) => (
                  <li key={a.id}>
                    {a.signed_url ? (
                      <a href={a.signed_url} target="_blank" rel="noreferrer">
                        {a.file_name} ↗
                      </a>
                    ) : (
                      a.file_name
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No attachments added.</p>
            )}
          </Card>
          <div className="detail-side">
            <Card className="detail-panel">
              <span className="eyebrow">YOUR DECISION</span>
              <h2>Review report</h2>
              <p>
                Paid {money(detail.summary.total_paid)} · Outstanding{' '}
                {money(detail.summary.outstanding)}
              </p>
              <p>
                Leave a note for the team. A reason is required when requesting
                changes.
              </p>
              <Field label="Review notes">
                <Textarea
                  rows={4}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </Field>
              <Button
                variant="default"
                size="lg"
                className="full"
                disabled={busy}
                onClick={() => void decide('approve')}
              >
                <CheckIcon aria-hidden="true" />
                Approve report
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="full"
                disabled={busy}
                onClick={() => void decide('reject')}
              >
                <ArrowCounterClockwiseIcon aria-hidden="true" />
                Request changes
              </Button>
            </Card>
            <WorkflowReview
              key={detail.report.order_id}
              token={session.access_token}
              orderId={detail.report.order_id}
            />
          </div>
        </div>
      </>
    )
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MANAGER WORKSPACE</span>
          <h1>Reviews</h1>
          <p>Completed jobs ready for your attention.</p>
        </div>
      </div>
      <div className="section-heading">
        <div>
          <h2>Pending review</h2>
          {pending.data && <p>{pending.data.meta.total} reports</p>}
        </div>
      </div>
      <ErrorText error={error} />
      <Resource {...pending}>
        {reports.length ? (
          <Card className="order-list">
            {reports.map((r) => (
              <Button
                variant="ghost"
                key={r.id}
                className="order-row"
                disabled={busy}
                onClick={() => void open(r.id)}
              >
                <span className="row-icon">✓</span>
                <span className="row-main">
                  <span className="row-title">Order {r.order_id}</span>
                  <span className="row-sub">
                    {r.technician_name} · {date(r.submitted_at)}
                  </span>
                </span>
                <span className="row-end">
                  <strong>{money(r.final_amount)}</strong>
                  <span className="row-date">Ready for review</span>
                </span>
                <span className="arrow">↗</span>
              </Button>
            ))}
          </Card>
        ) : (
          <Empty title="All caught up">
            Completed jobs will appear here when they need your review.
          </Empty>
        )}
        {pending.data && (
          <Pagination meta={pending.data.meta} onPage={setPage} />
        )}
      </Resource>
    </>
  )
}
