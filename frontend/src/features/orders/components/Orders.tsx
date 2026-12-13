import { LocationPicker, LocationMap } from '../../../components/LocationMap'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { date, label, money, request } from '../../../services/api'
import type { Named, Order, OrderDetails, Session } from '../../../services/api'
import {
  Empty,
  ErrorText,
  Field,
  Loading,
  Notice,
  Status,
  message,
} from '../../../components/common'

import { Attachments, receiptTypes } from '../../reports/components/Attachments'
import { OrderActions } from './OrderActions'
import { OrderRecords } from './OrderRecords'
import { Pagination, Resource } from '../../../components/common/Resource'
import type { PageMeta } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { formText } from '../../../components/common/ActionForm'
import { ExtractionDialog } from '../../ai/components/ExtractionDialog'

type DraftExtraction = {
  document_type: string
  fields: {
    amount: number | null
    currency: string | null
    payment_method: string | null
    payment_date: string | null
    transaction_reference: string | null
    customer_name: string | null
    service_type: string | null
    service_details: string | null
  }
  extra_charges: number | null
  extra_charges_description: string | null
}

type Props = {
  session: Session
  selected?: string
  onSelect: (id?: string) => void
}
export function Orders({ session, selected, onSelect }: Props) {
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const technician = session.user.role === 'technician'
  const query = new URLSearchParams({ page: String(page) })
  if (technician) query.set('history', 'true')
  if (search) query.set('search', search)
  if (status) query.set('status', status)
  const listing = useResource<{
    orders?: Order[]
    jobs?: Order[]
    meta: PageMeta
  }>(
    selected || creating
      ? null
      : (technician ? 'order/assigned-jobs?' : 'order?') + query.toString(),
    session.access_token,
  )
  const orders = listing.data?.orders ?? listing.data?.jobs ?? []
  if (creating)
    return (
      <CreateOrder
        session={session}
        onBack={() => {
          setCreating(false)
          listing.reload()
        }}
      />
    )
  if (selected)
    return (
      <OrderDetail
        session={session}
        key={selected}
        id={selected}
        onBack={() => {
          onSelect()
          listing.reload()
        }}
      />
    )
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {technician ? 'YOUR WORK' : 'SERVICE OPERATIONS'}
          </span>
          <h1>{technician ? 'My jobs' : 'Service orders'}</h1>
          <p>
            {technician
              ? 'Everything you need for the jobs on your list.'
              : 'Keep track of every service request in one place.'}
          </p>
        </div>
        {session.user.role === 'admin' && (
          <Button variant="default" size="lg" onClick={() => setCreating(true)}>
            ＋ &nbsp; New order
          </Button>
        )}
      </div>
      <div className="section-heading">
        <div>
          <h2>{technician ? 'Assigned to you' : 'All orders'}</h2>
          {listing.data && <p>{listing.data.meta.total} orders</p>}
        </div>
      </div>
      <form
        className="action-row"
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          setSearch(formText(form, 'search'))
          setStatus(formText(form, 'status'))
          setPage(1)
        }}
      >
        <Field label="Search orders">
          <Input
            name="search"
            type="search"
            placeholder="Name or order number"
            defaultValue={search}
          />
        </Field>
        <Field label="Status">
          <NativeSelect name="status" defaultValue={status}>
            <NativeSelectOption value="">All statuses</NativeSelectOption>
            {[
              'new',
              'assigned',
              'in_progress',
              'job_done',
              'reviewed',
              'closed',
              'postponed',
              'cancelled',
            ].map((value) => (
              <NativeSelectOption key={value} value={value}>
                {value.replaceAll('_', ' ')}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" variant="outline" size="lg">
          Apply filters
        </Button>
      </form>
      <Resource {...listing}>
        {orders.length === 0 ? (
          <Empty title={search ? 'No matching orders' : 'No orders to show'}>
            {search
              ? 'Try another search term.'
              : technician
                ? 'Assigned jobs will appear here.'
                : 'Service requests will appear here once they are created.'}
          </Empty>
        ) : (
          <Card className="order-list">
            {orders.map((order) => (
              <Button
                variant="ghost"
                className="order-row"
                key={order.id}
                onClick={() => onSelect(order.id)}
              >
                <span className="row-icon">✳</span>
                <span className="row-main">
                  <span className="row-title">
                    {order.current_version.customer_name}{' '}
                    <span>· {order.order_no || order.id}</span>
                  </span>
                  <span className="row-sub">
                    {order.current_version.service_type} <span>·</span>{' '}
                    {order.current_version.service_address}
                  </span>
                </span>
                <span className="row-end">
                  <Status value={order.status} />
                  <span className="row-date">
                    {date(order.current_version.scheduled_at)}
                  </span>
                </span>
                <span className="arrow">↗</span>
              </Button>
            ))}
          </Card>
        )}
        {listing.data && (
          <Pagination meta={listing.data.meta} onPage={setPage} />
        )}
      </Resource>
    </>
  )
}

function CreateOrder({
  session,
  onBack,
}: {
  session: Session
  onBack: () => void
}) {
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerId, setCustomerId] = useState('')
  const customers = useResource<{
    customers: (Named & { phone: string; address: string })[]
  }>(
    customerSearch
      ? 'order/customers?limit=20&search=' + encodeURIComponent(customerSearch)
      : null,
    session.access_token,
  )
  const [pendingCustomer, setPendingCustomer] = useState<{
    id: string
    name: FormDataEntryValue | null
    phone: FormDataEntryValue | null
    address: FormDataEntryValue | null
  } | null>(null)
  const [assigning, setAssigning] = useState(false)
  const [assigned, setAssigned] = useState(false)
  const [branches, setBranches] = useState<Named[]>([])
  const [technicians, setTechnicians] = useState<Named[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{
    id: string
    orderNo: string
    version: string
    technician: string
  } | null>(null)
  useEffect(() => {
    Promise.all([
      request<{ branches: Named[] }>(
        'admin/branches?limit=100',
        session.access_token,
      ),
      request<{ technicians: Named[] }>(
        'admin/technicians?status=active&limit=100',
        session.access_token,
      ),
    ])
      .then(([b, t]) => {
        setBranches(b.branches)
        setTechnicians(t.technicians)
      })
      .catch((e) => setError(message(e)))
  }, [session.access_token])
  async function assign(result: {
    id: string
    version: string
    technician: string
  }) {
    if (!result.technician) return
    setAssigning(true)
    try {
      await request(
        `order/${encodeURIComponent(result.id)}/assign`,
        session.access_token,
        {
          method: 'POST',
          body: {
            technician_id: result.technician,
            expected_version_id: result.version,
          },
        },
      )
      setAssigned(true)
    } finally {
      setAssigning(false)
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const f = new FormData(event.currentTarget)
    try {
      const contact = {
        name: f.get('name'),
        phone: f.get('phone'),
        address: f.get('address'),
      }
      const existingId = formText(f, 'customer_id')
      let orderCustomerId = existingId
      if (!orderCustomerId) {
        if (
          pendingCustomer &&
          pendingCustomer.name === contact.name &&
          pendingCustomer.phone === contact.phone &&
          pendingCustomer.address === contact.address
        ) {
          orderCustomerId = pendingCustomer.id
        } else {
          const customer = await request<Named>(
            'order/customers',
            session.access_token,
            { method: 'POST', body: contact },
          )
          orderCustomerId = customer.id
          setPendingCustomer({ ...contact, id: orderCustomerId })
        }
      }
      const dates = Object.fromEntries(
        ['scheduled_at', 'due_at'].flatMap((key) => {
          const value = formText(f, key)
          return value ? [[key, new Date(value + '+08:00').toISOString()]] : []
        }),
      )
      const data = await request<{
        order: { id: string; order_no?: string }
        current_version: { id: string }
      }>('order', session.access_token, {
        method: 'POST',
        body: {
          branch_id: f.get('branch'),
          customer_id: orderCustomerId,
          service_address: f.get('address'),
          problem_description: f.get('problem'),
          service_type: f.get('service'),
          quoted_price: Number(f.get('price')),
          admin_notes: f.get('notes'),
          ...dates,
          ...(f.get('latitude') || f.get('longitude')
            ? {
                latitude: f.get('latitude') ? Number(f.get('latitude')) : null,
                longitude: f.get('longitude')
                  ? Number(f.get('longitude'))
                  : null,
              }
            : {}),
        },
      })
      const result = {
        id: data.order.id,
        orderNo: data.order.order_no ?? data.order.id,
        version: data.current_version.id,
        technician: String(f.get('technician') || ''),
      }
      setCreated(result)
      await assign(result)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button variant="link" className="back" onClick={onBack}>
        ← &nbsp; Back to orders
      </Button>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMIN / NEW REQUEST</span>
          <h1>Create an order</h1>
          <p>Capture the details your team needs to get started.</p>
        </div>
      </div>
      {created ? (
        <Card className="form-panel">
          <Notice>
            Order {created.orderNo} was created
            {assigned
              ? ' and assigned'
              : assigning
                ? '. Assigning technician…'
                : ''}
            .
          </Notice>
          {error && (
            <>
              <ErrorText error={error} />
              <p>
                The order is saved, but assignment failed. Retry below or assign
                it from the order details.
              </p>
              <Button
                variant="default"
                size="lg"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  setError('')
                  try {
                    await assign(created)
                  } catch (e) {
                    setError(message(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Retry assignment
              </Button>
            </>
          )}
          <Button variant="outline" size="lg" onClick={onBack}>
            View orders
          </Button>
        </Card>
      ) : (
        <Card className="form-panel">
          <form onSubmit={submit}>
            <div className="form-section">
              <h2>Customer details</h2>
              <Field label="Find an existing customer">
                <Input
                  type="search"
                  placeholder="Search by name or phone"
                  value={customerSearch}
                  onChange={(event) => {
                    setCustomerId('')
                    setCustomerSearch(event.target.value)
                  }}
                />
              </Field>
              {customerSearch && (
                <Resource {...customers}>
                  <Field label="Existing customer">
                    <NativeSelect
                      name="customer_id"
                      value={customerId}
                      onChange={(event) => setCustomerId(event.target.value)}
                    >
                      <NativeSelectOption value="">
                        Enter a new customer below
                      </NativeSelectOption>
                      {customers.data?.customers.map((customer) => (
                        <NativeSelectOption
                          key={customer.id}
                          value={customer.id}
                        >
                          {customer.name} · {customer.phone}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                </Resource>
              )}
              <div className="form-grid" key={customerId}>
                {!customerId && (
                  <>
                    <Field label="Customer name">
                      <Input name="name" required placeholder="Full name" />
                    </Field>
                    <Field label="Phone number">
                      <Input
                        name="phone"
                        type="tel"
                        required
                        placeholder="e.g. 012 345 6789"
                      />
                    </Field>
                  </>
                )}
                <div className="wide">
                  <Field label="Service address">
                    <Textarea
                      name="address"
                      defaultValue={
                        customers.data?.customers.find(
                          (customer) => customer.id === customerId,
                        )?.address
                      }
                      required
                      rows={2}
                      placeholder="Street address, area and postcode"
                    />
                  </Field>
                </div>
              </div>
            </div>
            <div className="form-section">
              <h2>Service details</h2>
              <p>Tell the technician what to expect.</p>
              <div className="form-grid">
                <Field label="Branch">
                  <NativeSelect name="branch" required defaultValue="">
                    <NativeSelectOption value="" disabled>
                      Select branch
                    </NativeSelectOption>
                    {branches.map((x) => (
                      <NativeSelectOption key={x.id} value={x.id}>
                        {x.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Service type">
                  <NativeSelect name="service" required defaultValue="">
                    <NativeSelectOption value="" disabled>
                      Select service
                    </NativeSelectOption>
                    <NativeSelectOption>Aircond servicing</NativeSelectOption>
                    <NativeSelectOption>
                      Aircond installation
                    </NativeSelectOption>
                    <NativeSelectOption>Aircond repair</NativeSelectOption>
                    <NativeSelectOption>Gas refill</NativeSelectOption>
                    <NativeSelectOption>Other</NativeSelectOption>
                  </NativeSelect>
                </Field>
                <div className="wide">
                  <Field label="Problem description">
                    <Textarea
                      name="problem"
                      required
                      rows={3}
                      placeholder="Describe the issue or work requested"
                    />
                  </Field>
                </div>
                <Field label="Quoted price (RM)">
                  <Input
                    name="price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="0.00"
                  />
                </Field>
                <Field label="Scheduled time (Malaysia)">
                  <Input name="scheduled_at" type="datetime-local" />
                </Field>
                <Field label="Due time (Malaysia)">
                  <Input name="due_at" type="datetime-local" />
                </Field>
                <LocationPicker addressField="address" />
                <Field label="Assign technician">
                  <NativeSelect name="technician" defaultValue="">
                    <NativeSelectOption value="">
                      Assign later
                    </NativeSelectOption>
                    {technicians.map((x) => (
                      <NativeSelectOption key={x.id} value={x.id}>
                        {x.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                <div className="wide">
                  <Field label="Admin notes">
                    <Textarea
                      name="notes"
                      rows={2}
                      placeholder="Anything else the team should know?"
                    />
                  </Field>
                </div>
              </div>
            </div>
            <ErrorText error={error} />
            <div className="form-actions">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={onBack}
              >
                Cancel
              </Button>
              <Button type="submit" variant="default" size="lg" disabled={busy}>
                {busy ? 'Creating…' : 'Create order →'}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </>
  )
}

function OrderDetail({
  session,
  id,
  onBack,
}: {
  session: Session
  id: string
  onBack: () => void
}) {
  const [data, setData] = useState<OrderDetails | null>(null)
  const profile = useResource<{
    branch: { name: string; latitude: number | null; longitude: number | null }
  }>(
    session.user.role === 'technician' ? 'auth/me' : null,
    session.access_token,
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [rejection, setRejection] = useState<{
    reportId: string
    remarks?: string
  } | null>(null)
  const [extraCharge, setExtraCharge] = useState('0')
  const [extraDescription, setExtraDescription] = useState('')
  const [receipt, setReceipt] = useState<File | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [receiptExtraction, setReceiptExtraction] =
    useState<DraftExtraction | null>(null)
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false)
  const [readingReceipt, setReadingReceipt] = useState(false)
  async function readReceipt(file: File) {
    setReceiptDialogOpen(true)
    setReadingReceipt(true)
    setBusy(true)
    setError('')
    setReceiptExtraction(null)
    try {
      const form = new FormData()
      form.set('order_id', id)
      form.set('file', file)
      const result = await request<DraftExtraction>(
        'ai/document/draft',
        session.access_token,
        {
          method: 'POST',
          body: form,
        },
      )
      if (
        result.document_type === 'payment_receipt' &&
        result.fields.currency === 'MYR' &&
        result.fields.amount != null
      )
        setPaymentAmount(String(result.fields.amount))
      if (
        result.fields.payment_method === 'bank_transfer' ||
        result.fields.payment_method === 'cash'
      )
        setPaymentMethod(result.fields.payment_method)
      if (result.extra_charges != null)
        setExtraCharge(String(result.extra_charges))
      if (result.extra_charges_description)
        setExtraDescription(result.extra_charges_description)
      setReceiptExtraction(result)
    } catch (e) {
      setError(message(e))
    } finally {
      setReadingReceipt(false)
      setBusy(false)
    }
  }
  async function load() {
    try {
      const result = await request<OrderDetails>(
        `order/${encodeURIComponent(id)}`,
        session.access_token,
      )
      setData(result)
      if (
        session.user.role === 'technician' &&
        result.order.status === 'job_done' &&
        result.report
      ) {
        const review = await request<{
          reviews: { status: string; remarks?: string }[]
        }>(`report/${result.report.id}`, session.access_token)
        const rejected = review.reviews.find((r) => r.status === 'rejected')
        setRejection(
          rejected
            ? { reportId: result.report.id, remarks: rejected.remarks }
            : null,
        )
      }
    } catch (e) {
      setError(message(e))
    }
  }
  useEffect(() => {
    void load()
  }, [id, session.access_token])
  async function action(path: string, body: unknown = {}) {
    setBusy(true)
    setError('')
    try {
      await request(path, session.access_token, { method: 'POST', body })
      await load()
      return true
    } catch (e) {
      setError(message(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data) return
    const f = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    let reportSaved = false
    try {
      const paid = Number(paymentAmount || 0)
      const total =
        Number(data.current_version.quoted_price) + Number(f.get('extra'))
      if (paid > total)
        throw new Error('Payment cannot exceed the final amount.')
      if (receipt && !paid)
        throw new Error('Enter the payment amount for the receipt.')
      if (
        Number(f.get('extra')) > 0 &&
        !String(f.get('description') || '').trim()
      )
        throw new Error('Describe the extra charges before submitting.')
      const attachments = f
        .getAll('attachments')
        .filter((file): file is File => file instanceof File && file.size > 0)
      if (
        attachments.length > 6 ||
        attachments.some((file) => file.size > 20 * 1024 * 1024)
      )
        throw new Error(
          'Choose up to six attachments, each no larger than 20 MB.',
        )
      const saved = await request<{ id: string }>(
        'report',
        session.access_token,
        {
          method: 'POST',
          body: {
            order_id: id,
            expected_version_id: data.current_version.id,
            work_done: f.get('work'),
            extra_charges: Number(f.get('extra')),
            extra_charges_description: f.get('description'),
            remarks: f.get('remarks'),
          },
        },
      )
      reportSaved = true
      for (const file of attachments) {
        const upload = new FormData()
        upload.set('file', file)
        await request(`report/${saved.id}/attachments`, session.access_token, {
          method: 'POST',
          body: upload,
        })
      }
      if (Number(paymentAmount) > 0) {
        const payment = await request<{ payment: { id: string } }>(
          `report/${saved.id}/payments`,
          session.access_token,
          {
            method: 'POST',
            body: {
              amount: Number(paymentAmount),
              payment_method: paymentMethod,
            },
          },
        )
        if (receipt) {
          const upload = new FormData()
          upload.set('file', receipt)
          await request(
            `report/payments/${payment.payment.id}/receipt`,
            session.access_token,
            { method: 'POST', body: upload },
          )
        }
      }
      await request(`order/${id}/complete`, session.access_token, {
        method: 'POST',
        body: {},
      })
      await load()
    } catch (e) {
      setError(
        reportSaved
          ? `The report was saved but the job was not completed: ${message(e)}. Review attachments and payment below before marking it done.`
          : message(e),
      )
      await load()
    } finally {
      setBusy(false)
    }
  }
  async function revise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data?.report) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await request(`report/${data.report.id}/revise`, session.access_token, {
        method: 'POST',
        body: {
          expected_report_id: data.report.id,
          work_done: form.get('work'),
          extra_charges: Number(form.get('extra')),
          extra_charges_description: form.get('description'),
          remarks: form.get('remarks'),
          revision_reason: form.get('reason'),
        },
      })
      setRejection(null)
      await load()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data?.report) return
    const element = event.currentTarget
    const form = new FormData(element)
    const saved = await action(`report/${data.report.id}/payments`, {
      amount: Number(form.get('amount')),
      payment_method: form.get('method'),
      remarks: form.get('remarks'),
    })
    if (saved) element.reset()
  }
  const assignment = data?.assignments.find(
    (a) => a.ended_at == null && a.technician_id === session.user.id,
  )
  return (
    <>
      <Button variant="link" className="back" onClick={onBack}>
        ← &nbsp; Back to{' '}
        {session.user.role === 'technician' ? 'jobs' : 'orders'}
      </Button>
      {!data ? (
        <>
          <ErrorText error={error} />
          {!error && <Loading>Loading order…</Loading>}
        </>
      ) : (
        <>
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                SERVICE ORDER / {data.order.order_no || data.order.id}
              </span>
              <h1>{data.current_version.customer_name}</h1>
              <p>{data.current_version.service_type}</p>
            </div>
            <Status value={data.order.status} />
          </div>
          <ErrorText error={error} />
          <div className="detail-layout">
            <Card className="detail-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">THE DETAILS</span>
                  <h2>Job information</h2>
                </div>
              </div>
              <dl className="details">
                <div>
                  <dt>Address</dt>
                  <dd>{data.current_version.service_address}</dd>
                </div>
                <div>
                  <dt>Contact</dt>
                  <dd>
                    <a href={`tel:${data.current_version.customer_phone}`}>
                      {data.current_version.customer_phone}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt>Scheduled</dt>
                  <dd>{date(data.current_version.scheduled_at)}</dd>
                </div>
                <div>
                  <dt>Quoted price</dt>
                  <dd>{money(data.current_version.quoted_price)}</dd>
                </div>
                <div className="wide">
                  <dt>Problem description</dt>
                  <dd>{data.current_version.problem_description}</dd>
                </div>
                {data.current_version.admin_notes && (
                  <div className="wide">
                    <dt>Admin notes</dt>
                    <dd>{data.current_version.admin_notes}</dd>
                  </div>
                )}
              </dl>
              <h3>
                {session.user.role === 'technician'
                  ? 'Route to job'
                  : 'Order location'}
              </h3>
              {data.current_version.latitude != null &&
              data.current_version.longitude != null ? (
                <>
                  {session.user.role === 'technician' && (
                    <>
                      {profile.loading && (
                        <Loading>Loading branch location…</Loading>
                      )}
                      {profile.error && (
                        <>
                          <ErrorText error={profile.error} />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={profile.reload}
                          >
                            Retry branch location
                          </Button>
                        </>
                      )}
                      {profile.data &&
                        (profile.data.branch.latitude == null ||
                          profile.data.branch.longitude == null) && (
                          <p>
                            Branch coordinates are unavailable. Showing the
                            service location only.
                          </p>
                        )}
                      {profile.data?.branch.latitude != null &&
                        profile.data.branch.longitude != null && (
                          <p>
                            Route from {profile.data.branch.name} to the service
                            address.
                          </p>
                        )}
                    </>
                  )}
                  <LocationMap
                    route={
                      session.user.role === 'technician' &&
                      profile.data?.branch.latitude != null &&
                      profile.data.branch.longitude != null
                    }
                    points={[
                      ...(session.user.role === 'technician' &&
                      profile.data?.branch.latitude != null &&
                      profile.data.branch.longitude != null
                        ? [
                            {
                              latitude: profile.data.branch.latitude,
                              longitude: profile.data.branch.longitude,
                              label: profile.data.branch.name,
                              kind: 'branch',
                            },
                          ]
                        : []),
                      {
                        latitude: data.current_version.latitude,
                        longitude: data.current_version.longitude,
                        label: data.current_version.service_address,
                      },
                    ]}
                  />
                  {session.user.role === 'technician' && (
                    <p>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${data.current_version.latitude},${data.current_version.longitude}&travelmode=driving`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open driving directions ↗
                      </a>
                    </p>
                  )}
                </>
              ) : (
                <p>
                  No coordinates have been set for this order. Use the service
                  address above or ask an admin to add a location.
                </p>
              )}
            </Card>
            <div className="detail-side">
              {session.user.role === 'admin' && (
                <OrderActions data={data} session={session} onSaved={load} />
              )}
              {session.user.role === 'technician' &&
                data.order.status === 'assigned' &&
                assignment && (
                  <Card className="detail-panel">
                    <span className="eyebrow">NEXT STEP</span>
                    <h2>Ready to get started?</h2>
                    <p>Work through each step when you’re ready.</p>
                    {assignment.accepted_version_id !==
                      data.current_version.id || !assignment.acknowledged_at ? (
                      <Button
                        variant="default"
                        size="lg"
                        className="full"
                        disabled={busy}
                        onClick={() =>
                          void action(`order/${id}/acknowledge`, {
                            version_id: data.current_version.id,
                          })
                        }
                      >
                        Acknowledge job
                      </Button>
                    ) : !assignment.departed_at ? (
                      <Button
                        variant="default"
                        size="lg"
                        className="full"
                        disabled={busy}
                        onClick={() => void action(`order/${id}/depart`)}
                      >
                        Depart to location
                      </Button>
                    ) : (
                      <Button
                        variant="default"
                        size="lg"
                        className="full"
                        disabled={busy}
                        onClick={() => void action(`order/${id}/start`)}
                      >
                        Start job
                      </Button>
                    )}
                  </Card>
                )}
              {session.user.role === 'technician' &&
                data.order.status === 'in_progress' &&
                assignment &&
                !data.report && (
                  <Card className="detail-panel">
                    <form onSubmit={report}>
                      <span className="eyebrow">SERVICE REPORT</span>
                      <h2>Complete your work</h2>
                      <p>Record what you did before marking the job done.</p>
                      <Field label="Work done">
                        <Textarea name="work" required rows={3} />
                      </Field>
                      <Field label="Extra charges (RM)">
                        <Input
                          name="extra"
                          type="number"
                          min="0"
                          step="0.01"
                          value={extraCharge}
                          onChange={(event) =>
                            setExtraCharge(event.target.value)
                          }
                          required
                        />
                      </Field>
                      <Field
                        label="Extra charges description"
                        hint="Required if extra charges are greater than zero."
                      >
                        <Input
                          name="description"
                          value={extraDescription}
                          onChange={(event) =>
                            setExtraDescription(event.target.value)
                          }
                        />
                      </Field>
                      <Field label="Remarks">
                        <Textarea name="remarks" rows={2} />
                      </Field>
                      <Field label="Service photos or documents">
                        <Input
                          name="attachments"
                          type="file"
                          accept={receiptTypes + ',video/mp4'}
                          multiple
                        />
                      </Field>
                      <Field
                        label="Payment receipt photo or PDF"
                        hint="Select a receipt to suggest payment details. Review them before submitting."
                      >
                        <Input
                          type="file"
                          accept={receiptTypes}
                          onChange={(event) => {
                            const file = event.target.files?.[0] ?? null
                            setReceipt(file)
                            if (file) void readReceipt(file)
                            else setReceiptExtraction(null)
                          }}
                        />
                      </Field>
                      {receiptExtraction && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setReceiptDialogOpen(true)}
                        >
                          View extracted details
                        </Button>
                      )}
                      <ExtractionDialog
                        open={receiptDialogOpen}
                        loading={readingReceipt}
                        onClose={() => setReceiptDialogOpen(false)}
                      >
                        {error && <ErrorText error={error} />}
                        {receiptExtraction && (
                          <>
                            <p>
                              Review these details against the receipt.
                              Suggested values have been added to the report
                              where applicable.
                            </p>
                            <dl className="details">
                              <div>
                                <dt>Document type</dt>
                                <dd>
                                  {label(receiptExtraction.document_type)}
                                </dd>
                              </div>
                              {Object.entries(receiptExtraction.fields).map(
                                ([key, value]) => (
                                  <div key={key}>
                                    <dt>{label(key)}</dt>
                                    <dd>
                                      {value == null || value === ''
                                        ? 'Not found'
                                        : String(value)}
                                    </dd>
                                  </div>
                                ),
                              )}
                              <div>
                                <dt>Extra charges</dt>
                                <dd>
                                  {receiptExtraction.extra_charges == null
                                    ? 'Not found'
                                    : money(receiptExtraction.extra_charges)}
                                </dd>
                              </div>
                              <div>
                                <dt>Extra charges description</dt>
                                <dd>
                                  {receiptExtraction.extra_charges_description ||
                                    'Not found'}
                                </dd>
                              </div>
                            </dl>
                            <Button
                              type="button"
                              variant="outline"
                              className="mt-4"
                              onClick={() => setReceiptDialogOpen(false)}
                            >
                              Continue to report
                            </Button>
                          </>
                        )}
                      </ExtractionDialog>
                      <Field label="Amount received (RM)">
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={paymentAmount}
                          onChange={(event) =>
                            setPaymentAmount(event.target.value)
                          }
                        />
                      </Field>
                      <Field label="Payment method">
                        <NativeSelect
                          value={paymentMethod}
                          onChange={(event) =>
                            setPaymentMethod(event.target.value)
                          }
                          required={Number(paymentAmount) > 0}
                        >
                          <NativeSelectOption value="">
                            Select payment method
                          </NativeSelectOption>
                          <NativeSelectOption value="cash">
                            Cash
                          </NativeSelectOption>
                          <NativeSelectOption value="bank_transfer">
                            Bank transfer
                          </NativeSelectOption>
                          <NativeSelectOption value="online">
                            Online
                          </NativeSelectOption>
                        </NativeSelect>
                      </Field>
                      <div className="amount-line">
                        <span>Estimated final amount</span>
                        <strong>
                          {money(
                            Number(data.current_version.quoted_price) +
                              Number(extraCharge || 0),
                          )}
                        </strong>
                      </div>
                      <Button
                        type="submit"
                        variant="default"
                        size="lg"
                        className="full"
                        disabled={busy}
                      >
                        {busy
                          ? 'Processing…'
                          : 'Submit report and complete job'}
                      </Button>
                    </form>
                  </Card>
                )}
              {data.report && rejection?.reportId === data.report.id && (
                <Card className="detail-panel">
                  <form onSubmit={revise}>
                    <span className="eyebrow">CHANGES REQUESTED</span>
                    <h2>Revise service report</h2>
                    <p>
                      {rejection.remarks ||
                        'Update your report and send it back for review.'}
                    </p>
                    <Field label="Work done">
                      <Textarea
                        name="work"
                        required
                        rows={3}
                        defaultValue={data.report.work_done}
                      />
                    </Field>
                    <Field label="Extra charges (RM)">
                      <Input
                        name="extra"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue={data.report.extra_charges}
                        required
                      />
                    </Field>
                    <Field label="Extra charges description">
                      <Input
                        name="description"
                        defaultValue={data.report.extra_charges_description}
                      />
                    </Field>
                    <Field label="Remarks">
                      <Textarea
                        name="remarks"
                        defaultValue={data.report.remarks}
                      />
                    </Field>
                    <Field label="Reason for revision">
                      <Textarea name="reason" required />
                    </Field>
                    <Button
                      type="submit"
                      variant="default"
                      size="lg"
                      className="full"
                      disabled={busy}
                    >
                      Submit revision
                    </Button>
                  </form>
                </Card>
              )}
              {data.report && (
                <Attachments
                  key={data.report.id}
                  reportId={data.report.id}
                  session={session}
                  editable={
                    session.user.role === 'technician' &&
                    data.report.technician_id === session.user.id &&
                    (data.order.status === 'in_progress' ||
                      (data.order.status === 'job_done' &&
                        rejection?.reportId !== data.report.id))
                  }
                />
              )}
              {data.report && (
                <Card className="detail-panel">
                  <span className="eyebrow">SERVICE REPORT</span>
                  <h2>Work completed</h2>
                  <p>{data.report.work_done}</p>
                  <div className="amount-line">
                    <span>Final amount</span>
                    <strong>{money(data.report.final_amount)}</strong>
                  </div>
                  <div className="amount-line">
                    <span>Paid</span>
                    <strong>{money(data.payment_summary.total_paid)}</strong>
                  </div>
                  <div className="amount-line">
                    <span>Outstanding</span>
                    <strong>{money(data.payment_summary.outstanding)}</strong>
                  </div>
                  {session.user.role === 'technician' &&
                    assignment &&
                    data.order.status === 'in_progress' && (
                      <Button
                        variant="default"
                        size="lg"
                        className="full"
                        disabled={busy}
                        onClick={() => void action(`order/${id}/complete`)}
                      >
                        Mark job done
                      </Button>
                    )}
                </Card>
              )}
              {data.report &&
                session.user.role !== 'manager' &&
                ['in_progress', 'job_done', 'reviewed'].includes(
                  data.order.status,
                ) &&
                Number(data.payment_summary.outstanding) > 0 && (
                  <Card className="detail-panel">
                    <form onSubmit={recordPayment}>
                      <span className="eyebrow">PAYMENT</span>
                      <h2>Record payment</h2>
                      <Field label="Amount received (RM)">
                        <Input
                          name="amount"
                          type="number"
                          min="0.01"
                          max={Number(data.payment_summary.outstanding)}
                          step="0.01"
                          required
                        />
                      </Field>
                      <Field label="Payment method">
                        <NativeSelect name="method" required defaultValue="">
                          <NativeSelectOption value="" disabled>
                            Select payment method
                          </NativeSelectOption>
                          <NativeSelectOption value="cash">
                            Cash
                          </NativeSelectOption>
                          <NativeSelectOption value="bank_transfer">
                            Bank transfer
                          </NativeSelectOption>
                          <NativeSelectOption value="online">
                            Online
                          </NativeSelectOption>
                        </NativeSelect>
                      </Field>
                      <Field label="Remarks">
                        <Textarea name="remarks" rows={2} />
                      </Field>
                      <Button
                        type="submit"
                        variant="default"
                        size="lg"
                        className="full"
                        disabled={busy}
                      >
                        Record payment
                      </Button>
                    </form>
                  </Card>
                )}
              {session.user.role === 'admin' &&
                data.order.status === 'reviewed' && (
                  <Card className="detail-panel">
                    <h2>Close order</h2>
                    <p>
                      Approved orders can be closed once the payment balance is
                      settled.
                    </p>
                    <Button
                      variant="default"
                      size="lg"
                      className="full"
                      disabled={
                        busy ||
                        Number(data.payment_summary.outstanding) !== 0 ||
                        Number(data.payment_summary.overpaid) !== 0
                      }
                      onClick={() => void action(`order/${id}/close`)}
                    >
                      Close order
                    </Button>
                  </Card>
                )}
            </div>
          </div>
          <OrderRecords data={data} session={session} onSaved={load} />
        </>
      )}
    </>
  )
}
