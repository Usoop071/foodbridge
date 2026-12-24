import { Clock3 } from 'lucide-react'
import clsx from 'clsx'
import { deadlineLabel } from '../lib/format'

export function DeadlinePill({ deadline, status, className }: { deadline?: string | null; status?: string; className?: string }) {
  const closed = status && ['completed', 'expired', 'withdrawn', 'redirected'].includes(status)
  const label = deadlineLabel(deadline, status)
  const urgent = !closed && (label.includes('Deadline passed') || /^\d+h/.test(label) || /^\d+d [0-3]h/.test(label))
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 text-xs font-semibold',
        closed ? 'text-stone-500' : urgent ? 'text-clay-600' : 'text-forest-700',
        className,
      )}
    >
      <Clock3 className="h-3.5 w-3.5" />
      {label}
    </span>
  )
}
