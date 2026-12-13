import { createFileRoute } from '@tanstack/react-router'
import { Workspace } from '../pages/Workspace'

export const Route = createFileRoute('/')({
  validateSearch: (search) => ({
    view: typeof search.view === 'string' ? search.view : undefined,
    order: typeof search.order === 'string' ? search.order : undefined,
  }),
  component: WorkspaceRoute,
})

function WorkspaceRoute() {
  const { view, order } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <Workspace
      view={view}
      orderId={order}
      onNavigate={(nextView, nextOrder) =>
        void navigate({
          search: {
            view: nextView === 'overview' ? undefined : nextView,
            order: nextOrder,
          },
        })
      }
    />
  )
}
