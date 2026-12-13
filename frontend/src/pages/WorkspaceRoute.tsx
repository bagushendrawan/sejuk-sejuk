import { useLocation, useNavigate, useSearch } from '@tanstack/react-router'
import { Workspace } from './Workspace'

export const workspaceSearch = (search: Record<string, unknown>) => ({
  order: typeof search.order === 'string' ? search.order : undefined,
  create: search.create === true ? true : undefined,
})

export function WorkspaceRoute() {
  const location = useLocation()
  const { order, create } = useSearch({ strict: false })
  const navigate = useNavigate()
  return (
    <Workspace
      view={location.pathname.slice(1) || 'overview'}
      orderId={order}
      createOrder={create}
      onNavigate={(view, nextOrder) => {
        const routes: Record<string, string> = {
          overview: '/', account: '/account', analytics: '/analytics', jobs: '/jobs',
          operations: '/operations', orders: '/orders', reports: '/reports', reviews: '/reviews',
        }
        const to = view === 'new-order' ? '/orders' : routes[view] || '/'
        void navigate({ to, search: { order: nextOrder, create: view === 'new-order' ? true : undefined } })
      }}
    />
  )
}
