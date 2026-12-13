import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Card } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useEffect, useRef, useState } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { Empty, Field } from '../../../components/common'
import { RecordList, Resource } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { date, label, money } from '../../../services/api'
import type { Named, Session } from '../../../services/api'

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer,
])

const widgets = [
  { id: 'order-status', name: 'Order status', filter: 'range' },
  { id: 'order-trends', name: 'Order trends', filter: 'range' },
  { id: 'technician-workload', name: 'Technician workload', filter: 'week' },
  {
    id: 'technician-performance',
    name: 'Technician performance',
    filter: 'range',
  },
  { id: 'branch-performance', name: 'Branch performance', filter: 'range' },
  { id: 'revenue', name: 'Revenue', filter: 'range' },
  { id: 'outstanding', name: 'Outstanding payments', filter: 'current' },
  { id: 'review-status', name: 'Review status', filter: 'range' },
  {
    id: 'customer-satisfaction',
    name: 'Customer satisfaction',
    filter: 'range',
  },
  { id: 'service-types', name: 'Service types', filter: 'range' },
  { id: 'geography', name: 'Service locations', filter: 'range' },
  { id: 'activities', name: 'Recent activity', filter: 'current' },
]
type Metric = { key: string; label?: string; unit?: string }
type Row = Record<string, number | string | null>
type WidgetData = {
  series?: Metric[]
  metric_options?: Metric[]
  label_key?: string
  category_key?: string
  x_key?: string
  unit?: string
  rows?: Row[]
  points?: Row[]
  slices?: { key: string; label: string; value: number }[]
  bins?: { score: number; count: number }[]
  geojson?: {
    features: {
      geometry: { coordinates: [number, number] }
      properties: { label: string; kind: string; id: string }
    }[]
  }
  events?: {
    id: string
    at: string
    action: string
    actor_name?: string
    summary: string
  }[]
  omitted_missing_coordinates?: number
  truncated?: boolean
  total?: number
  total_outstanding?: number
  mean?: number | null
  response_count?: number
}

function malaysiaDay(offset = 0) {
  return new Date(Date.now() + 8 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10)
}

function present(value: Row[string] | undefined, unit?: string) {
  return unit === 'MYR' ? money(value) : (value ?? '—')
}

function AnalyticsChart({
  labels,
  series,
  line = false,
}: {
  labels: string[]
  series: { name: string; values: (number | null)[] }[]
  line?: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!container.current || !series.length) return
    const chart = echarts.init(container.current)
    chart.setOption({
      animation: false,
      color: ['#176b55', '#d19b4e', '#668bb1'],
      tooltip: { trigger: 'axis' },
      legend: {
        show: series.length > 1,
        bottom: 0,
        textStyle: { color: '#52675e' },
      },
      grid: {
        left: 12,
        right: 16,
        top: 20,
        bottom: series.length > 1 ? 65 : 40,
        containLabel: true,
      },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: '#52675e', hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#52675e' },
        splitLine: { lineStyle: { color: '#edf1ed' } },
      },
      series: series.map((item) => ({
        name: item.name,
        type: line ? 'line' : 'bar',
        data: item.values,
      })),
    })
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(container.current)
    return () => {
      observer.disconnect()
      chart.dispose()
    }
  }, [labels, series, line])
  return <div ref={container} className="analytics-chart" aria-hidden="true" />
}

