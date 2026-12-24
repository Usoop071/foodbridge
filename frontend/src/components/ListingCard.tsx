import { Link } from 'react-router-dom'
import { ArrowUpRight, MapPin, Snowflake, Users } from 'lucide-react'
import clsx from 'clsx'
import type { Listing } from '../types'
import { CATEGORY_LABELS, CATEGORY_STYLES, STORAGE_LABELS } from '../lib/constants'
import { formatDateTime, kg } from '../lib/format'
import { Badge, ProgressBar } from './ui'
import { CategoryIcon } from './CategoryIcon'
import { DeadlinePill } from './DeadlinePill'

export function ListingCard({
  listing,
  to,
  showMatch = false,
  footer,
  compact = false,
}: {
  listing: Listing
  to?: string
  showMatch?: boolean
  footer?: React.ReactNode
  compact?: boolean
}) {
  const target = to ?? `/listings/${listing.id}`
  const urgent = listing.urgency === 'critical' || listing.urgency === 'urgent'
  return (
    <article className="card group flex h-full flex-col overflow-hidden transition duration-300 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx('badge', CATEGORY_STYLES[listing.category])}>
              <CategoryIcon category={listing.category} className="h-3.5 w-3.5" />
              {CATEGORY_LABELS[listing.category]}
            </span>
            {listing.is_demo && <span className="badge border-stone-200 bg-stone-100 text-stone-500">Demo data</span>}
          </div>
          {listing.status !== 'available' ? <Badge status={listing.status} /> : urgent ? <span className="badge border-clay-100 bg-clay-50 text-clay-600">Time-sensitive</span> : null}
        </div>

        <Link to={target} className="mt-3 block">
          <h3 className="text-balance text-[1.2rem] font-semibold leading-snug text-forest-950 transition group-hover:text-forest-700">{listing.title}</h3>
        </Link>
        <p className="mt-1 text-xs font-semibold text-stone-500">
          {listing.organization.name} · {listing.pickup_area}
        </p>

        {!compact && listing.description && <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-stone-600">{listing.description}</p>}

        <div className="mt-4 flex items-end justify-between gap-3 border-t border-forest-900/[0.07] pt-4">
          <div>
            <p className="font-display text-2xl font-semibold leading-none text-forest-950">{kg(listing.quantity_kg)}</p>
            <p className="mt-1 text-[11px] font-semibold text-stone-500">
              {listing.servings ? `≈ ${listing.servings.toLocaleString('en-IN')} servings · ` : ''}
              {STORAGE_LABELS[listing.storage_type]}
            </p>
          </div>
          <div className="text-right">
            <DeadlinePill deadline={listing.safe_deadline} status={listing.status} />
            <p className="mt-1 text-[11px] text-stone-400">by {formatDateTime(listing.safe_deadline, false)}</p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-stone-500">
          <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {listing.pickup_area}</span>
          {listing.requires_refrigeration && <span className="inline-flex items-center gap-1 text-sky-700"><Snowflake className="h-3.5 w-3.5" /> Cold storage needed</span>}
          {showMatch && listing.distance_km != null && <span>{listing.distance_km.toFixed(1)} km away</span>}
        </div>

        {showMatch && listing.match_score != null && (
          <div className="mt-4 rounded-xl border border-forest-900/[0.08] bg-forest-50/60 p-3.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-bold text-forest-900">Match score</span>
              <span className="font-display text-base font-semibold text-forest-950">{Math.round(listing.match_score)}<span className="text-xs font-normal text-stone-500">/100</span></span>
            </div>
            <ProgressBar value={listing.match_score} tone={listing.match_score >= 75 ? 'forest' : listing.match_score >= 55 ? 'amber' : 'clay'} />
            {listing.match_reasons && listing.match_reasons.length > 0 && (
              <ul className="mt-2.5 space-y-1">
                {listing.match_reasons.slice(0, 2).map((reason) => (
                  <li key={reason} className="flex items-start gap-1.5 text-[11px] leading-snug text-stone-600">
                    <Users className="mt-0.5 h-3 w-3 shrink-0 text-forest-600" />
                    {reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-forest-900/[0.07] bg-forest-50/40 px-5 py-3">
        {footer ?? (
          <>
            <span className="truncate text-[11px] text-stone-500">Listed {formatDateTime(listing.created_at, false)}</span>
            <Link to={target} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-forest-800 transition group-hover:text-forest-950">
              View details <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </>
        )}
      </div>
    </article>
  )
}
