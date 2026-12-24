import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, Compass, Layers, MapPin, RefreshCw, Snowflake, Star, Utensils } from 'lucide-react'
import { api } from '../lib/api'
import { errorMessage, kg, relativeTime } from '../lib/format'
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from '../lib/constants'
import type { MapData, MapListing } from '../types'
import { MapView } from '../components/MapView'
import { CategoryIcon } from '../components/CategoryIcon'
import { DeadlinePill } from '../components/DeadlinePill'
import { EmptyState, ErrorState, InlineAlert, PageHeader, SkeletonRows } from '../components/ui'

export default function MapPage() {
  const [data, setData] = useState<MapData | null>(null)
  const [error, setError] = useState('')
  const [category, setCategory] = useState('all')
  const [showNgos, setShowNgos] = useState(true)
  const [showDonors, setShowDonors] = useState(true)
  const [showListings, setShowListings] = useState(true)
  const [realOnly, setRealOnly] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const load = useCallback(async (silent = false) => {
    if (!silent) setData(null)
    setError('')
    try {
      setData(await api<MapData>('/map/data'))
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const listings = useMemo(() => {
    let source = data?.listings ?? []
    if (realOnly) source = source.filter((l) => !l.is_demo)
    return category === 'all' ? source : source.filter((l) => l.category === category)
  }, [data, category, realOnly])

  const selected = useMemo(() => listings.find((l) => l.id === selectedId) ?? listings[0] ?? null, [listings, selectedId])

  const counts = useMemo(() => {
    const orgs = data?.organizations ?? []
    return {
      ngos: orgs.filter((o) => o.org_type === 'ngo').length,
      donors: orgs.filter((o) => o.org_type === 'business').length,
      listings: data?.listings.length ?? 0,
      real: (data?.listings ?? []).filter((l) => !l.is_demo).length,
      demo: (data?.listings ?? []).filter((l) => l.is_demo).length,
    }
  }, [data])

  return (
    <div>
      <PageHeader
        eyebrow="ShareShelf"
        title="Community surplus map"
        description="Available food and verified organizations across the Kathmandu Valley on OpenStreetMap. Select a listing to see its details, or open it to request a collection."
        actions={<button onClick={() => load(true)} className="btn-secondary"><RefreshCw className="h-4 w-4" /> Refresh map</button>}
      />

      <InlineAlert tone="info" className="mb-6">
        <div className="flex items-start gap-2.5">
          <Compass className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
          <p className="text-xs leading-relaxed">
            Only verified organizations and currently available, unexpired donations are shown. Seeded records are labelled “Demo” and do not represent real partnerships. Map tiles © OpenStreetMap contributors.
          </p>
        </div>
      </InlineAlert>

      {error && <ErrorState message={error} onRetry={() => load()} className="card mb-6" />}
      {!error && !data && <div className="card"><SkeletonRows rows={4} className="p-5" /></div>}

      {data && (
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="xl:col-span-8">
            <div className="card overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-forest-900/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="badge border-forest-200 bg-forest-50 text-forest-800"><Star className="h-3 w-3" /> {listings.length} available {listings.length === 1 ? 'listing' : 'listings'}</span>
                  <span className="badge border-forest-900/10 bg-white text-stone-600"><Building2 className="h-3 w-3" /> {counts.ngos} NGOs</span>
                  <span className="badge border-forest-900/10 bg-white text-stone-600"><Utensils className="h-3 w-3" /> {counts.donors} donors</span>
                </div>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="select sm:w-48" aria-label="Filter map by category">
                  <option value="all">All food categories</option>
                  {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <MapView
                listings={listings}
                organizations={data.organizations}
                showListings={showListings}
                showOrganizations={showNgos || showDonors}
                showNgos={showNgos}
                showDonors={showDonors}
                height="560px"
                className="rounded-none border-0"
              />
            </div>

            <div className="card mt-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <p className="flex items-center gap-2 text-xs font-bold text-forest-950"><Layers className="h-4 w-4 text-forest-700" /> Layers</p>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
                  <input type="checkbox" checked={showListings} onChange={(e) => setShowListings(e.target.checked)} className="h-4 w-4 accent-forest-800" />
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-forest-800 text-[10px] text-cream">★</span> Available food
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
                  <input type="checkbox" checked={showNgos} onChange={(e) => setShowNgos(e.target.checked)} className="h-4 w-4 accent-forest-800" />
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#C2673F] text-[10px] font-bold text-white">N</span> Recipient NGOs
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
                  <input type="checkbox" checked={showDonors} onChange={(e) => setShowDonors(e.target.checked)} className="h-4 w-4 accent-forest-800" />
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-forest-700 text-[10px] font-bold text-white">D</span> Food donors
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
                  <input type="checkbox" checked={realOnly} onChange={(e) => setRealOnly(e.target.checked)} className="h-4 w-4 accent-forest-800" />
                  Real offers only (hide demo)
                </label>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-stone-500">
                {counts.real} real {counts.real === 1 ? 'offer' : 'offers'} · {counts.demo} demo {counts.demo === 1 ? 'record' : 'records'} on the map. {data.note} Map generated {relativeTime(data.generated_at)}.
              </p>
            </div>
          </div>

          <div className="xl:col-span-4">
            <div className="card overflow-hidden xl:sticky xl:top-24">
              <div className="flex items-center justify-between gap-3 border-b border-forest-900/[0.07] px-5 py-4">
                <div>
                  <p className="eyebrow">On the map now</p>
                  <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Available surplus</h2>
                </div>
                <span className="text-xs font-semibold text-stone-500">{listings.length} shown</span>
              </div>

              {listings.length === 0 ? (
                <EmptyState
                  icon={MapPin}
                  title={counts.listings === 0 ? 'No surplus is listed right now' : realOnly && counts.real === 0 ? 'No real offers are listed right now' : 'No listings in this category'}
                  description={
                    counts.listings === 0
                      ? 'Verified donors publish surplus throughout the day. Check back soon or switch on donor locations to see who is nearby.'
                      : realOnly && counts.real === 0
                        ? 'All current listings are clearly labelled demo records. Real offers show up here as soon as a verified donor publishes them.'
                        : 'Choose “All food categories” or turn off “Real offers only” to see every available listing on the map.'
                  }
                  action={
                    realOnly && counts.real === 0 && counts.listings > 0
                      ? <button onClick={() => setRealOnly(false)} className="btn-secondary btn-sm">Show demo listings</button>
                      : category !== 'all'
                        ? <button onClick={() => setCategory('all')} className="btn-secondary btn-sm">Show all categories</button>
                        : undefined
                  }
                />
              ) : (
                <>
                  <div className="max-h-[430px] divide-y divide-forest-900/[0.06] overflow-y-auto">
                    {listings.map((listing) => {
                      const active = selected?.id === listing.id
                      return (
                        <button
                          key={listing.id}
                          onClick={() => setSelectedId(listing.id)}
                          className={`flex w-full items-start gap-3 px-5 py-3.5 text-left transition ${active ? 'bg-forest-50' : 'hover:bg-forest-50/50'}`}
                        >
                          <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-forest-900 text-cream' : 'bg-forest-50 text-forest-700'}`}>
                            <CategoryIcon category={listing.category} className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-start justify-between gap-2">
                              <span className="line-clamp-1 text-sm font-bold text-forest-950">{listing.title}</span>
                              {listing.is_demo && <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[9px] font-bold text-stone-500">DEMO</span>}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-stone-500">{listing.organization.name} · {listing.pickup_area} · {kg(listing.quantity_kg)}</span>
                            <DeadlinePill deadline={listing.safe_deadline} status="available" className="mt-1.5" />
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  {selected && <SelectedListing listing={selected} />}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SelectedListing({ listing }: { listing: MapListing }) {
  return (
    <div className="border-t border-forest-900/10 bg-forest-950 p-5 text-cream">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-forest-100">{CATEGORY_LABELS[listing.category]}</span>
        {listing.requires_refrigeration && <span className="inline-flex items-center gap-1 rounded-full bg-sky-400/15 px-2.5 py-1 text-[10px] font-bold text-sky-100"><Snowflake className="h-3 w-3" /> Cold storage</span>}
        {listing.is_demo && <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-forest-100">Demo record</span>}
      </div>
      <h3 className="mt-2.5 font-display text-xl font-semibold leading-tight">{listing.title}</h3>
      <p className="mt-1 text-xs text-forest-100/70">{listing.organization.name} · {listing.pickup_area}</p>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-white/[0.06] px-3.5 py-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-forest-200/55">Quantity available</p>
          <p className="mt-0.5 font-display text-2xl font-semibold leading-none">{kg(listing.quantity_kg)}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-forest-200/55">Collect before</p>
          <DeadlinePill deadline={listing.safe_deadline} status="available" className="mt-1 justify-end text-clay-100" />
        </div>
      </div>
      <Link to={`/listings/${listing.id}`} className="btn-primary mt-4 w-full bg-cream text-forest-950 hover:bg-white">
        View full listing <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  )
}