function Results({ data }: { data: WidgetData }) {
  const columns = new Map(
    (data.series ?? []).map((column) => [column.key, column]),
  )
  for (const metric of data.metric_options ?? []) {
    if (!columns.has(metric.key)) columns.set(metric.key, metric)
  }
  const items = data.rows ?? data.points
  const bars =
    data.slices ??
    data.bins?.map((bin) => ({
      key: String(bin.score),
      label: bin.score + '/5',
      value: bin.count,
    }))
  return (
    <>
      {data.total != null && (
        <p>
          Total:{' '}
          <strong>
            {present(data.total, data.unit ?? data.series?.[0]?.unit)}
          </strong>
        </p>
      )}
      {data.total_outstanding != null && (
        <p>
          Total outstanding: <strong>{money(data.total_outstanding)}</strong>
        </p>
      )}
      {data.response_count != null && (
        <p>
          {data.response_count} ratings · Average {data.mean ?? '—'}/5
        </p>
      )}
      {bars &&
        (bars.length ? (
          <>
            <AnalyticsChart
              labels={bars.map((item) => label(item.label))}
              series={[
                { name: 'Count', values: bars.map((item) => item.value) },
              ]}
            />
            <details className="analytics-data">
              <summary>View data</summary>
              <Table aria-label="Analytics results">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Category</TableHead>
                    <TableHead scope="col">Count</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bars.map((item) => (
                    <TableRow key={item.key}>
                      <TableHead scope="row">{label(item.label)}</TableHead>
                      <TableCell>{item.value}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </details>
          </>
        ) : (
          <Empty title="No results">Try another filter.</Empty>
        ))}
      {items &&
        (items.length ? (
          <>
            <AnalyticsChart
              labels={items.map((row) =>
                String(
                  row[
                    data.label_key ?? data.x_key ?? data.category_key ?? 'name'
                  ] ?? '—',
                ),
              )}
              series={(data.series ?? []).map((column) => ({
                name: column.label ?? label(column.key),
                values: items.map((row) =>
                  typeof row[column.key] === 'number'
                    ? (row[column.key] as number)
                    : null,
                ),
              }))}
              line={Boolean(data.x_key)}
            />
            <details className="analytics-data">
              <summary>View data</summary>
              <Table aria-label="Analytics results">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">
                      {data.x_key ? 'Period' : 'Name'}
                    </TableHead>
                    {[...columns.values()].map((column) => (
                      <TableHead scope="col" key={column.key}>
                        {column.label ?? label(column.key)}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((row, index) => (
                    <TableRow key={index}>
                      <TableHead scope="row">
                        {
                          row[
                            data.label_key ??
                              data.x_key ??
                              data.category_key ??
                              'name'
                          ]
                        }
                      </TableHead>
                      {[...columns.values()].map((column) => (
                        <TableCell key={column.key}>
                          {present(row[column.key], column.unit ?? data.unit)}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </details>
          </>
        ) : (
          <Empty title="No results">Try another filter.</Empty>
        ))}
      {data.geojson && (
        <>
          <p>
            {data.omitted_missing_coordinates ?? 0} records have no coordinates.
            {data.truncated ? ' Results are limited by the server.' : ''}
          </p>
          <RecordList
            rows={data.geojson.features}
            title="No mapped locations"
            render={(feature) => {
              const [longitude, latitude] = feature.geometry.coordinates
              return (
                <li key={feature.properties.kind + feature.properties.id}>
                  <strong>{feature.properties.label}</strong>
                  <p>
                    {label(feature.properties.kind)} · {latitude}, {longitude}
                  </p>
                  <a
                    href={
                      'https://www.openstreetmap.org/?mlat=' +
                      latitude +
                      '&mlon=' +
                      longitude +
                      '#map=16/' +
                      latitude +
                      '/' +
                      longitude
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on map ↗
                  </a>
                </li>
              )
            }}
          />
        </>
      )}
      {data.events && (
        <RecordList
          rows={data.events}
          title="No recent activity"
          render={(event) => (
            <li key={event.id}>
              <strong>
                {event.summary === event.action
                  ? label(event.action.replaceAll('.', ' '))
                  : event.summary}
              </strong>
              <p>
                {date(event.at)}
                {event.actor_name ? ' · ' + event.actor_name : ''}
              </p>
            </li>
          )}
        />
      )}
    </>
  )
}

type Filters = { from: string; to: string; branch: string; week: string }
type Widget = (typeof widgets)[number]

function AnalyticsWidget({
  widget,
  filters,
  token,
}: {
  widget: Widget
  filters: Filters
  token: string
}) {
  const params = new URLSearchParams()
  if (widget.filter === 'range') {
    params.set('from', filters.from)
    const end = new Date(filters.to + 'T00:00:00Z')
    end.setUTCDate(end.getUTCDate() + 1)
    params.set('to', end.toISOString().slice(0, 10))
  }
  if (filters.branch && widget.id !== 'branch-performance')
    params.set('branch_id', filters.branch)
  if (widget.filter === 'week') params.set('week_date', filters.week)
  const result = useResource<WidgetData>(
    'dashboard/' + widget.id + '?' + params.toString(),
    token,
  )
  return (
    <Card className="detail-panel analytics-panel">
      <h2>{widget.name}</h2>
      {widget.filter === 'current' && <p>Current data</p>}
      {widget.id === 'branch-performance' && <p>All branches</p>}
      <Resource {...result}>
        {result.data && <Results data={result.data} />}
      </Resource>
    </Card>
  )
}

export function Analytics({ session }: { session: Session }) {
  const [filters, setFilters] = useState<Filters>({
    from: malaysiaDay(-6),
    to: malaysiaDay(),
    branch: '',
    week: malaysiaDay(),
  })
  const branches = useResource<{ branches: Named[] }>(
    'admin/branches?limit=100',
    session.access_token,
  )
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Analytics</h1>
          <p>Explore orders, performance, payments and activity.</p>
        </div>
      </div>
      <Card className="detail-panel">
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            setFilters({
              from: String(form.get('from')),
              to: String(form.get('to')),
              branch: String(form.get('branch') ?? ''),
              week: String(form.get('week')),
            })
          }}
        >
          <Field label="From (Malaysia)">
            <Input
              name="from"
              type="date"
              defaultValue={filters.from}
              max={filters.to}
              required
              onChange={(event) => {
                const end = event.currentTarget.form?.elements.namedItem(
                  'to',
                ) as HTMLInputElement | null
                if (end) end.min = event.currentTarget.value
              }}
            />
          </Field>
          <Field label="Through (Malaysia)">
            <Input
              name="to"
              type="date"
              defaultValue={filters.to}
              min={filters.from}
              required
              onChange={(event) => {
                const start = event.currentTarget.form?.elements.namedItem(
                  'from',
                ) as HTMLInputElement | null
                if (start) start.max = event.currentTarget.value
              }}
            />
          </Field>
          <Field label="Week containing">
            <Input
              name="week"
              type="date"
              defaultValue={filters.week}
              required
            />
          </Field>
          <Resource {...branches}>
            <Field label="Branch">
              <NativeSelect name="branch" defaultValue={filters.branch}>
                <NativeSelectOption value="">All branches</NativeSelectOption>
                {branches.data?.branches.map((branch) => (
                  <NativeSelectOption key={branch.id} value={branch.id}>
                    {branch.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </Resource>
          <div className="action-row">
            <Button type="submit" size="lg">
              Apply filters
            </Button>
          </div>
        </form>
      </Card>
      <div className="analytics-grid">
        {widgets.map((widget) => (
          <AnalyticsWidget
            key={widget.id}
            widget={widget}
            filters={filters}
            token={session.access_token}
          />
        ))}
      </div>
    </>
  )
}
