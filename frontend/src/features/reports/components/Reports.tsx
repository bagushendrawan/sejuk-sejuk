import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field as FormField, FieldLabel } from '@/components/ui/field'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { ArrowLeftIcon, ArrowSquareOutIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { Field, Status } from '../../../components/common'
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

type ReportDetail = {
  report: Report
  attachments: Attachment[]
  reviews: { id: string; status: string; remarks?: string }[]
  summary: { total_paid: number; outstanding: number | null }
}
type Feedback = {
  id: string
  order_id: string
  score: number
  remarks?: string
  created_at: string
}

export function Reports({
  session,
  openOrder,
}: {
  session: Session
  openOrder: (id: string) => void
}) {
  const [section, setSection] = useState<'reports' | 'feedback'>('reports')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const [allVersions, setAllVersions] = useState(false)
  const [score, setScore] = useState('')
  const token = session.access_token
  const reports = useResource<{ reports: Report[]; meta: PageMeta }>(
    section === 'reports' && !selected
      ? 'report?page=' + page + '&latest_only=' + !allVersions
      : null,
    token,
  )
  const feedback = useResource<{ feedback: Feedback[]; meta: PageMeta }>(
    section === 'feedback'
      ? 'review/feedback?page=' + page + (score ? '&score=' + score : '')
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
        <h1>Reports</h1>
      </div>
      <Tabs
        value={section}
        onValueChange={(value) => {
          setSection(value as typeof section)
          setSelected(null)
          setPage(1)
        }}
      >
        <TabsList className="section-tabs" aria-label="Report sections">
          <TabsTrigger value="reports">Service reports</TabsTrigger>
          <TabsTrigger value="feedback">Customer feedback</TabsTrigger>
        </TabsList>
        <TabsContent value="reports">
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
                              <a
                                href={file.signed_url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {file.file_name} ↗
                              </a>
                            ) : (
                              file.file_name
                            )}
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
                  <RecordList
                    rows={reports.data.reports}
                    title="No service reports"
                    render={(report) => (
                      <li key={report.id}>
                        <Button
                          variant="ghost"
                          className="order-row"
                          onClick={() => setSelected(report.id)}
                        >
                          <span className="row-main">
                            <strong>{report.technician_name}</strong>
                            <span className="row-sub">
                              Order {report.order_id} ·{' '}
                              {date(report.submitted_at)}
                            </span>
                          </span>
                          <span>{money(report.final_amount)}</span>
                        </Button>
                      </li>
                    )}
                  />
                )}
                {reports.data && (
                  <Pagination meta={reports.data.meta} onPage={setPage} />
                )}
              </Resource>
            </>
          )}
        </TabsContent>
        <TabsContent value="feedback">
          <Field label="Filter by score">
            <NativeSelect
              value={score}
              onChange={(event) => {
                setScore(event.target.value)
                setPage(1)
              }}
            >
              <NativeSelectOption value="">All scores</NativeSelectOption>
              {[5, 4, 3, 2, 1].map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {value}/5
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Resource {...feedback}>
            {feedback.data && (
              <RecordList
                rows={feedback.data.feedback}
                title="No customer feedback"
                render={(item) => (
                  <li key={item.id}>
                    <strong>{item.score}/5</strong>
                    <p>{item.remarks}</p>
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => openOrder(item.order_id)}
                    >
                      View order {item.order_id}
                    </Button>
                  </li>
                )}
              />
            )}
            {feedback.data && (
              <Pagination meta={feedback.data.meta} onPage={setPage} />
            )}
          </Resource>
        </TabsContent>
      </Tabs>
    </>
  )
}
