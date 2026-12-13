import { createFileRoute } from '@tanstack/react-router'
import { WorkspaceRoute, workspaceSearch } from '../pages/WorkspaceRoute'

export const Route = createFileRoute('/reports')({ validateSearch: workspaceSearch, component: WorkspaceRoute })
