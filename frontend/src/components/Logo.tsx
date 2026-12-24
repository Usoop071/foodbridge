import { Link } from 'react-router-dom'
import clsx from 'clsx'

export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="currentColor" />
      <path d="M9 29.5c6.2-10.2 23.8-10.2 30 0" fill="none" stroke="#F6F3EA" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M15.5 29.5v8M32.5 29.5v8" stroke="#9EBEA6" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="24" cy="17.5" r="3.8" fill="#C2673F" />
    </svg>
  )
}

export function Logo({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5" aria-label="FoodBridge home">
      <LogoMark className={clsx('h-9 w-9 shrink-0', dark ? 'text-cream' : 'text-forest-900')} />
      {!compact && (
        <span className={clsx('font-display text-[1.35rem] font-semibold leading-none tracking-tight', dark ? 'text-cream' : 'text-forest-950')}>
          Food<span className="font-light italic">Bridge</span>
        </span>
      )}
    </Link>
  )
}
