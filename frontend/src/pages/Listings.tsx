import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ClipboardList, PackagePlus, Plus, Search, ShieldAlert, Utensils } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { errorMessage, formatDateTime, kg } from '../lib/format'
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from '../lib/constants'
import type { FoodCategory, Listing } from '../types'
import { ListingCard } from '../components/ListingCard'
import { EmptyState, ErrorState, InlineAlert, PageHeader, SkeletonRows, Tabs } from '../components/ui'

const STATUS_TABS = [
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Completed' },
  { id: 'expired', label: 'Expired' },
  { id: 'withdrawn', label: 'Withdrawn' },
  { id: 'redirected', label: 'Redirected' },
  { id: 'all', label: 'All' },
]

export default function Listings() {
  const { user } = useAuth()
  const [listings, setListings] = useState<Listing[] | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('active')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string>('all')

  const load = useCallback(async () => {
    setError('')
    setListings(null)
    try {
      setListings(await api<Listing[]>('/listings?limit=200'))
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const counts = useMemo(() => {
    const data = listings ?? []
    return {
      active: data.filter((l) => ['available', 'reserved', 'assigned'].includes(l.status)).length,
      completed: data.filter((l) => l.status === 'completed').length,
      expired: data.filter((l) => l.status === 'expired').length,
      withdrawn: data.filter((l) => l.status === 'withdrawn').length,
      redirected: data.filter((l) => l.status === 'redirected').length,
      all: data.length,
    } as Record<string, number>
  }, [listings])

  const filtered = useMemo(() => {
    let data = listings ?? []
    if (tab === 'active') data = data.filter((l) => ['available', 'reserved', 'assigned'].includes(l.status))
    else if (tab !== 'all') data = data.filter((l) => l.status === tab)
    if (category !== 'all') data = data.filter((l) => l.category === category)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      data = data.filter((l) => l.title.toLowerCase().includes(q) || l.pickup_area.toLowerCase().includes(q) || l.status.includes(q))
    }
    return data
  }, [listings, tab, category, search])

  const tabItems = STATUS_TABS.map((t) => ({ ...t, count: counts[t.id] ?? 0 }))
  const org = user?.organization
  const blocked = org && org.verification_status !== 'verified'

  return (
    <div>
      <PageHeader
        eyebrow="Donor workspace"
        title="My surplus listings"
        description="Every listing you publish, from the moment it is available until a recipient confirms receipt — or FoodCycle routes it elsewhere."
        actions={
          blocked ? (
            <button className="btn-primary" disabled title="Verification required"><PackagePlus className="h-4 w-4" /> List surplus food</button>
          ) : (
            <Link to="/listings/new" className="btn-primary"><PackagePlus className="h-4 w-4" /> List surplus food</Link>
          )
        }
      />

      {blocked && (
        <InlineAlert tone="warning" className="mb-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <p><strong>{org?.name}</strong> is {org?.verification_status} verification. You can browse your listings, but publishing unlocks once an administrator verifies your organization.</p>
          </div>
        </InlineAlert>
      )}

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs tabs={tabItems} value={tab} onChange={setTab} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-9 sm:w-56" placeholder="Search listings…" aria-label="Search listings" />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="select sm:w-44" aria-label="Filter by category">
            <option value="all">All categories</option>
            {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={load} className="card" />}
      {!error && listings === null && <SkeletonRows rows={4} />}

      {!error && listings && filtered.length === 0 && (
        <div className="card">
          <EmptyState
            icon={ClipboardList}
            title={counts.all === 0 ? 'You haven’t listed any surplus yet' : 'No listings match these filters'}
            description={
              counts.all === 0
                ? 'Publish today’s surplus with a safe collection deadline. FoodBridge will rank nearby recipient NGOs automatically.'
                : 'Try a different status tab, category, or search term.'
            }
            action={
              counts.all === 0 && !blocked ? (
                <Link to="/listings/new" className="btn-primary"><Plus className="h-4 w-4" /> Create your first listing</Link>
              ) : (
                <button onClick={() => { setTab('all'); setCategory('all'); setSearch('') }} className="btn-secondary">Clear filters</button>
              )
            }
          />
        </div>
      )}

      {!error && listings && filtered.length > 0 && (
        <>
          <p className="mb-4 text-xs font-semibold text-stone-500">{filtered.length} {filtered.length === 1 ? 'listing' : 'listings'} · total quantity {kg(filtered.reduce((sum, l) => sum + l.quantity_kg, 0))}</p>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((listing) => (
              <ListingCard
                key={listing.id}
                listing={listing}
                footer={
                  <>
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[11px] text-stone-500">
                      <Utensils className="h-3.5 w-3.5 shrink-0" /> {CATEGORY_LABELS[listing.category as FoodCategory]} · {kg(listing.quantity_kg)}
                    </span>
                    <Link to={`/listings/${listing.id}`} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-forest-800 hover:text-forest-950">
                      Manage <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </>
                }
              />
            ))}
          </div>
          <p className="mt-6 text-xs text-stone-500">Completed listings were confirmed received by their recipient{counts.completed ? `; latest closed ${formatDateTime(listings?.find((l) => l.status === 'completed')?.completed_at)}` : ''}.</p>
        </>
      )}
    </div>
  )
}
