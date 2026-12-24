import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, CheckCheck, HandHeart, Inbox, PackageCheck, ShieldAlert, Truck } from 'lucide-react'
import { api } from '../lib/api'
import { relativeTime } from '../lib/format'
import type { AppNotification, NotificationList } from '../types'
import { useToast } from './Toast'

const ICONS: Record<string, typeof Bell> = {
  request: Inbox,
  approval: PackageCheck,
  rejection: Inbox,
  assignment: Truck,
  pickup: Truck,
  delivery: PackageCheck,
  completed: HandHeart,
  moderation: ShieldAlert,
  system: Bell,
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<NotificationList>({ items: [], unread_count: 0 })
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const toast = useToast()

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const result = await api<NotificationList>('/notifications?limit=15')
      setData(result)
    } catch {
      // Silent for background refresh; user-triggered errors are shown below.
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(true)
  }, [load])

  useEffect(() => {
    if (!open) return
    load(true)
    const onPointer = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, load])

  async function markRead(item: AppNotification, navigateAfter: boolean) {
    setBusyId(item.id)
    try {
      if (!item.is_read) {
        await api(`/notifications/${item.id}/read`, { method: 'POST' })
        setData((current) => ({
          items: current.items.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)),
          unread_count: Math.max(0, current.unread_count - 1),
        }))
      }
      if (navigateAfter && item.link) {
        setOpen(false)
        navigate(item.link)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update notification')
    } finally {
      setBusyId(null)
    }
  }

  async function markAll() {
    try {
      await api('/notifications/read-all', { method: 'POST' })
      setData((current) => ({ items: current.items.map((n) => ({ ...n, is_read: true })), unread_count: 0 }))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not mark notifications as read')
    }
  }

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        onClick={() => setOpen((value) => !value)}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-forest-900/10 bg-paper text-forest-900 transition hover:border-forest-900/25 hover:bg-forest-50"
        aria-label={`Notifications${data.unread_count ? `, ${data.unread_count} unread` : ''}`}
        aria-expanded={open}
      >
        <Bell className="h-[18px] w-[18px]" />
        {data.unread_count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-clay-600 px-1 text-[10px] font-bold text-white">
            {data.unread_count > 9 ? '9+' : data.unread_count}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 z-[1200] mt-2 w-[min(92vw,24rem)] overflow-hidden rounded-2xl border border-forest-900/10 bg-paper shadow-lift"
          >
            <div className="flex items-center justify-between border-b border-forest-900/10 px-4 py-3.5">
              <div>
                <p className="text-sm font-bold text-forest-950">Notifications</p>
                <p className="text-xs text-stone-500">{data.unread_count ? `${data.unread_count} unread` : 'You are all caught up'}</p>
              </div>
              <button onClick={markAll} disabled={!data.unread_count} className="btn-ghost btn-sm disabled:opacity-40">
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              {loading && data.items.length === 0 && <p className="px-4 py-8 text-center text-sm text-stone-500">Loading notifications…</p>}
              {!loading && data.items.length === 0 && (
                <div className="px-6 py-10 text-center">
                  <Bell className="mx-auto mb-3 h-6 w-6 text-forest-300" />
                  <p className="text-sm font-semibold text-forest-950">No notifications yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-stone-500">Request updates, collection steps, and confirmations will appear here.</p>
                </div>
              )}
              {data.items.map((item) => {
                const Icon = ICONS[item.type] ?? Bell
                return (
                  <button
                    key={item.id}
                    onClick={() => markRead(item, true)}
                    disabled={busyId === item.id}
                    className={`flex w-full items-start gap-3 border-b border-forest-900/[0.06] px-4 py-3.5 text-left transition last:border-b-0 hover:bg-forest-50/60 ${item.is_read ? 'opacity-70' : ''}`}
                  >
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${item.is_read ? 'bg-stone-100 text-stone-500' : 'bg-forest-100 text-forest-800'}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className={`text-[0.8125rem] leading-snug text-forest-950 ${item.is_read ? 'font-medium' : 'font-bold'}`}>{item.title}</span>
                        {!item.is_read && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-clay-500" />}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-stone-600">{item.message}</span>
                      <span className="mt-1.5 block text-[11px] font-medium text-stone-400">{relativeTime(item.created_at)}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
