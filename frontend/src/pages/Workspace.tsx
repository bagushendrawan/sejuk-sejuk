import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { ChartNoAxesCombined, ClipboardList, FileText, Gauge, Settings, LogOut, CircleUserRound, MessageSquareCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Account } from '../features/auth/components/Account'
import { AIChatbot } from '../features/ai/components/AIChatbot'
import { Analytics } from '../features/dashboard/components/Analytics'
import { Operations } from '../features/operations/components/Operations'
import { Reports } from '../features/reports/components/Reports'
import { request } from '../services/api'
import { Dashboard } from '../features/dashboard/components/Dashboard'
import { Login } from '../features/auth/components/Login'
import { Orders } from '../features/orders/components/Orders'
import { Reviews } from '../features/reviews/components/Reviews'
import type { Session } from '../services/api'

const storageKey = 'sejuk-session'
function storedSession(): Session | null {
  try {
    const value = sessionStorage.getItem(storageKey)
    if (!value) return null
    const session = JSON.parse(value) as Session
    return session.expires_at > Date.now() ? session : null
  } catch {
    return null
  }
}
export function Workspace({
  view: requestedView,
  orderId,
  createOrder,
  onNavigate,
}: {
  view?: string
  orderId?: string
  createOrder?: boolean
  onNavigate: (view: string, orderId?: string) => void
}) {
  const [session, setSession] = useState<Session | null>(storedSession)
  useEffect(() => {
    if (!session) return
    sessionStorage.setItem(storageKey, JSON.stringify(session))
    const timer = window.setTimeout(
      () => {
        sessionStorage.removeItem(storageKey)
        setSession(null)
      },
      Math.max(0, session.expires_at - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [session])
  function logout() {
    if (session)
      void request('auth/logout', session.access_token, {
        method: 'POST',
      }).catch(() => undefined)
    sessionStorage.removeItem(storageKey)
    setSession(null)
    onNavigate('overview')
  }
  if (!session) return <Login onLogin={setSession} />
  const tech = session.user.role === 'technician'
  const nav = [
    { id: 'overview', icon: Gauge, label: 'Overview' },
    {
      id: tech ? 'jobs' : 'orders',
      icon: ClipboardList,
      label: tech ? 'My jobs' : 'Orders',
    },
    ...(session.user.role === 'manager'
      ? [{ id: 'reviews', icon: MessageSquareCheck, label: 'Reviews' }]
      : []),
    ...(session.user.role !== 'admin'
      ? [{ id: 'reports', icon: FileText, label: 'Reports' }]
      : []),
    ...(session.user.role === 'admin'
      ? [{ id: 'operations', icon: Settings, label: 'Operations' }]
      : []),
    ...(session.user.role === 'manager'
      ? [{ id: 'analytics', icon: ChartNoAxesCombined, label: 'Analytics' }]
      : []),
    { id: 'account', icon: CircleUserRound, label: 'Account' },
  ]
  const view = nav.some((item) => item.id === requestedView)
    ? requestedView
    : 'overview'
  const ordersView = tech ? 'jobs' : 'orders'

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-logo" role="img" aria-label="Sejuk Sejuk Service Operations" />
        <nav className="nav" aria-label="Main navigation">
          {nav.map((item) => (
            <Button
              key={item.id}
              className="nav-item"
              variant={view === item.id ? 'secondary' : 'ghost'}
              onClick={() => onNavigate(item.id)}
              aria-current={view === item.id ? 'page' : undefined}
            >
              <item.icon aria-hidden="true" />
              {item.label}
            </Button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user">
            <Avatar aria-hidden="true">
              <AvatarFallback>{session.user.name.charAt(0)}</AvatarFallback>
            </Avatar>
            <span className="user-info">
              <strong>{session.user.name}</strong>
              <small>{session.user.role}</small>
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut aria-hidden="true" />
            </Button>
          </div>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>Workspace</BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>
                  {nav.find((n) => n.id === view)?.label}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="topbar-right">
            <Badge variant="secondary">{session.user.role}</Badge>
            <Button
              variant="outline"
              className="mobile-account"
              aria-current={view === 'account' ? 'page' : undefined}
              onClick={() => onNavigate('account')}
            >
              Account
            </Button>
          </div>
        </header>
        <main className="content">
          {view === 'overview' ? (
            <Dashboard session={session} onNavigate={onNavigate} />
          ) : view === 'reviews' && session.user.role === 'manager' ? (
            <Reviews session={session} />
          ) : view === 'account' ? (
            <Account session={session} signOut={logout} />
          ) : view === 'reports' ? (
            <Reports
              session={session}
              openOrder={(id) => onNavigate(ordersView, id)}
            />
          ) : view === 'operations' ? (
            <Operations session={session} />
          ) : view === 'analytics' ? (
            <Analytics session={session} />
          ) : (
            <Orders
              session={session}
              selected={orderId}
              createOrder={createOrder}
              onSelect={(id) => onNavigate(ordersView, id)}
            />
          )}
        </main>
        <footer className="footer">
          <span>© Sejuk Sejuk Service</span>
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {nav
          .filter((item) => item.id !== 'account')
          .map((item) => (
            <Button
              key={item.id}
              variant={view === item.id ? 'secondary' : 'ghost'}
              onClick={() => onNavigate(item.id)}
              aria-current={view === item.id ? 'page' : undefined}
            >
              <item.icon aria-hidden="true" />
              {item.label}
            </Button>
          ))}
      </nav>
      {!tech && (
        <AIChatbot
          key={session.user.id + ':' + session.access_token}
          token={session.access_token}
          signOut={logout}
        />
      )}
    </div>
  )
}
