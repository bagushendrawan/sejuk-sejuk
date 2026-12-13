export type Role = 'admin' | 'technician' | 'manager'
export type User = { id: string; name: string; email: string; role: Role }
export type Session = { user: User; access_token: string; expires_at: number }
export type Version = {
  id: string
  customer_name: string
  customer_phone: string
  service_address: string
  service_type: string
  problem_description: string
  quoted_price: number | string
  scheduled_at?: string
  due_at?: string | null
  latitude?: number | null
  longitude?: number | null
  admin_notes?: string
}
export type Assignment = {
  technician_id: string
  technician_name?: string | null
  branch_name?: string | null
  branch_latitude?: number | null
  branch_longitude?: number | null
  assigned_at?: string
  ended_at: string | null
  accepted_version_id: string | null
  acknowledged_at: string | null
  departed_at: string | null
  started_at?: string | null
}
export type Report = {
  id: string
  order_id: string
  order_no?: string
  service_type?: string
  customer_name?: string
  manager_remarks?: string | null
  feedback_score?: number | null
  feedback_remarks?: string | null
  work_done: string
  extra_charges: number | string
  final_amount: number | string
  technician_name: string
  technician_id?: string
  extra_charges_description?: string
  version?: number
  remarks?: string
  submitted_at?: string
}
export type Order = {
  id: string
  order_no?: string
  completed_at?: string
  status: string
  current_version_id: string
  current_version: Version
  assignments: Assignment[]
}
export type OrderDetails = {
  order: Omit<Order, 'current_version' | 'assignments'>
  current_version: Version
  assignments: Assignment[]
  report: Report | null
  payment_summary: {
    total_paid: number
    outstanding: number | null
    overpaid: number | null
  }
}
export type Named = { id: string; name: string }
export type Attachment = {
  id: string
  file_name: string
  mime_type?: string
  caption?: string | null
  signed_url: string | null
}
export type ReviewDetails = {
  report: Report
  order: Order
  current_version: Version
  attachments: Attachment[]
  summary: { total_paid: number; outstanding: number | null }
}
export type Card = {
  key: string
  label: string
  value: number | null
  unit: string
}
export type Performance = {
  name: string
  technician_id: string
  completed_jobs: number
  avg_rating: number | null
}

const base = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function request<T>(
  path: string,
  token?: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  if (!base)
    throw new Error(
      'Set VITE_SUPABASE_URL in frontend/.env to connect to the backend.',
    )
  const headers = new Headers()
  if (key) headers.set('apikey', key)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let body: BodyInit | undefined
  if (options.body instanceof FormData) body = options.body
  else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(options.body)
  }
  let response: Response
  try {
    response = await fetch(`${base}/functions/v1/${path}`, {
      method: options.method || 'GET',
      headers,
      body,
      signal: options.signal,
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error(
      'Unable to reach the service. Check your connection and backend configuration.',
    )
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new ApiError(
      response.status,
      result.error?.message || `Request failed (${response.status}).`,
    )
  if (
    result.meta !== undefined &&
    result.data !== null &&
    typeof result.data === 'object' &&
    !Array.isArray(result.data)
  )
    return { ...result.data, meta: result.meta } as T
  return result.data as T
}
export const money = (value: number | string | null | undefined) =>
  value == null
    ? '—'
    : `RM ${Number(value).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const label = (value: string) =>
  value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
export const date = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('en-MY', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kuala_Lumpur',
      })
    : 'Not scheduled'
