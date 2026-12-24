export function parseUTC(value?: string | null): Date | null {
  if (!value) return null
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value)
  const date = new Date(hasZone ? value : `${value}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

const NPT = 'Asia/Kathmandu'

export function formatDateTime(value?: string | null, withZone = true): string {
  const date = parseUTC(value)
  if (!date) return '—'
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: NPT,
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date)
  return withZone ? `${formatted} NPT` : formatted
}

export function formatDate(value?: string | null): string {
  const date = parseUTC(value)
  if (!date) return '—'
  return new Intl.DateTimeFormat('en-GB', { timeZone: NPT, day: '2-digit', month: 'short', year: 'numeric' }).format(date)
}

export function formatTime(value?: string | null): string {
  const date = parseUTC(value)
  if (!date) return '—'
  return new Intl.DateTimeFormat('en-GB', { timeZone: NPT, hour: 'numeric', minute: '2-digit', hour12: true }).format(date)
}

export function formatShortDay(value?: string | null): string {
  const date = parseUTC(value)
  if (!date) return '—'
  return new Intl.DateTimeFormat('en-GB', { timeZone: NPT, day: 'numeric', month: 'short' }).format(date)
}

export function relativeTime(value?: string | null): string {
  const date = parseUTC(value)
  if (!date) return ''
  const diffMs = date.getTime() - Date.now()
  const abs = Math.abs(diffMs)
  const minutes = Math.round(abs / 60000)
  if (minutes < 1) return diffMs >= 0 ? 'in a moment' : 'just now'
  if (minutes < 60) return diffMs >= 0 ? `in ${minutes}m` : `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return diffMs >= 0 ? `in ${hours}h` : `${hours}h ago`
  const days = Math.round(hours / 24)
  return diffMs >= 0 ? `in ${days}d` : `${days}d ago`
}

export function kg(value?: number | null, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0 kg'
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits
  return `${rounded.toLocaleString('en-IN', { maximumFractionDigits: digits })} kg`
}

export function num(value?: number | null, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return value.toLocaleString('en-IN', { maximumFractionDigits: digits })
}

export function pct(value?: number | null): string {
  if (value === null || value === undefined) return '—'
  return `${Math.round(value)}%`
}

export function deadlineLabel(deadline?: string | null, status?: string): string {
  if (!deadline) return '—'
  if (status && ['completed', 'expired', 'withdrawn', 'redirected'].includes(status)) return formatDateTime(deadline)
  const date = parseUTC(deadline)
  if (!date) return '—'
  const diff = date.getTime() - Date.now()
  if (diff <= 0) return 'Deadline passed'
  const hours = Math.floor(diff / 3600000)
  const minutes = Math.floor((diff % 3600000) / 60000)
  if (hours >= 24) {
    const days = Math.floor(hours / 24)
    return `${days}d ${hours % 24}h left`
  }
  return `${hours}h ${minutes}m left`
}

export function initials(name?: string | null): string {
  if (!name) return 'FB'
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

/** Convert a UTC ISO timestamp to an input[type=datetime-local] value in Nepal time. */
export function toKathmanduInput(date: Date): string {
  const shifted = new Date(date.getTime() + (5 * 60 + 45) * 60000)
  return shifted.toISOString().slice(0, 16)
}

/** Interpret an input[type=datetime-local] value as Nepal time and convert it to UTC ISO. */
export function fromKathmanduInput(value: string): string {
  return new Date(`${value}:00+05:45`).toISOString()
}

export function kathmanduToday(): string {
  return new Date(Date.now() + (5 * 60 + 45) * 60000).toISOString().slice(0, 10)
}

export function titleCase(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}
