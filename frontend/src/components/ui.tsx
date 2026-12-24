import { useEffect, type ComponentType, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Loader2, RefreshCw, X } from 'lucide-react'
import clsx from 'clsx'
import { STATUS_LABELS, STATUS_STYLES } from '../lib/constants'
import { initials, titleCase } from '../lib/format'

export function Badge({ status, children, className }: { status?: string; children?: ReactNode; className?: string }) {
  const label = children ?? (status ? STATUS_LABELS[status] ?? titleCase(status) : '')
  const style = (status && STATUS_STYLES[status]) || 'bg-stone-100 text-stone-700 border-stone-200'
  return <span className={clsx('badge', style, className)}>{label}</span>
}

export function Avatar({ name, className = 'h-9 w-9 text-xs' }: { name?: string | null; className?: string }) {
  return (
    <span className={clsx('inline-flex shrink-0 items-center justify-center rounded-full bg-forest-100 font-bold text-forest-800', className)} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="max-w-2xl">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-balance text-3xl font-semibold leading-tight text-forest-950 sm:text-[2.15rem]">{title}</h1>
        {description && <p className="mt-2 text-[0.9375rem] leading-relaxed text-stone-600">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

type IconType = ComponentType<{ className?: string }>

export function StatCard({
  label,
  value,
  helper,
  icon: Icon,
  tone = 'forest',
  loading = false,
}: {
  label: string
  value: ReactNode
  helper?: ReactNode
  icon?: IconType
  tone?: 'forest' | 'clay' | 'amber' | 'plain'
  loading?: boolean
}) {
  const tones: Record<string, string> = {
    forest: 'bg-forest-900 text-cream',
    clay: 'bg-clay-50 text-clay-600',
    amber: 'bg-amber-50 text-amber-600',
    plain: 'bg-forest-50 text-forest-700',
  }
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.8125rem] font-semibold text-stone-500">{label}</p>
        {Icon && (
          <span className={clsx('flex h-9 w-9 items-center justify-center rounded-xl', tones[tone])}>
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>
      {loading ? (
        <div className="skeleton mt-3 h-8 w-24" />
      ) : (
        <p className="mt-2 font-display text-[1.9rem] font-semibold leading-none tracking-tight text-forest-950">{value}</p>
      )}
      {helper && <p className="mt-3 text-xs leading-relaxed text-stone-500">{helper}</p>}
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: IconType
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {Icon && (
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-700">
          <Icon className="h-5 w-5" />
        </span>
      )}
      <h3 className="text-lg font-semibold text-forest-950">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-stone-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function LoadingBlock({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <div className={clsx('flex flex-col items-center justify-center gap-3 px-6 py-14 text-sm text-stone-500', className)} role="status">
      <Loader2 className="h-6 w-6 animate-spin text-forest-600" />
      <span>{label}</span>
    </div>
  )
}

export function ErrorState({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div className={clsx('flex flex-col items-center justify-center px-6 py-10 text-center', className)} role="alert">
      <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-clay-50 text-clay-600">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <p className="max-w-md text-sm font-medium leading-relaxed text-forest-950">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn-secondary btn-sm mt-4">
          <RefreshCw className="h-3.5 w-3.5" /> Try again
        </button>
      )}
    </div>
  )
}

export function InlineAlert({
  children,
  tone = 'info',
  className,
}: {
  children: ReactNode
  tone?: 'info' | 'warning' | 'success' | 'danger'
  className?: string
}) {
  const styles = {
    info: 'border-forest-900/10 bg-forest-50 text-forest-900',
    warning: 'border-amber-500/20 bg-amber-50 text-amber-600',
    success: 'border-forest-600/20 bg-forest-50 text-forest-800',
    danger: 'border-red-200 bg-red-50 text-red-700',
  }
  return <div className={clsx('rounded-xl border px-4 py-3 text-sm leading-relaxed', styles[tone], className)}>{children}</div>
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[1500] flex items-end justify-center p-0 sm:items-center sm:p-6">
          <motion.div
            className="absolute inset-0 bg-forest-950/55 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={clsx('relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-paper shadow-lift sm:rounded-3xl', widths[size])}
          >
            <div className="flex items-start justify-between gap-4 border-b border-forest-900/10 px-6 py-5">
              <div>
                <h2 className="text-xl font-semibold text-forest-950">{title}</h2>
                {description && <p className="mt-1 text-sm leading-relaxed text-stone-500">{description}</p>}
              </div>
              <button onClick={onClose} className="rounded-lg p-1.5 text-stone-500 transition hover:bg-forest-900/5 hover:text-forest-900" aria-label="Close dialog">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-forest-900/10 bg-forest-50/50 px-6 py-4">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string
  htmlFor?: string
  hint?: string
  error?: string
  required?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="label">
        {label}
        {required && <span className="ml-0.5 text-clay-600">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1.5 text-xs leading-relaxed text-stone-500">{hint}</p>}
      {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
    </div>
  )
}

export function Tabs({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { id: string; label: string; count?: number }[]
  value: string
  onChange: (id: string) => void
  className?: string
}) {
  return (
    <div className={clsx('no-scrollbar flex gap-1 overflow-x-auto rounded-xl border border-forest-900/10 bg-paper p-1', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={clsx(
            'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-semibold transition',
            value === tab.id ? 'bg-forest-900 text-cream shadow-sm' : 'text-stone-600 hover:bg-forest-50 hover:text-forest-900',
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className={clsx('rounded-full px-1.5 py-0.5 text-[10px] leading-none', value === tab.id ? 'bg-white/15 text-cream' : 'bg-forest-900/5 text-stone-600')}>{tab.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

export function ProgressBar({ value, tone = 'forest' }: { value: number; tone?: 'forest' | 'clay' | 'amber' }) {
  const colors = { forest: 'bg-forest-700', clay: 'bg-clay-500', amber: 'bg-amber-500' }
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-forest-900/[0.07]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
      <div className={clsx('h-full rounded-full transition-all duration-500', colors[tone])} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function SkeletonRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={clsx('space-y-3', className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 rounded-2xl border border-forest-900/10 bg-paper p-4">
          <div className="skeleton h-11 w-11 shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-2/5" />
            <div className="skeleton h-3 w-3/5" />
          </div>
          <div className="skeleton hidden h-7 w-20 sm:block" />
        </div>
      ))}
    </div>
  )
}
