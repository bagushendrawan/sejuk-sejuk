import { LocationPicker } from '../../../components/LocationMap'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useState } from 'react'
import { Field, Status } from '../../../components/common'
import {
  ActionForm,
  TextInput,
  formText,
} from '../../../components/common/ActionForm'
import {
  Pagination,
  RecordList,
  Resource,
} from '../../../components/common/Resource'
import type { PageMeta } from '../../../components/common/Resource'
import { useResource } from '../../../hooks/useResource'
import { date, label, request } from '../../../services/api'
import type { Named, Session, User } from '../../../services/api'

type Person = User & {
  phone?: string
  status: string
  branch_id: string | null
}
type Place = Named & {
  address: string
  state?: string
  district?: string
  latitude?: number
  longitude?: number
}
type Customer = Named & { phone: string; address: string }
type Company = Named & { description?: string }
type Log = {
  id: string
  action: string
  actor_name: string | null
  entity_type: string
  entity_id: string
  order_id?: string
  created_at: string
}
type Directory = {
  users: Person[]
  technicians: Person[]
  branches: Place[]
  customers: Customer[]
  logs: Log[]
  meta: PageMeta
}
const labels = {
  users: 'Users',
  technicians: 'Technicians',
  branches: 'Branches',
  customers: 'Customers',
  company: 'Company',
  logs: 'Audit log',
}
type Section = keyof typeof labels
const roles = ['admin', 'manager', 'technician']

