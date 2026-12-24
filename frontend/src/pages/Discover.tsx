import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Compass, Map as MapIcon, Search, SlidersHorizontal, Sparkles } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { errorMessage } from '../lib/format'
import { CATEGORY_OPTIONS } from '../lib/constants'
import type { Listing } from '../types'
import { ListingCard } from '../components/ListingCard'
import { EmptyState, ErrorState, InlineAlert, PageHeader, SkeletonRows } from '../components/ui'

type SortKey = 'auto' | 'deadline' | 'distance' | 'newest'

export default function Discover() {
  const { user } = useAuth()
  const [listings, setListings] = useState<Listing[] | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState<SortKey>('auto')
  const [maxDistance, setMaxDistance] = useState(15)
  const [hideBlocked, setHideBlocked] = useState(false)
  const [realOnly, setRealOnly] = useState(false)

  const load = useCallback(async () => {
    setError('')
    setListings(null)
    try {
      setListings(await api<Listing[]>('/listings?sort=auto&limit=100'))
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const processed = useMemo(() => {
    let data = [...(listings ?? [])]
    if (realOnly) data = data.filter((l) => !l.is_demo)
    if (category !== 'all') data = data.filter((l) => l.category === category)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      data = data.filter((l) => l.title.toLowerCase().includes(q) || l.organization.name.toLowerCase().includes(q) || l.pickup_area.toLowerCase().includes(q) || (l.description ?? '').toLowerCase().includes(q))
    }
    if (maxDistance < 15) data = data.filter((l) => (l.distance_km ?? 0) <= maxDistance)
    if (hideBlocked) data = data.filter((l) => !(l.match_reasons ?? []).some((reason) => reason.startsWith('does not accept') || reason.startsWith('lacks the refrigeration') || reason.startsWith('cannot reach')))
    if (sort === 'deadline') data.sort((a, b) => new Date(`${a.safe_deadline}Z`).getTime() - new Date(`${b.safe_deadline}Z`).getTime())
    else if (sort === 'distance') data.sort((a, b) => (a.distance_km ?? 99) - (b.distance_km ?? 99))
    else if (sort === 'newest') data.sort((a, b) => new Date(`${b.created_at}Z`).getTime() - new Date(`${a.created_at}Z`).getTime())
    else data.sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1) || new Date(`${a.safe_deadline}Z`).getTime() - new Date(`${b.safe_deadline}Z`).getTime())
    return data
  }, [listings, category, search, sort, maxDistance, hideBlocked, realOnly])

  const eligibleCount = useMemo(() => (listings ?? []).filter((l) => l.match_score != null && l.match_score >= 60 && (!realOnly || !l.is_demo)).length, [listings, realOnly])
  const realCount = useMemo(() => (listings ?? []).filter((l) => !l.is_demo).length, [listings])
  const demoCount = useMemo(() => (listings ?? []).filter((l) => l.is_demo).length, [listings])
  const org = user?.organization
  const blocked = org && org.verification_status !== 'verified'

  return (
    <div>
      <PageHeader
        eyebrow="Recipient workspace"
        title="Discover surplus food"
        description="Fresh listings from verified donors, scored for your organization’s accepted categories, distance, free storage capacity, deadline reachability, and cold storage."
        actions={<Link to="/map" className="btn-secondary"><MapIcon className="h-4 w-4" /> Open ShareShelf map</Link>}
      />

      {blocked && (
        <InlineAlert tone="warning" className="mb-6">
          <div className="flex items-start gap-3"><SlidersHorizontal className="mt-0.5 h-5 w-5 shrink-0" /><p><strong>{org?.name}</strong> is {org?.verification_status} verification. You can browse and see match scores, but you can only submit requests once an administrator verifies your organization.</p></div>
        </InlineAlert>
      )}

      {!blocked && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-forest-900/10 bg-forest-50 px-4 py-3.5 text-sm leading-relaxed text-forest-900">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-forest-700" />
          <p>
            <strong>{eligibleCount} {eligibleCount === 1 ? 'listing looks like a strong fit' : 'listings look like a strong fit'}</strong> for {org?.name} right now. Every card explains its score. Listed food is not counted as rescued — only receipts your organization confirms.
          </p>
        </div>
      )}

      <div className="card mb-6 p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-9" placeholder="Search food, donor, or area…" aria-label="Search available food" />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="select md:col-span-3" aria-label="Filter by category">
            <option value="all">All categories</option>
            {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="select md:col-span-2" aria-label="Sort listings">
            <option value="auto">Best match first</option>
            <option value="deadline">Deadline soonest</option>
            <option value="distance">Nearest first</option>
            <option value="newest">Newest first</option>
          </select>
          <div className="md:col-span-3">
            <label htmlFor="distance-filter" className="flex items-center justify-between text-[11px] font-bold text-stone-500"><span>Within {maxDistance === 15 ? '15+ km' : `${maxDistance} km`}</span></label>
            <input id="distance-filter" type="range" min={1} max={15} step={1} value={maxDistance} onChange={(e) => setMaxDistance(Number(e.target.value))} className="mt-2 w-full accent-forest-800" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-forest-900/[0.07] pt-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
              <input type="checkbox" checked={hideBlocked} onChange={(e) => setHideBlocked(e.target.checked)} className="h-4 w-4 accent-forest-800" />
              Hide listings with category, cold-storage, or deadline blockers
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
              <input type="checkbox" checked={realOnly} onChange={(e) => setRealOnly(e.target.checked)} className="h-4 w-4 accent-forest-800" />
              Real offers only (hide demo records)
            </label>
          </div>
          <p className="text-xs text-stone-500">
            {listings
              ? `${processed.length} of ${listings.length} available · ${realCount} real ${realCount === 1 ? 'offer' : 'offers'} · ${demoCount} demo`
              : 'Loading listings…'}
          </p>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={load} className="card" />}
      {!error && listings === null && <SkeletonRows rows={4} />}

      {!error && listings && processed.length === 0 && (
        <div className="card">
          <EmptyState
            icon={Compass}
            title={listings.length === 0 ? 'No surplus is available right now' : realOnly && realCount === 0 ? 'No real offers are listed right now' : 'No listings match these filters'}
            description={
              listings.length === 0
                ? 'Verified donors publish surplus throughout the day. Check back soon or view the ShareShelf map for donor locations.'
                : realOnly && realCount === 0
                  ? 'Every current listing is a clearly labelled demo record. Real offers appear here automatically when a verified donor publishes surplus from their account.'
                  : 'Widen the distance limit, clear the search, or turn off the filters.'
            }
            action={
              realOnly && realCount === 0 && listings.length > 0 ? (
                <button onClick={() => setRealOnly(false)} className="btn-secondary">Show demo listings</button>
              ) : listings.length === 0 ? (
                <Link to="/map" className="btn-primary"><MapIcon className="h-4 w-4" /> View ShareShelf map</Link>
              ) : (
                <button onClick={() => { setSearch(''); setCategory('all'); setMaxDistance(15); setHideBlocked(false); setRealOnly(false) }} className="btn-secondary">Clear filters</button>
              )
            }
          />
        </div>
      )}

      {!error && listings && processed.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {processed.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              showMatch
              footer={
                <>
                  <span className="text-[11px] text-stone-500">{listing.match_score != null && listing.match_score >= 60 ? 'Strong fit for your NGO' : 'Review details before requesting'}</span>
                  <Link to={`/listings/${listing.id}`} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-forest-800 hover:text-forest-950">
                    Review & request <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
