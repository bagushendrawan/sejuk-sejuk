import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { SparkleIcon } from '@phosphor-icons/react'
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
      variance_pct: number | null
      photo_count: number | null
      skipped: string[]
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
    <Card className="dashboard-panel">
      <h2 className="flex items-center gap-2">
        <SparkleIcon aria-hidden="true" /> Workflow supervisor
      </h2>
      <Resource {...resource}>
        {resource.data && (
          <>
            <dl className="details">
              {Object.entries(resource.data.summary).map(([key, value]) => (
                <div key={key}>
                  <dt>{label(key)}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {resource.data.rows.length === 0 ? (
              <p>No pending findings.</p>
            ) : (
              <ul className="record-list">
                {resource.data.rows.map((finding) => (
                  <li key={finding.id}>
                    <strong>
                      {finding.order_no} · {label(finding.type)}
                    </strong>
                    <p>
                      {label(finding.severity)} severity · {finding.description}
                    </p>
                    <Button
                      variant="outline"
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
          </>
        )}
      </Resource>
    </Card>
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
    <Card className="detail-panel">
      <h2 className="flex items-center gap-2">
        <SparkleIcon aria-hidden="true" /> Workflow supervisor
      </h2>
      <p>Analysis uses the latest report for this order.</p>
      <Button
        variant="outline"
        disabled={analyzing}
        onClick={() => void analyze()}
      >
        <SparkleIcon aria-hidden="true" />
        {analyzing
          ? 'Analyzing…'
          : latest
            ? 'Check for analysis updates'
            : 'Analyze completed job'}
      </Button>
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
            <dl className="details">
              <div>
                <dt>Risk</dt>
                <dd>{label(completed.risk_level)}</dd>
              </div>
              <div>
                <dt>Quoted</dt>
                <dd>{money(completed.evidence.quoted_price)}</dd>
              </div>
              <div>
                <dt>Final</dt>
                <dd>{money(completed.evidence.final_amount)}</dd>
              </div>
              <div>
                <dt>Variance</dt>
                <dd>
                  {completed.evidence.variance_pct == null
                    ? 'Unavailable'
                    : completed.evidence.variance_pct + '%'}
                </dd>
              </div>
              <div>
                <dt>Service photos</dt>
                <dd>{completed.evidence.photo_count ?? 'Unavailable'}</dd>
              </div>
            </dl>
            {completed.evidence.skipped.length > 0 && (
              <p>{completed.evidence.skipped.join(' ')}</p>
            )}
            {completed.findings.length === 0 ? (
              <p>No findings in the last completed analysis.</p>
            ) : (
              <ul className="record-list">
                {completed.findings.map((finding) => (
                  <li key={finding.id}>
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
    </Card>
  )
}
