import { Button } from '@/components/ui/button'
import { Sparkles as SparkleIcon, Layers, Flag, ShieldAlert, Bell, TriangleAlert, Tag, Image, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { ErrorText, Notice, Status, message } from '../../../components/common'
import {
  ActionForm,
  formText,
  TextInput,
} from '../../../components/common/ActionForm'
import { Resource } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { label, money, request } from '../../../services/api'

type Finding = {
  id: string
  type: string
  severity: string
  status: string
  description: string
  recommendation: string
  remarks?: string | null
}
type Analysis = {
  latest: { id: string; status: string; error: string | null } | null
  completed: {
    id: string
    risk_level: string
    evidence: {
      quoted_price: string | null
      final_amount: string | null
      photo_count: number | null
    }
    findings: Finding[]
  } | null
}
type Alerts = {
  summary: {
    jobs_analyzed: number
    jobs_flagged: number
    high_risk_jobs: number
    pending_alerts: number
  }
  rows: Array<Finding & { order_id: string; order_no: string }>
}

const alertsPath = 'ai/supervisor/alerts'

export function WorkflowAlerts({
  token,
  openOrder,
}: {
  token: string
  openOrder: (id: string) => void
}) {
  const resource = useResource<Alerts>(alertsPath, token)
  return (
    <section className="workflow-overview">
      <h2 className="workflow-title"><span className="workflow-icon"><SparkleIcon aria-hidden="true" /></span> Workflow supervisor</h2>
      <Resource {...resource}>
        {resource.data && (
          <>
            <dl className="workflow-metrics">
              {([
                ['jobs_analyzed', Layers], ['jobs_flagged', Flag], ['high_risk_jobs', ShieldAlert], ['pending_alerts', Bell],
              ] as const).map(([key, Icon]) => (
                <div key={key} className="workflow-metric">
                  <span className="workflow-icon"><Icon aria-hidden="true" /></span>
                  <span><dt>{label(key)}</dt><dd>{resource.data!.summary[key]}</dd></span>
                </div>
              ))}
            </dl>
            <div className="workflow-alerts"><h3><Bell aria-hidden="true" /> Alerts</h3>
            {resource.data.rows.length === 0 ? (
              <p className="workflow-empty">No pending findings.</p>
            ) : (
              <ul className="workflow-alert-list">
                {resource.data.rows.map((finding) => (
                  <li key={finding.id} className="workflow-alert">
                    <span className="workflow-alert-icon"><TriangleAlert aria-hidden="true" /></span>
                    <div>
                    <strong>
                      {finding.order_no} · {label(finding.type)}
                    </strong>
                    <p>
                      <span className={`workflow-severity severity-${finding.severity}`}>{label(finding.severity)} severity</span> · {finding.description}
                    </p>
                    </div>
                    <Button
                      onClick={() => openOrder(finding.order_id)}
                    >
                      Open order
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {resource.data.summary.pending_alerts >
              resource.data.rows.length && (
              <p>
                Showing {resource.data.rows.length} of{' '}
                {resource.data.summary.pending_alerts} pending findings.
              </p>
            )}
            </div>
          </>
        )}
      </Resource>
    </section>
  )
}

export function WorkflowReview({
  token,
  orderId,
}: {
  token: string
  orderId: string
}) {
  const path = encodeURIComponent(orderId)
  const resource = useResource<Analysis>(alertsPath + '/' + path, token)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState('')
  const completed = resource.data?.completed
  const latest = resource.data?.latest

  async function analyze() {
    setAnalyzing(true)
    setError('')
    try {
      await request('ai/supervisor/analyze/' + path, token, {
        method: 'POST',
        body: {},
      })
    } catch (failure) {
      setError(message(failure))
    } finally {
      resource.reload()
      setAnalyzing(false)
    }
  }

  return (
    <section className="workflow-review">
      <div className="workflow-review-header"><div className="workflow-title"><span className="workflow-icon"><SparkleIcon aria-hidden="true" /></span><div><h2>Workflow supervisor</h2><p>Analysis uses the latest report for this order.</p></div></div>
      <Button
        variant="outline"
        disabled={analyzing}
        onClick={() => void analyze()}
      >
        <RefreshCw aria-hidden="true" />
        {analyzing
          ? 'Analyzing…'
          : latest
            ? 'Check for analysis updates'
            : 'Analyze completed job'}
      </Button>
      </div>
      <ErrorText error={error} />
      <Resource {...resource}>
        {latest?.status === 'failed' && (
          <Notice error>
            {latest.error ?? 'Analysis failed.'}{' '}
            {completed && 'Showing the last successful analysis.'}
          </Notice>
        )}
        {latest?.status === 'processing' && (
          <Notice>Analysis is running. Check for updates shortly.</Notice>
        )}
        {!latest && <p>This job has no analysis yet.</p>}
        {completed && (
          <>
            <dl className="workflow-metrics workflow-detail-metrics">
              {[
                { title: 'Risk', value: label(completed.risk_level), icon: ShieldAlert },
                { title: 'Quoted', value: money(completed.evidence.quoted_price), icon: Tag },
                { title: 'Final', value: money(completed.evidence.final_amount), icon: Layers },
                { title: 'Service photos', value: completed.evidence.photo_count ?? 'Unavailable', icon: Image },
              ].map(({ title, value, icon: Icon }) => <div className="workflow-metric" key={title}><span className="workflow-icon"><Icon aria-hidden="true" /></span><span><dt>{title}</dt><dd>{value}</dd></span></div>)}
            </dl>
            {completed.findings.length === 0 ? (
              <p>No findings in the last completed analysis.</p>
            ) : (
              <ul className="workflow-findings">
                {completed.findings.map((finding) => (
                  <li key={finding.id} className="workflow-finding">
                    <strong>{label(finding.type)}</strong>{' '}
                    <Status value={finding.status} />
                    <p>
                      {label(finding.severity)} severity · {finding.description}
                    </p>
                    <p>{finding.recommendation}</p>
                    {finding.remarks && <p>{finding.remarks}</p>}
                    {finding.status === 'pending' && (
                      <ActionForm
                        title="Review finding"
                        submitLabel="Save review"
                        onSubmit={async (form) => {
                          await request(alertsPath + '/' + finding.id, token, {
                            method: 'PATCH',
                            body: {
                              status: formText(form, 'status'),
                              remarks: formText(form, 'remarks'),
                            },
                          })
                          resource.reload()
                        }}
                      >
                        <label className="field">
                          Decision
                          <select
                            name="status"
                            className="w-full rounded-md border bg-background p-2"
                          >
                            <option value="resolved">Resolve</option>
                            <option value="dismissed">Dismiss</option>
                          </select>
                        </label>
                        <TextInput
                          name="remarks"
                          label="Review remarks"
                          required
                        />
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Resource>
    </section>
  )
}
