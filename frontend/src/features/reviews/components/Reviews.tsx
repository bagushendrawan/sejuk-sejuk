import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { ArrowLeft as ArrowLeftIcon, Check as CheckIcon, RotateCcw as ArrowCounterClockwiseIcon, CalendarDays, MessageSquareCheck, Wrench, ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { date, label, money, request } from '../../../services/api'
import type { Report, ReviewDetails, Session } from '../../../services/api'
import { Empty, ErrorText, Field, message } from '../../../components/common'

import { Pagination, Resource } from '../../../components/common/Resource'
import type { PageMeta } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { WorkflowReview } from '../../ai/components/WorkflowSupervisor'
import { DocumentPreview } from '../../../components/DocumentPreview'

function ReviewReceipts({ orderId, token }: { orderId: string; token: string }) {
  const [page, setPage] = useState(1)
  const payments = useResource<{ payments: { id: string; amount: number | string; receipt_signed_url: string | null; receipt_caption: string | null }[]; meta: PageMeta }>(
    `report/order/${encodeURIComponent(orderId)}/payments?page=${page}`, token,
  )
  const receipts = payments.data?.payments.filter((payment) => payment.receipt_signed_url) ?? []
  return (
    <>
      <h3>Payment receipts</h3>
      <Resource {...payments}>
        {receipts.length ? receipts.map((payment) => (
          <div key={payment.id}>
            <strong>Payment · {money(payment.amount)}</strong>
            <DocumentPreview url={payment.receipt_signed_url!} name="payment receipt" />
            {payment.receipt_caption && <p>{payment.receipt_caption}</p>}
          </div>
        )) : <p>No receipts on this page.</p>}
        {payments.data && <Pagination meta={payments.data.meta} onPage={setPage} />}
      </Resource>
    </>
  )
}

function ReviewFlag({ orderId, token }: { orderId: string; token: string }) {
  const analysis = useResource<{ completed: { findings: { type: string; description: string; status: string }[] } | null }>(
    `ai/supervisor/alerts/${encodeURIComponent(orderId)}`, token,
  )
  if (analysis.loading) return <span>Checking…</span>
  if (analysis.error) return <span>Check unavailable</span>
  if (!analysis.data?.completed) return <span>Not checked</span>
  const findings = analysis.data.completed.findings.filter((finding) => finding.status === 'pending')
  return findings.length ? (
    <span><strong className="review-flag review-flagged">⚑ Flagged</strong> {findings.map((finding) => `${label(finding.type)}: ${finding.description}`).join('; ')}</span>
  ) : <span><strong className="review-flag review-checked">✓ Checked</strong> No pending findings</span>
}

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
  const [checking, setChecking] = useState(false)
  const [checkStatus, setCheckStatus] = useState('')
  const [checkRevision, setCheckRevision] = useState(0)
  const [notification, setNotification] = useState<{ url: string | null; text?: string } | null>(null)
  const notificationDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (notification && !notificationDialog.current?.open) notificationDialog.current?.showModal()
  }, [notification])
  async function checkPendingReports() {
    setChecking(true)
    setCheckStatus('Loading pending reports…')
    let checked = 0
    let failed = 0
    let skipped = 0
    try {
      const allReports: Report[] = []
      let nextPage = 1
      let total = 0
      do {
        const result = await request<{ reports: Report[]; meta: PageMeta }>(
          `review/pending?page=${nextPage}&limit=100`, session.access_token,
        )
        allReports.push(...result.reports)
        total = result.meta.total
        nextPage++
        if (!result.reports.length) break
      } while (allReports.length < total)
      for (const [index, report] of allReports.entries()) {
        setCheckStatus(`Checking report ${index + 1} of ${allReports.length}…`)
        const path = encodeURIComponent(report.order_id)
        try {
          const analysis = await request<{ completed: unknown | null; latest: { status: string } | null }>(
            `ai/supervisor/alerts/${path}`, session.access_token,
          )
          if (analysis.completed || analysis.latest?.status === 'processing') {
            skipped++
            continue
          }
          const result = await request<{ completed: unknown | null }>(
            `ai/supervisor/analyze/${path}`, session.access_token, { method: 'POST', body: {} },
          )
          if (result.completed) checked++
          else failed++
        } catch {
          failed++
        }
      }
      setCheckStatus(`Checked ${checked} reports. Skipped ${skipped} already checked or running. ${failed} failed.`)
    } catch (e) {
      setCheckStatus(`Could not load pending reports: ${message(e)}`)
    } finally {
      setCheckRevision((value) => value + 1)
      setChecking(false)
    }
  }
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
      if (decision === 'approve') {
        const digits = detail.current_version.customer_phone.replace(/\D/g, '')
        const phone = digits.startsWith('00') ? digits.slice(2) : digits.startsWith('0') ? '60' + digits.slice(1) : digits
        try {
          const { token } = await request<{ token: string }>(`review/order/${encodeURIComponent(detail.order.id)}/feedback-link`, session.access_token, { method: 'POST', body: {} })
          const link = `${window.location.origin}/feedback#${encodeURIComponent(token)}`
          const text = `Hi ${detail.current_version.customer_name}, job ${detail.order.order_no ?? detail.order.id} has been completed. Please rate your service and leave feedback: ${link} Thank you!`
          setNotification({ url: /^[1-9]\d{7,14}$/.test(phone) ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : null, text })
        } catch {
          setNotification({ url: null })
        }
      }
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
                      <DocumentPreview url={a.signed_url} name={a.file_name} mimeType={a.mime_type} />
                    ) : (
                      a.file_name
                    )}
                    {a.caption && <p>{a.caption}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No attachments added.</p>
            )}
            <ReviewReceipts key={detail.order.id} orderId={detail.order.id} token={session.access_token} />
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
          </div>
        </div>
        <WorkflowReview key={detail.report.order_id} token={session.access_token} orderId={detail.report.order_id} />
      </>
    )
  return (
    <>
      <dialog
        ref={notificationDialog}
        aria-labelledby="whatsapp-notification-title"
        onClose={() => setNotification(null)}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100%-2rem))] overflow-auto border bg-card p-5 text-card-foreground shadow-lg backdrop:bg-black/40"
      >
        <h2 id="whatsapp-notification-title">Report approved</h2>
        {notification?.text && <Field label="WhatsApp message"><Textarea rows={5} readOnly value={notification.text} /></Field>}
        {notification?.url ? (
          <>
            <p>Would you like to send the customer a completion message on WhatsApp?</p>
            <Button className="whatsapp-button" nativeButton={false} render={<a href={notification.url} target="_blank" rel="noreferrer" />} onClick={() => notificationDialog.current?.close()}>
              Open WhatsApp
            </Button>
          </>
        ) : (
          <p>Could not prepare the message. Check the customer phone number or try again from the order.</p>
        )}
        <Button variant="outline" onClick={() => notificationDialog.current?.close()}>Close</Button>
      </dialog>
      <div className="page-heading">
        <div className="reference-heading"><span className="reference-heading-icon"><MessageSquareCheck aria-hidden="true" /></span><div><h1>Reviews</h1><p>Completed jobs ready for your attention.</p></div></div>
      </div>
      <div className="section-heading">
        <div>
          <h2>Pending review</h2>
          {pending.data && <p>{pending.data.meta.total} reports</p>}
        </div>
        <Button variant="outline" disabled={checking || !pending.data?.meta.total} onClick={() => void checkPendingReports()}>
          {checking ? 'Checking reports…' : 'Check unchecked reports'}
        </Button>
      </div>
      {checkStatus && <p role="status">{checkStatus}</p>}
      <ErrorText error={error} />
      <Resource {...pending}>
        {reports.length ? (
          <Card className="reference-table">
            <div className="reference-table-head review-table-grid"><span>Order details</span><span>Workflow supervisor check</span><span>Amount</span><span /></div>
            {reports.map((r) => (
              <Button
                variant="ghost"
                key={r.id}
                className="review-table-grid reference-table-row review-row"
                disabled={busy}
                onClick={() => void open(r.id)}
              >
                <span className="reference-order"><span className="row-icon"><Wrench aria-hidden="true" /></span><span><strong>{r.order_no ?? `Order ${r.order_id}`}</strong><small>{r.service_type ?? 'Service'} · {r.customer_name ?? r.technician_name}</small><small><CalendarDays size={14} aria-hidden="true" /> {date(r.submitted_at)}</small></span></span>
                <span className="review-check"><ReviewFlag key={checkRevision} orderId={r.order_id} token={session.access_token} /></span>
                <strong>{money(r.final_amount)}</strong>
                <span className="review-action">Review <ArrowRight size={16} aria-hidden="true" /></span>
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
