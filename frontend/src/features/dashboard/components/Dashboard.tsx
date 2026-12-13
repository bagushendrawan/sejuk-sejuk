import { LocationMap } from '../../../components/LocationMap'
import { useResource } from '../../../hooks/useResource'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { useEffect, useState } from 'react'
import { WorkflowAlerts } from '../../ai/components/WorkflowSupervisor'
import { date, label, money, request } from '../../../services/api'
import type {
  Card as DashboardCard,
  Performance,
  Session,
} from '../../../services/api'
import {
  Empty,
  ErrorText,
  Loading,
  Status,
  message,
} from '../../../components/common'

type UpcomingJob = { id: string; order_no: string; scheduled_at: string | null; status: string }
type DashboardData = { cards: DashboardCard[]; rows?: UpcomingJob[] }
function range() {
  const today = new Date(Date.now() + 8 * 3600000)
  const end = new Date(today)
  end.setUTCDate(end.getUTCDate() + 1)
  const start = new Date(today)
  start.setUTCDate(start.getUTCDate() - 6)
  return `from=${start.toISOString().slice(0, 10)}&to=${end.toISOString().slice(0, 10)}`
}
export function Dashboard({
  session,
  onNavigate,
}: {
  session: Session
  onNavigate: (view: string, orderId?: string) => void
}) {
  const [cards, setCards] = useState<DashboardCard[]>([])
  const [upcoming, setUpcoming] = useState<UpcomingJob[]>([])
  const [performance, setPerformance] = useState<Performance[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const technician = session.user.role === 'technician'
  const geography = useResource<{
    geojson: {
      features: {
        geometry: { coordinates: [number, number] }
        properties: {
          id: string
          kind: string
          label?: string
          status?: string
          address?: string | null
          customer_name?: string | null
          service_type?: string | null
          scheduled_at?: string | null
          quoted_price?: number | string | null
        }
      }[]
    }
  }>(
    technician ? null : `dashboard/geography?${range()}&active=true`,
    session.access_token,
  )
  useEffect(() => {
    const query = range()
    const overview = request<DashboardData>(
      `dashboard/${technician ? 'technician' : 'overview'}?${query}`,
      session.access_token,
    )
    const ranking = technician
      ? Promise.resolve(null)
      : request<{ rows: Performance[] }>(
          `dashboard/technician-performance?${query}`,
          session.access_token,
        )
    Promise.all([overview, ranking])
      .then(([a, b]) => {
        setCards(a.cards)
        setUpcoming(a.rows ?? [])
        if (b) setPerformance(b.rows)
      })
      .catch((e) => setError(message(e)))
      .finally(() => setLoading(false))
  }, [session.access_token, technician])
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR WORKSPACE</span>
          <h1>
            Good to see you, {session.user.name.split(' ')[0]}
            <span className="heading-dot">.</span>
          </h1>
          <p>
            Here’s what’s happening across{' '}
            {technician ? 'your jobs' : 'your operations'}.
          </p>
        </div>
        <Button
          variant="outline"
          size="lg"
          onClick={() => onNavigate(technician ? 'jobs' : 'orders')}
        >
          {technician ? 'View my jobs' : 'View orders'} &nbsp; →
        </Button>
      </div>
      <div className="overview-intro">
        <div>
          <h2>At a glance</h2>
          <p>A quick look at the last 7 days.</p>
        </div>
        <span className="period">◷ &nbsp; Last 7 days</span>
      </div>
      <ErrorText error={error} />
      {loading ? (
        <Loading>Loading your overview…</Loading>
      ) : error ? null : (
        <>
          <div className="metrics">
            {cards.map((card, i) => (
              <Card className="metric" key={card.key}>
                <div className="metric-top">
                  <span>{card.label}</span>
                  <span className={`metric-icon tone-${i % 4}`}>
                    {['↗', '◷', '✓', '◈'][i % 4]}
                  </span>
                </div>
                <strong>
                  {card.value == null
                    ? '—'
                    : card.unit === 'MYR'
                      ? money(card.value)
                      : card.unit === 'minutes'
                        ? Math.round(card.value)
                        : Number(card.value.toFixed(2))}
                </strong>
                <small>
                  {card.unit === 'minutes'
                    ? 'minutes'
                    : card.unit === 'score_1_5'
                      ? 'out of 5'
                      : 'Service operations'}
                </small>
              </Card>
            ))}
          </div>
          {!technician && (
            <Card className="dashboard-panel">
              <h2>Branches and active orders</h2>
              <p>Blue markers are branches; red markers are active orders.</p>
              {geography.loading ? (
                <Loading>Loading locations…</Loading>
              ) : geography.error ? (
                <ErrorText error={geography.error} />
              ) : (
                <LocationMap
                  points={(geography.data?.geojson.features ?? []).map(
                    (feature) => ({
                      latitude: feature.geometry.coordinates[1],
                      longitude: feature.geometry.coordinates[0],
                      label:
                        feature.properties.label ??
                        `Order ${feature.properties.id} · ${feature.properties.status}`,
                      kind: feature.properties.kind,
                      details: [
                        { label: 'Status', value: feature.properties.status ? label(feature.properties.status) : null },
                        { label: 'Customer', value: feature.properties.customer_name },
                        { label: 'Service', value: feature.properties.service_type },
                        { label: 'Address', value: feature.properties.address },
                        { label: 'Scheduled', value: feature.properties.kind === 'order' ? date(feature.properties.scheduled_at) : null },
                        { label: 'Quote', value: feature.properties.quoted_price != null ? money(feature.properties.quoted_price) : null },
                      ].filter((detail): detail is { label: string; value: string } => !!detail.value),
                    }),
                  )}
                />
              )}
            </Card>
          )}
          <div className="dashboard-grid">
            <Card className="dashboard-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">
                    {technician ? 'STAY ON TRACK' : 'YOUR TEAM'}
                  </span>
                  <h2>
                    {technician
                      ? 'Your jobs, at a glance'
                      : 'Technician performance'}
                  </h2>
                  <p>
                    {technician
                      ? 'See the details of your assigned work.'
                      : 'Completed jobs in the last 7 days.'}
                  </p>
                </div>
              </div>
              {technician ? (
                upcoming.length ? (
                  <ul className="record-list">
                    {upcoming.map((job) => (
                      <li key={job.order_no}>
                        <strong>{job.order_no}</strong>{' '}
                        <Status value={job.status} />
                        <p>{date(job.scheduled_at)}</p>
                        <Button variant="link" onClick={() => onNavigate('jobs', job.id)}>View job →</Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="callout">
                    <span className="callout-icon">✳</span>
                    <div>
                      <strong>Ready for the next job?</strong>
                      <p>
                        Open your job list to see addresses, details and next
                        steps.
                      </p>
                      <Button variant="link" onClick={() => onNavigate('jobs')}>
                        Go to my jobs →
                      </Button>
                    </div>
                  </div>
                )
              ) : performance.length ? (
                <div className="leaderboard">
                  {performance.map((p, i) => (
                    <div className="leader-row" key={p.technician_id}>
                      <span className="rank">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <Avatar aria-hidden="true">
                        <AvatarFallback>{p.name.charAt(0)}</AvatarFallback>
                      </Avatar>
                      <span className="leader-name">
                        {p.name}
                        <small>
                          {p.avg_rating == null
                            ? 'No ratings yet'
                            : `★ ${Number(p.avg_rating).toFixed(1)} rating`}
                        </small>
                      </span>
                      <strong>
                        {p.completed_jobs} <small>jobs</small>
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title="No performance data yet">
                  Completed jobs will appear here.
                </Empty>
              )}
            </Card>
            <Card className="dashboard-panel quick-panel">
              <span className="eyebrow">{session.user.role === 'admin' ? 'CREATE NEW ORDER' : 'KEEP THINGS MOVING'}</span>
              <h2>
                {session.user.role === 'admin' ? 'ADD NEW ORDER' : session.user.role === 'manager'
                  ? 'Ready for review'
                  : 'A smoother working day'}
              </h2>
              <p>
                {session.user.role === 'admin' ? 'Add new customer Order' : session.user.role === 'manager'
                  ? 'Review completed work and keep your team moving.'
                  : 'Find the information you need and take the next step.'}
              </p>
              <Button
                variant="default"
                size="lg"
                className="full"
                onClick={() =>
                  onNavigate(
                    session.user.role === 'admin' ? 'new-order' : session.user.role === 'manager'
                      ? 'reviews'
                      : technician
                        ? 'jobs'
                        : 'orders',
                  )
                }
              >
                {session.user.role === 'admin' ? 'Add new order' : session.user.role === 'manager'
                  ? 'Go to reviews'
                  : technician
                    ? 'Open my jobs'
                    : 'Manage orders'}{' '}
                <span>→</span>
              </Button>
            </Card>
          </div>
        </>
      )}
      {session.user.role === 'manager' && (
        <WorkflowAlerts
          token={session.access_token}
          openOrder={(id) => onNavigate('orders', id)}
        />
      )}
    </>
  )
}
