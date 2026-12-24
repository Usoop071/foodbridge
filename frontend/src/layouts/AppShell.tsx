import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  Compass,
  Flag,
  History,
  Inbox,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  PackagePlus,
  Recycle,
  Route,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { ROLE_LABELS } from '../lib/constants'
import type { Role } from '../types'
import { Logo, LogoMark } from '../components/Logo'
import { NotificationsBell } from '../components/NotificationsBell'
import { Avatar } from '../components/ui'

interface NavItem {
  label: string
  to: string
  icon: ComponentType<{ className?: string }>
  exact?: boolean
}

function navForRole(role: Role): { section: string; items: NavItem[] }[] {
  if (role === 'donor') {
    return [
      {
        section: 'Workspace',
        items: [
          { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, exact: true },
          { label: 'My listings', to: '/listings', icon: ClipboardList },
          { label: 'Requests', to: '/requests', icon: Inbox },
        ],
      },
      {
        section: 'Intelligence',
        items: [
          { label: 'RouteRescue', to: '/routes', icon: Route },
          { label: 'ShareShelf map', to: '/map', icon: Map },
          { label: 'FoodCycle screening', to: '/foodcycle', icon: Recycle },
          { label: 'Analytics', to: '/analytics', icon: BarChart3 },
        ],
      },
      { section: 'Account', items: [{ label: 'Settings', to: '/settings', icon: Settings }] },
    ]
  }
  if (role === 'recipient') {
    return [
      {
        section: 'Workspace',
        items: [
          { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, exact: true },
          { label: 'Discover food', to: '/discover', icon: Compass },
          { label: 'My requests', to: '/requests', icon: Inbox },
        ],
      },
      {
        section: 'Intelligence',
        items: [
          { label: 'ShareShelf map', to: '/map', icon: Map },
          { label: 'Analytics', to: '/analytics', icon: BarChart3 },
        ],
      },
      { section: 'Account', items: [{ label: 'Settings', to: '/settings', icon: Settings }] },
    ]
  }
  if (role === 'volunteer') {
    return [
      {
        section: 'Workspace',
        items: [
          { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, exact: true },
          { label: 'Collection runs', to: '/routes', icon: Truck },
        ],
      },
      {
        section: 'Explore',
        items: [
          { label: 'ShareShelf map', to: '/map', icon: Map },
          { label: 'My impact', to: '/analytics', icon: BarChart3 },
        ],
      },
      { section: 'Account', items: [{ label: 'Settings', to: '/settings', icon: Settings }] },
    ]
  }
  return [
    {
      section: 'Administration',
      items: [
        { label: 'Overview', to: '/admin?tab=overview', icon: LayoutDashboard },
        { label: 'Verification queue', to: '/admin?tab=verification', icon: ShieldCheck },
        { label: 'Organizations', to: '/admin?tab=organizations', icon: Building2 },
        { label: 'Users', to: '/admin?tab=users', icon: Users },
        { label: 'Listings', to: '/admin?tab=listings', icon: ClipboardList },
        { label: 'Reports', to: '/admin?tab=reports', icon: Flag },
        { label: 'Audit log', to: '/admin?tab=audit', icon: History },
      ],
    },
    {
      section: 'Insights',
      items: [
        { label: 'Platform analytics', to: '/analytics', icon: BarChart3 },
        { label: 'FoodCycle screening', to: '/foodcycle', icon: Recycle },
      ],
    },
    { section: 'Account', items: [{ label: 'Settings', to: '/settings', icon: Settings }] },
  ]
}

function NavContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  if (!user) return null
  const groups = navForRole(user.role)
  const current = `${location.pathname}${location.search}`

  const isActive = (item: NavItem) => {
    if (item.to.startsWith('/admin')) {
      const tab = new URLSearchParams(location.search).get('tab') || 'overview'
      if (item.to === '/admin?tab=overview') return location.pathname === '/admin' && tab === 'overview'
      return location.pathname === '/admin' && item.to.endsWith(`tab=${tab}`)
    }
    if (item.exact) return location.pathname === item.to
    if (item.to === '/listings') return location.pathname === '/listings' || /^\/listings\/\d+/.test(location.pathname)
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
  }

  return (
    <div className="flex h-full flex-col bg-forest-950 text-cream">
      <div className="flex h-[76px] items-center justify-between px-6">
        <Logo dark />
      </div>

      {user.role === 'donor' && (
        <div className="px-4 pb-2">
          <Link to="/listings/new" onClick={onNavigate} className="flex items-center justify-center gap-2 rounded-xl bg-cream px-4 py-3 text-sm font-bold text-forest-950 transition hover:bg-white">
            <PackagePlus className="h-4 w-4" /> List surplus food
          </Link>
        </div>
      )}

      <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-4" aria-label="Main navigation">
        {groups.map((group) => (
          <div key={group.section}>
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-forest-200/45">{group.section}</p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon
                const active = isActive(item)
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={clsx('nav-link', active && 'nav-link-active')}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    {item.label}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-3">
          <Avatar name={user.full_name} className="h-9 w-9 bg-forest-700 text-[11px] text-cream" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.8125rem] font-bold text-cream">{user.full_name}</p>
            <p className="truncate text-[11px] text-forest-200/65">{user.organization?.name || ROLE_LABELS[user.role]}</p>
          </div>
          <button
            onClick={() => {
              logout()
              navigate('/')
            }}
            className="rounded-lg p-2 text-forest-200/70 transition hover:bg-white/10 hover:text-cream"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-3 px-1 text-[10px] leading-relaxed text-forest-200/40">
          Demo workspace · Kathmandu Valley · Data flagged as demo where seeded.
        </p>
      </div>
    </div>
  )
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { user } = useAuth()
  const location = useLocation()
  const [userMenu, setUserMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setUserMenu(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [])

  if (!user) return null

  return (
    <div className="min-h-screen bg-cream">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[268px] lg:block">
        <NavContent />
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-[1300] lg:hidden">
            <motion.div className="absolute inset-0 bg-forest-950/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
            <motion.aside
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'tween', duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 h-full w-[280px] shadow-lift"
            >
              <button
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-5 z-10 rounded-lg p-2 text-cream/70 hover:bg-white/10 hover:text-cream"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
              <NavContent onNavigate={() => setMobileOpen(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="lg:pl-[268px]">
        <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between gap-3 border-b border-forest-900/[0.07] bg-cream/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-forest-900/10 bg-paper text-forest-900 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <LogoMark className="h-8 w-8 text-forest-900" />
              <span className="font-display text-lg font-semibold text-forest-950">FoodBridge</span>
            </div>
            <div className="hidden items-center gap-2 text-xs font-semibold text-stone-500 lg:flex">
              <span className="inline-flex h-2 w-2 rounded-full bg-forest-500" />
              Kathmandu Valley operations
              <span className="text-stone-300">/</span>
              <span className="text-forest-800">{ROLE_LABELS[user.role]} workspace</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <NotificationsBell />
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setUserMenu((value) => !value)}
                className="flex items-center gap-2.5 rounded-xl border border-forest-900/10 bg-paper py-1.5 pl-1.5 pr-2.5 transition hover:border-forest-900/25"
                aria-label="Account menu"
                aria-expanded={userMenu}
              >
                <Avatar name={user.full_name} className="h-8 w-8 text-[11px]" />
                <span className="hidden text-left sm:block">
                  <span className="block max-w-[140px] truncate text-xs font-bold leading-tight text-forest-950">{user.full_name}</span>
                  <span className="block text-[10px] font-semibold text-stone-500">{ROLE_LABELS[user.role]}</span>
                </span>
              </button>
              <AnimatePresence>
                {userMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 z-[1200] mt-2 w-60 overflow-hidden rounded-2xl border border-forest-900/10 bg-paper p-1.5 shadow-lift"
                  >
                    <div className="px-3 py-2.5">
                      <p className="truncate text-sm font-bold text-forest-950">{user.full_name}</p>
                      <p className="truncate text-xs text-stone-500">{user.email}</p>
                    </div>
                    <Link to="/settings" onClick={() => setUserMenu(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-forest-900 hover:bg-forest-50">
                      <Settings className="h-4 w-4" /> Profile & settings
                    </Link>
                    <NotificationHint />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto w-full max-w-[1320px]"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  )
}

function NotificationHint() {
  // Keeps the account menu useful without duplicating the bell; notifications are always one click away in the header.
  return (
    <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-stone-500">
      <Bell className="h-3.5 w-3.5" /> Notifications are in the bell menu above.
    </div>
  )
}
