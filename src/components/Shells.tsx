import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { Bike, Clock, LogIn, LogOut, MapPin, User } from 'lucide-react'
import { useApp } from '../context/App'
import { PageSkeleton } from './ui'

const ITEMS = [
  { to: '/', label: '探索', icon: MapPin, end: true },
  { to: '/bikes', label: '我的單車', icon: Bike, end: false },
  { to: '/records', label: '紀錄', icon: Clock, end: false },
  { to: '/account', label: '帳號', icon: User, end: false },
]

function BottomNav() {
  const { user } = useApp()
  const items = user ? ITEMS : [ITEMS[0], { to: '/login', label: '登入', icon: LogIn, end: false }]
  return (
    <nav aria-label="主選單" className="fixed inset-x-0 bottom-0 z-40 mx-auto flex h-16 max-w-[480px] border-t border-line bg-white pb-[env(safe-area-inset-bottom)] box-content">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => `relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? 'font-semibold text-ink' : 'font-medium text-muted'}`}>
          {({ isActive }) => (
            <>
              <span className={`absolute top-0 h-0.5 w-8 rounded-full ${isActive ? 'bg-accent' : 'bg-transparent'}`} />
              <Icon size={24} strokeWidth={isActive ? 2.3 : 1.7} />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

/** 一般使用者：分頁（含底部導覽） */
export function TabShell() {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-white md:shadow-[0_0_0_1px_var(--color-line)]">
      <div className="pb-[calc(64px+env(safe-area-inset-bottom))]">
        <Outlet />
      </div>
      <BottomNav />
    </div>
  )
}

/** 一般使用者：內頁（無底部導覽） */
export function StackShell() {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] bg-white md:shadow-[0_0_0_1px_var(--color-line)]">
      <Outlet />
    </div>
  )
}

/** 守門：需登入；Admin 與 User 各自導向 */
export function RequireUser() {
  const { user, ready } = useApp()
  const loc = useLocation()
  if (!ready) return <PageSkeleton />
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  if (user.role === 'Admin') return <Navigate to="/admin" replace />
  return <Outlet />
}

export function RequireAdmin() {
  const { user, ready } = useApp()
  if (!ready) return <PageSkeleton />
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== 'Admin') return <Navigate to="/" replace />
  return <Outlet />
}

const ADMIN_TABS = [
  { to: '/admin', label: '檢舉', end: true },
  { to: '/admin/users', label: '使用者', end: false },
  { to: '/admin/landmarks', label: '地標', end: false },
  { to: '/admin/schedules', label: '淨空排程', end: false },
]

export function AdminShell() {
  const { signOut, user } = useApp()
  const loc = useLocation()
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl bg-white md:shadow-[0_0_0_1px_var(--color-line)]">
      <header className="sticky top-[var(--clock-h)] z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="flex h-14 items-center justify-between px-4">
          <div>
            <h1 className="text-[17px] font-bold leading-tight">業務經營後台</h1>
            <p className="text-xs text-muted">{user?.userName}</p>
          </div>
          <button onClick={signOut} className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold hover:bg-soft">
            <LogOut size={18} />
            登出
          </button>
        </div>
        <nav aria-label="後台選單" className="no-scrollbar flex gap-1 overflow-x-auto px-3">
          {ADMIN_TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${isActive ? 'border-accent font-bold text-ink' : 'border-transparent font-medium text-muted'}`}>
              {t.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <div key={loc.pathname} className="fade-in pb-10">
        <Outlet />
      </div>
    </div>
  )
}
