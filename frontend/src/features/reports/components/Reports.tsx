import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field as FormField, FieldLabel } from '@/components/ui/field'
import { ArrowLeft as ArrowLeftIcon, ExternalLink as ArrowSquareOutIcon, CalendarDays, FileText, MessageSquare, Star, Wrench } from 'lucide-react'
import { useState } from 'react'
import { Empty, Status } from '../../../components/common'
import {
  Pagination,
  RecordList,
  Resource,
} from '../../../components/common/Resource'
import type { PageMeta } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { date, money } from '../../../services/api'
import type { Attachment, Report, Session } from '../../../services/api'
import { WorkflowReview } from '../../ai/components/WorkflowSupervisor'
import { DocumentPreview } from '../../../components/DocumentPreview'

type ReportDetail = {
  report: Report
  attachments: Attachment[]
  payments: { id: string; receipt_signed_url: string | null; receipt_caption: string | null }[]
  reviews: { id: string; status: string; remarks?: string }[]
  summary: { total_paid: number; outstanding: number | null }
}
export function Reports({
  session,
  openOrder,
}: {
  session: Session
  openOrder: (id: string) => void
}) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const [allVersions, setAllVersions] = useState(false)
  const token = session.access_token
  const reports = useResource<{ reports: Report[]; meta: PageMeta }>(
    !selected
      ? 'report?page=' + page + '&latest_only=' + !allVersions
      : null,
    token,
  )
  const detail = useResource<ReportDetail>(
    selected ? 'report/' + encodeURIComponent(selected) : null,
    token,
  )
  return (
    <>
      <div className="page-heading">
        <div className="reference-heading"><span className="reference-heading-icon"><FileText aria-hidden="true" /></span><div><h1>Reports</h1><p>View manager remarks and customer feedback for your completed service jobs.</p></div></div>
      </div>
          {selected ? (
            <>
              <Button
                variant="link"
                className="back"
                onClick={() => setSelected(null)}
              >
                <ArrowLeftIcon aria-hidden="true" /> Back to reports
              </Button>
              <Resource {...detail}>
                {detail.data && (
                  <>
                    <Card className="detail-panel">
                      <h2>
                        Service report
                        {detail.data.report.version
                          ? ' · Version ' + detail.data.report.version
                          : ''}
                      </h2>
                      <p>
                        {detail.data.report.technician_name} ·{' '}
                        {date(detail.data.report.submitted_at)}
                      </p>
                      <dl className="details">
                        <div>
                          <dt>Work done</dt>
                          <dd>{detail.data.report.work_done}</dd>
                        </div>
                        <div>
                          <dt>Remarks</dt>
                          <dd>{detail.data.report.remarks || 'None'}</dd>
                        </div>
                        <div>
                          <dt>Extra charges</dt>
                          <dd>
                            {money(detail.data.report.extra_charges)}{' '}
                            {detail.data.report.extra_charges_description}
                          </dd>
                        </div>
                        <div>
                          <dt>Final amount</dt>
                          <dd>{money(detail.data.report.final_amount)}</dd>
                        </div>
                        <div>
                          <dt>Paid</dt>
                          <dd>{money(detail.data.summary.total_paid)}</dd>
                        </div>
                        <div>
                          <dt>Outstanding</dt>
                          <dd>{money(detail.data.summary.outstanding)}</dd>
                        </div>
                      </dl>
                      <h3>Attachments</h3>
                      <RecordList
                        rows={detail.data.attachments}
                        title="No attachments"
                        render={(file) => (
                          <li key={file.id}>
                            {file.signed_url ? (
                              <div className="document-thumbnail"><DocumentPreview url={file.signed_url} name={file.file_name} mimeType={file.mime_type} /></div>
                            ) : (
                              file.file_name
                            )}
                            {file.caption && <p>{file.caption}</p>}
                          </li>
                        )}
                      />
                      <h3>Payment receipts</h3>
                      <RecordList
                        rows={detail.data.payments.filter((payment) => payment.receipt_signed_url)}
                        title="No payment receipts"
                        render={(payment) => (
                          <li key={payment.id}>
                            {payment.receipt_signed_url && <div className="document-thumbnail"><DocumentPreview url={payment.receipt_signed_url} name="receipt" /></div>}
                            {payment.receipt_caption && <p>{payment.receipt_caption}</p>}
                          </li>
                        )}
                      />
                      {detail.data.reviews.map((review) => (
                        <div key={review.id}>
                          <Status value={review.status} />
                          <p>{review.remarks}</p>
                        </div>
                      ))}
                      <Button
                        variant="outline"
                        size="lg"
                        onClick={() =>
                          detail.data && openOrder(detail.data.report.order_id)
                        }
                      >
                        <ArrowSquareOutIcon aria-hidden="true" />
                        Open service order
                      </Button>
                    </Card>
                    {session.user.role === 'manager' && (
                      <WorkflowReview
                        key={detail.data.report.order_id}
                        token={token}
                        orderId={detail.data.report.order_id}
                      />
                    )}
                  </>
                )}
              </Resource>
            </>
          ) : (
            <>
              <FormField orientation="horizontal" className="check-field">
                <Checkbox
                  id="previous-report-versions"
                  checked={allVersions}
                  onCheckedChange={(checked) => {
                    setAllVersions(checked)
                    setPage(1)
                  }}
                />
                <FieldLabel htmlFor="previous-report-versions">
                  Show previous report versions
                </FieldLabel>
              </FormField>
              <Resource {...reports}>
                {reports.data && (
                  reports.data.reports.length ? <div className="reference-table">
                    <div className="reference-table-head report-table-grid"><span>Order details</span><span>Manager remarks</span><span>Customer feedback</span><span /></div>
                    {reports.data.reports.map((report) => <div className="reference-table-row report-table-grid" key={report.id}>
                      <div className="reference-order"><span className="row-icon"><Wrench aria-hidden="true" /></span><span><strong>{report.order_no ?? `Order ${report.order_id}`}</strong><small>{report.service_type ?? 'Service'} · {report.customer_name ?? report.technician_name}</small><small><CalendarDays size={14} aria-hidden="true" /> {date(report.submitted_at)}</small></span></div>
                      <div className="reference-note"><MessageSquare size={17} aria-hidden="true" /> {report.manager_remarks || 'No manager remarks yet.'}</div>
                      <div className="reference-feedback">{report.feedback_score ? <><span className="reference-stars" aria-label={`${report.feedback_score} out of 5 stars`}>{Array.from({ length: 5 }, (_, index) => <Star key={index} size={17} fill={index < report.feedback_score! ? 'currentColor' : 'none'} aria-hidden="true" />)} <span>{report.feedback_score}/5</span></span><p>{report.feedback_remarks || 'No written feedback.'}</p></> : 'No feedback yet.'}</div>
                      <Button variant="outline" onClick={() => setSelected(report.id)}>View report <ArrowSquareOutIcon aria-hidden="true" /></Button>
                    </div>)}
                  </div> : <Empty title="No service reports">There are no records to display.</Empty>
                )}
                {reports.data && (
                  <Pagination meta={reports.data.meta} onPage={setPage} />
                )}
              </Resource>
            </>
          )}
    </>
  )
}