function BranchSelect({
  branches,
  value,
  required = true,
}: {
  branches: Named[]
  value?: string | null
  required?: boolean
}) {
  return (
    <Field label="Branch">
      <NativeSelect
        name="branch_id"
        defaultValue={value ?? ''}
        required={required}
      >
        <NativeSelectOption value="" disabled>
          Select a branch
        </NativeSelectOption>
        {branches.map((branch) => (
          <NativeSelectOption key={branch.id} value={branch.id}>
            {branch.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}

function RoleSelect({
  value = 'technician',
  onChange,
}: {
  value?: string
  onChange?: (role: string) => void
}) {
  return (
    <Field label="Role">
      <NativeSelect
        name="role"
        defaultValue={value}
        onChange={(event) => onChange?.(event.target.value)}
      >
        {roles.map((role) => (
          <NativeSelectOption key={role} value={role}>
            {label(role)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  )
}

export function Operations({ session }: { session: Session }) {
  const [section, setSection] = useState<Section>('technicians')
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newUserRole, setNewUserRole] = useState('technician')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const token = session.access_token
  const admin = session.user.role === 'admin'
  const path =
    section === 'customers'
      ? 'order/customers'
      : section === 'logs'
        ? 'admin/audit-logs'
        : 'admin/' + section
  const query = new URLSearchParams({ page: String(page) })
  if (search) query.set(section === 'logs' ? 'action' : 'search', search)
  const directory = useResource<Directory>(
    section === 'company' ? null : path + '?' + query.toString(),
    token,
  )
  const company = useResource<Company>(
    section === 'company' ? path : null,
    token,
  )
  const user = useResource<Person>(
    section === 'users' && selected
      ? path + '/' + encodeURIComponent(selected)
      : null,
    token,
  )
  const technician = useResource<{
    profile: Person
    workload: Record<string, number>
    performance: Record<string, number | null>
  }>(
    section === 'technicians' && selected
      ? path + '/' + encodeURIComponent(selected)
      : null,
    token,
  )
  const branches = useResource<{ branches: Place[] }>(
    admin && (section === 'users' || section === 'technicians')
      ? 'admin/branches?limit=100'
      : null,
    token,
  )
  const row =
    section !== 'company' &&
    directory.data?.[section].find((item) => item.id === selected)
  const person = user.data ?? technician.data?.profile
  const place =
    section === 'branches'
      ? directory.data?.branches.find((item) => item.id === selected)
      : undefined
  const customer =
    section === 'customers'
      ? directory.data?.customers.find((item) => item.id === selected)
      : undefined
  async function save(endpoint: string, method: string, body: unknown) {
    await request(endpoint, token, { method, body })
    directory.reload()
    if (section === 'company') company.reload()
    if (person) {
      user.reload()
      technician.reload()
    }
    setCreating(false)
  }
  const showCreate =
    admin && ['users', 'branches', 'customers'].includes(section)
  const reason = <TextInput name="reason" label="Reason" required />
  const detail = selected ? path + '/' + encodeURIComponent(selected) : path
  const activeBranches = branches.data?.branches ?? []
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">SERVICE OPERATIONS</span>
          <h1>Operations</h1>
          <p>Manage your people, branches and business records.</p>
        </div>
      </div>
      <Tabs
        value={section}
        onValueChange={(key) => {
          setSection(key as Section)
          setSelected(null)
          setCreating(false)
          setPage(1)
          setSearch('')
        }}
      >
        <TabsList className="section-tabs" aria-label="Operations sections">
          {Object.entries(labels)
            .filter(([key]) => admin || key !== 'users')
            .map(([key, title]) => (
              <TabsTrigger key={key} value={key}>
                {title}
              </TabsTrigger>
            ))}
        </TabsList>
        <TabsContent value={section} className="operations-content">
          <div className="section-heading">
            <h2>{labels[section]}</h2>
            {showCreate && !creating && (
              <Button
                variant="default"
                size="lg"
                onClick={() => {
                  setCreating(true)
                  setSelected(null)
                }}
              >
                Add {section === 'branches' ? 'branch' : section.slice(0, -1)}
              </Button>
            )}
          </div>
          {section !== 'company' && !creating && !selected && (
            <>
              <form
                className="action-row"
                key={section}
                onSubmit={(event) => {
                  event.preventDefault()
                  setSearch(
                    formText(new FormData(event.currentTarget), 'search'),
                  )
                  setPage(1)
                }}
              >
                <Field
                  label={
                    section === 'logs'
                      ? 'Filter by audit action'
                      : 'Search records'
                  }
                >
                  <Input
                    name="search"
                    type="search"
                    placeholder={
                      section === 'logs'
                        ? 'Action, e.g. order.closed'
                        : 'Search records'
                    }
                  />
                </Field>
                <Button type="submit" variant="outline" size="lg">
                  Search
                </Button>
              </form>
              <Resource {...directory}>
                {directory.data && (
                  <RecordList<Person | Place | Customer | Log>
                    rows={directory.data[section]}
                    title="No records found"
                    render={(item) => (
                      <li key={item.id}>
                        {'action' in item ? (
                          <>
                            <strong>{item.action}</strong>
                            <p>
                              {date(item.created_at)} · {item.entity_type}
                            </p>
                            <p>
                              Actor {item.actor_name ?? 'Unknown actor'} ·
                              Record {item.entity_id}
                            </p>
                          </>
                        ) : (
                          <Button
                            variant="ghost"
                            className="order-row"
                            onClick={() => setSelected(item.id)}
                          >
                            <span className="row-main">
                              <strong>{item.name}</strong>
                              <span className="row-sub">
                                {'email' in item ? item.email : item.address}
                              </span>
                            </span>
                            {'status' in item && <Status value={item.status} />}
                          </Button>
                        )}
                      </li>
                    )}
                  />
                )}
                {directory.data && (
                  <Pagination meta={directory.data.meta} onPage={setPage} />
                )}
              </Resource>
            </>
          )}
          {(creating || selected) && (
            <Button
              variant="link"
              className="back"
              onClick={() => {
                setSelected(null)
                setCreating(false)
              }}
            >
              ← Back to {labels[section].toLowerCase()}
            </Button>
          )}
          {section === 'company' && (
            <Resource {...company}>
              {company.data &&
                (admin ? (
                  <ActionForm
                    key={company.data.name + company.data.description}
                    title="Company details"
                    onSubmit={(form) =>
                      save(path, 'PATCH', Object.fromEntries(form))
                    }
                  >
                    <TextInput
                      name="name"
                      label="Name"
                      value={company.data.name}
                      required
                    />
                    <TextInput
                      name="description"
                      label="Description"
                      value={company.data.description}
                    />
                  </ActionForm>
                ) : (
                  <Card className="detail-panel">
                    <h3>{company.data.name}</h3>
                    <p>{company.data.description}</p>
                  </Card>
                ))}
            </Resource>
          )}
          {selected && section === 'technicians' && (
            <Resource {...technician}>
              {technician.data && (
                <Card className="detail-panel">
                  <h3>{technician.data.profile.name}</h3>
                  <p>{technician.data.profile.email}</p>
                  <dl className="details">
                    {[
                      ...Object.entries(technician.data.workload),
                      ...Object.entries(technician.data.performance),
                    ].map(([key, value], index) => (
                      <div key={key + index}>
                        <dt>{label(key)}</dt>
                        <dd>{value ?? '—'}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              )}
            </Resource>
          )}
          {selected && section === 'users' && (
            <Resource {...user}>
              <h3>{user.data?.name}</h3>
            </Resource>
          )}
          {admin && (creating || person || place || customer) && (
            <div className="management-grid" key={selected ?? 'create'}>
              {section === 'users' && (creating || person) && (
                <ActionForm
                  title={creating ? 'New user' : 'Edit user'}
                  submitDisabled={
                    creating &&
                    newUserRole !== 'admin' &&
                    (branches.loading || !activeBranches.length)
                  }
                  onSubmit={(form) =>
                    save(
                      detail,
                      creating ? 'POST' : 'PATCH',
                      Object.fromEntries(form),
                    )
                  }
                >
                  <TextInput
                    name="name"
                    label="Name"
                    value={person?.name}
                    required
                  />
                  <TextInput
                    name="email"
                    label="Email"
                    type="email"
                    value={person?.email}
                    required
                  />
                  <TextInput
                    name="phone"
                    label="Phone"
                    type="tel"
                    value={person?.phone}
                  />
                  {creating && (
                    <>
                      <RoleSelect
                        value={newUserRole}
                        onChange={setNewUserRole}
                      />
                      {newUserRole !== 'admin' && (
                        <Resource {...branches}>
                          <BranchSelect branches={activeBranches} />
                        </Resource>
                      )}
                      <TextInput
                        name="password"
                        label="Temporary password"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        required
                      />
                    </>
                  )}
                </ActionForm>
              )}
              {section === 'users' && person && (
                <>
                  <ActionForm
                    key={person.status}
                    title="Change account status"
                    onSubmit={(form) =>
                      save(
                        detail + '/status',
                        'PATCH',
                        Object.fromEntries(form),
                      )
                    }
                  >
                    <Field label="Status">
                      <NativeSelect name="status" defaultValue={person.status}>
                        <NativeSelectOption value="active">
                          Active
                        </NativeSelectOption>
                        <NativeSelectOption value="inactive">
                          Inactive
                        </NativeSelectOption>
                      </NativeSelect>
                    </Field>
                    {reason}
                  </ActionForm>
                  <ActionForm
                    key={person.role}
                    title="Change role"
                    onSubmit={(form) =>
                      save(detail + '/role', 'PATCH', Object.fromEntries(form))
                    }
                  >
                    <RoleSelect value={person.role} />
                    {person.role === 'admin' && (
                      <Resource {...branches}>
                        <BranchSelect
                          branches={activeBranches}
                          required={false}
                        />
                        <p>
                          Choose a branch when changing an admin to another
                          role.
                        </p>
                      </Resource>
                    )}
                    {reason}
                  </ActionForm>
                  <ActionForm
                    title="Reset password"
                    onSubmit={(form) =>
                      save(
                        detail + '/reset-password',
                        'POST',
                        Object.fromEntries(form),
                      )
                    }
                  >
                    <TextInput
                      name="new_password"
                      label="Temporary password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </ActionForm>
                </>
              )}
              {section === 'branches' && (creating || place) && (
                <ActionForm
                  title={creating ? 'New branch' : 'Edit branch'}
                  onSubmit={(form) => {
                    const { latitude, longitude, ...fields } =
                      Object.fromEntries(form)
                    const coordinates =
                      latitude || longitude
                        ? {
                            latitude: latitude ? Number(latitude) : null,
                            longitude: longitude ? Number(longitude) : null,
                          }
                        : { latitude: null, longitude: null }
                    return save(detail, creating ? 'POST' : 'PATCH', {
                      ...fields,
                      ...coordinates,
                    })
                  }}
                >
                  <TextInput
                    name="name"
                    label="Name"
                    value={place?.name}
                    required
                  />
                  <TextInput
                    name="address"
                    label="Address"
                    value={place?.address}
                    required
                  />
                  <TextInput name="state" label="State" value={place?.state} />
                  <TextInput
                    name="district"
                    label="District"
                    value={place?.district}
                  />
                  <LocationPicker
                    latitude={place?.latitude}
                    longitude={place?.longitude}
                  />
                </ActionForm>
              )}
              {section === 'customers' && (creating || customer) && (
                <ActionForm
                  title={creating ? 'New customer' : 'Edit customer'}
                  onSubmit={(form) =>
                    save(
                      detail,
                      creating ? 'POST' : 'PATCH',
                      Object.fromEntries(form),
                    )
                  }
                >
                  <TextInput
                    name="name"
                    label="Name"
                    value={customer?.name}
                    required
                  />
                  <TextInput
                    name="phone"
                    label="Phone"
                    type="tel"
                    value={customer?.phone}
                    required
                  />
                  <TextInput
                    name="address"
                    label="Address"
                    value={customer?.address}
                    required
                  />
                </ActionForm>
              )}
            </div>
          )}
          {!admin && row && 'address' in row && (
            <Card className="detail-panel">
              <h3>{row.name}</h3>
              <p>{row.address}</p>
              {'phone' in row && (
                <p>
                  <a href={'tel:' + row.phone}>{row.phone}</a>
                </p>
              )}
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </>
  )
}
