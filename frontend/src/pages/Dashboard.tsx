import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Compass,
  HandHeart,
  Inbox,
  Leaf,
  Map as MapIcon,
  PackageCheck,
  PackagePlus,
  Route as RouteIcon,
  ShieldAlert,
  Sparkles,
  Truck,
  Utensils,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { formatDate, formatDateTime, kg, pct, relativeTime, titleCase } from '../lib/format'
import { CATEGORY_LABELS, ROLE_LABELS } from '../lib/constants'
import type { AnalyticsOverview, DonationRequest, Forecast, Listing, RoutePlan } from '../types'
import { DeadlinePill } from '../components/DeadlinePill'
import { ListingCard } from '../components/ListingCard'
import { Badge, EmptyState, ErrorState, InlineAlert, PageHeader, ProgressBar, SkeletonRows, StatCard } from '../components/ui'

export default function Dashboard() {
  const { user } = useAuth()
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null)
  const [analyticsError, setAnalyticsError] = useState('')
  const [listings, setListings] = useState<Listing[] | null>(null)
  const [requests, setRequests] = useState<DonationRequest[] | null>(null)
  const [routes, setRoutes] = useState<RoutePlan[] | null>(null)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [forecastError, setForecastError] = useState('')

  const loadAnalytics = useCallback(async () => {
    setAnalyticsError('')
    try {
      setAnalytics(await api<AnalyticsOverview>('/analytics/overview?days=30'))
    } catch (error) {
      setAnalyticsError(error instanceof Error ? error.message : 'Could not load analytics')
    }
  }, [])

  const loadRoleData = useCallback(async () => {
    if (!user) return
    try {
      if (user.role === 'donor') {
        const [listingData, requestData] = await Promise.all([
          api<Listing[]>('/listings?limit=100'),
          api<DonationRequest[]>('/requests'),
        ])
        setListings(listingData)
        setRequests(requestData)
      } else if (user.role === 'recipient') {
        const [listingData, requestData] = await Promise.all([
          api<Listing[]>('/listings?sort=auto&limit=6'),
          api<DonationRequest[]>('/requests'),
        ])
        setListings(listingData)
        setRequests(requestData)
      } else if (user.role === 'volunteer') {
        setRoutes(await api<RoutePlan[]>('/routes'))
      }
    } catch {
      // The section-level error states cover missing data; analytics loads independently.
    }
  }, [user])

  useEffect(() => {
    loadAnalytics()
    loadRoleData()
    if (user?.role === 'donor') {
      api<Forecast>('/predictions/forecast')
        .then(setForecast)
        .catch((error) => setForecastError(error instanceof Error ? error.message : 'Forecast unavailable'))
    }
  }, [loadAnalytics, loadRoleData, user?.role])

  const pendingOrg = user?.organization && user.organization.verification_status !== 'verified' ? user.organization : null

  const activeListings = useMemo(() => (listings ?? []).filter((l) => ['available', 'reserved', 'assigned'].includes(l.status)), [listings])
  const pendingRequests = useMemo(() => (requests ?? []).filter((r) => r.status === 'pending'), [requests])
  const awaitingReceipt = useMemo(
    () => (requests ?? []).filter((r) => r.status === 'approved' && r.listing.status === 'delivered'),
    [requests],
  )
  const activeRoute = useMemo(() => (routes ?? []).find((r) => r.status === 'active' && r.assignments.some((a) => ['assigned', 'accepted', 'picked_up'].includes(a.status))), [routes])

  if (!user) return null
  if (user.role === 'admin') return <Navigate to="/admin" replace />

  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: 'numeric', hour12: false }).format(new Date()))
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const firstName = user.full_name.split(' ')[0]

  const copy = {
    donor: {
      eyebrow: `${ROLE_LABELS[user.role]} overview`,
      title: `${greeting}, ${firstName}.`,
      description: 'Here is what your kitchen has shared, what needs a decision, and what WasteWise expects next.',
    },
    recipient: {
      eyebrow: 'Recipient NGO overview',
      title: `${greeting}, ${firstName}.`,
      description: 'Find compatible surplus nearby, track active requests, and confirm receipts when food arrives.',
    },
    volunteer: {
      eyebrow: 'Volunteer overview',
      title: `${greeting}, ${firstName}.`,
      description: 'Your active collection run, deadlines, and the impact of every confirmed handover.',
    },
  }[user.role]

  return (
    <div>
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        actions={
          user.role === 'donor' ? (
            <Link to="/listings/new" className="btn-primary"><PackagePlus className="h-4 w-4" /> List surplus food</Link>
          ) : user.role === 'recipient' ? (
            <Link to="/discover" className="btn-primary"><Compass className="h-4 w-4" /> Discover food</Link>
          ) : (
            <Link to="/routes" className="btn-primary"><Truck className="h-4 w-4" /> Open collection runs</Link>
          )
        }
      />

      {pendingOrg && (
        <InlineAlert tone={pendingOrg.verification_status === 'pending' ? 'warning' : 'danger'} className="mb-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">
                {pendingOrg.verification_status === 'pending'
                  ? `${pendingOrg.name} is awaiting administrator verification.`
                  : `${pendingOrg.name} is marked ${pendingOrg.verification_status}.`}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed opacity-90">
                {pendingOrg.verification_status === 'pending'
                  ? `You can review your details now. ${user.role === 'donor' ? 'Publishing surplus' : 'Requesting donations'} unlocks as soon as an administrator verifies the organization.`
                  : 'Contact the platform team or review your details in settings. Administrator notes appear in Profile & settings.'}
              </p>
              <Link to="/settings" className="link mt-1.5 inline-flex text-xs">Review organization details <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
          </div>
        </InlineAlert>
      )}

      {analyticsError && !analytics && <ErrorState message={analyticsError} onRetry={loadAnalytics} className="card mb-6" />}

      {/* Role-specific stats */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {user.role === 'donor' && (
          <>
            <StatCard label="Successfully distributed" icon={HandHeart} tone="forest" loading={!analytics} value={kg(analytics?.metrics.distributed_kg)} helper="Recipient-confirmed receipts in the last 30 days. Listed food is not counted." />
            <StatCard label="Active listings" icon={ClipboardList} tone="plain" loading={!analytics} value={analytics?.metrics.active_listings ?? '—'} helper={`${analytics?.metrics.total_listings ?? 0} listings created in this period`} />
            <StatCard label="Pending requests" icon={Inbox} tone="amber" loading={requests === null} value={pendingRequests.length} helper="Requests waiting for your approval" />
            <StatCard label="Redirected to processing" icon={Leaf} tone="clay" loading={!analytics} value={kg(analytics?.metrics.redirected_kg)} helper="Unsuitable food sent to documented waste pathways" />
          </>
        )}
        {user.role === 'recipient' && (
          <>
            <StatCard label="Food received" icon={HandHeart} tone="forest" loading={!analytics} value={kg(analytics?.metrics.distributed_kg)} helper="Receipts your organization confirmed in the last 30 days" />
            <StatCard label="Awaiting your confirmation" icon={PackageCheck} tone="amber" loading={requests === null} value={awaitingReceipt.length} helper="Delivered food that still needs a receipt confirmation" />
            <StatCard label="Active requests" icon={Inbox} tone="plain" loading={requests === null} value={(requests ?? []).filter((r) => ['pending', 'approved'].includes(r.status)).length} helper="Pending approval or in active collection" />
            <StatCard label="Available nearby" icon={Compass} tone="plain" loading={listings === null} value={listings?.length ?? '—'} helper="Compatible listings ranked by the matching engine" />
          </>
        )}
        {user.role === 'volunteer' && (
          <>
            <StatCard label="Confirmed deliveries" icon={HandHeart} tone="forest" loading={!analytics} value={analytics?.metrics.successful_deliveries ?? '—'} helper="Recipient-confirmed handovers from your runs" />
            <StatCard label="Distance collected" icon={RouteIcon} tone="plain" loading={!analytics} value={`${analytics?.metrics.collection_distance_km ?? 0} km`} helper="Total route distance across your assignments" />
            <StatCard label="Active runs" icon={Truck} tone="amber" loading={routes === null} value={(routes ?? []).filter((r) => r.status === 'active').length} helper="Routes currently assigned to you" />
            <StatCard label="On-time rate" icon={Clock3} tone="plain" loading={!analytics} value={pct(analytics?.collection_performance.on_time_rate)} helper="Deliveries completed before the safe deadline" />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-12">
        {/* Left primary column */}
        <div className="space-y-6 xl:col-span-8">
          {user.role === 'donor' && (
            <>
              <section className="card overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="text-xl font-semibold text-forest-950">Active surplus</h2>
                    <p className="mt-0.5 text-xs text-stone-500">Live listings moving through the rescue workflow.</p>
                  </div>
                  <Link to="/listings" className="btn-secondary btn-sm">All listings <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
                {listings === null ? (
                  <SkeletonRows rows={3} className="p-5" />
                ) : activeListings.length === 0 ? (
                  <EmptyState
                    icon={Utensils}
                    title="No active surplus listed"
                    description="When you list today’s surplus, FoodBridge scores nearby recipient NGOs and tracks every request here."
                    action={<Link to="/listings/new" className="btn-primary"><PackagePlus className="h-4 w-4" /> List surplus food</Link>}
                  />
                ) : (
                  <div className="divide-y divide-forest-900/[0.06]">
                    {activeListings.slice(0, 5).map((listing) => (
                      <Link key={listing.id} to={`/listings/${listing.id}`} className="group flex flex-col gap-3 px-5 py-4 transition hover:bg-forest-50/50 sm:flex-row sm:items-center sm:px-6">
                        <div className="flex min-w-0 flex-1 items-start gap-3.5">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-forest-50 text-forest-800">
                            <Utensils className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-bold text-forest-950 group-hover:text-forest-700">{listing.title}</p>
                            <p className="mt-0.5 text-xs text-stone-500">{kg(listing.quantity_kg)} · {CATEGORY_LABELS[listing.category]} · {listing.pickup_area}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <Badge status={listing.status} />
                              <DeadlinePill deadline={listing.safe_deadline} status={listing.status} />
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight className="hidden h-4 w-4 shrink-0 text-stone-400 transition group-hover:text-forest-800 sm:block" />
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="card overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="text-xl font-semibold text-forest-950">Requests needing a decision</h2>
                    <p className="mt-0.5 text-xs text-stone-500">Approving one request reserves the listing and declines the others.</p>
                  </div>
                  <Link to="/requests" className="btn-secondary btn-sm">All requests <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
                {requests === null ? (
                  <SkeletonRows rows={2} className="p-5" />
                ) : pendingRequests.length === 0 ? (
                  <EmptyState icon={Inbox} title="No pending requests" description="You’re all caught up. New requests will appear here and in your notifications." />
                ) : (
                  <div className="divide-y divide-forest-900/[0.06]">
                    {pendingRequests.slice(0, 4).map((req) => (
                      <div key={req.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-forest-950">{req.recipient_organization.name} <span className="font-medium text-stone-500">requested</span> {kg(req.quantity_kg)}</p>
                          <p className="mt-0.5 truncate text-xs text-stone-500">{req.listing.title} · {relativeTime(req.created_at)}</p>
                        </div>
                        <Link to={`/listings/${req.listing_id}`} className="btn-primary btn-sm shrink-0">Review request</Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {user.role === 'recipient' && (
            <>
              {awaitingReceipt.length > 0 && (
                <section className="rounded-2xl border border-clay-500/25 bg-clay-50 p-5 sm:p-6">
                  <div className="flex items-start gap-3">
                    <PackageCheck className="mt-0.5 h-5 w-5 shrink-0 text-clay-600" />
                    <div className="min-w-0 flex-1">
                      <h2 className="text-lg font-semibold text-forest-950">Delivery awaiting confirmation</h2>
                      <p className="mt-1 text-sm leading-relaxed text-stone-600">
                        Inspect the food, then confirm receipt. Until you do, it is not counted as rescued.
                      </p>
                      <div className="mt-3 space-y-2">
                        {awaitingReceipt.map((req) => (
                          <div key={req.id} className="flex flex-col justify-between gap-2 rounded-xl border border-clay-500/15 bg-paper px-4 py-3 sm:flex-row sm:items-center">
                            <div>
                              <p className="text-sm font-bold text-forest-950">{req.listing.title}</p>
                              <p className="text-xs text-stone-500">{kg(req.quantity_kg)} from {req.listing.organization?.name}</p>
                            </div>
                            <Link to="/requests" className="btn-clay btn-sm shrink-0">Confirm receipt</Link>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              <section>
                <div className="mb-4 flex items-end justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-forest-950">Recommended for your organization</h2>
                    <p className="mt-0.5 text-xs text-stone-500">Ranked by category fit, distance, capacity, deadline, and cold storage.</p>
                  </div>
                  <Link to="/discover" className="btn-secondary btn-sm shrink-0">See all <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
                {listings === null ? (
                  <SkeletonRows rows={3} />
                ) : listings.length === 0 ? (
                  <div className="card">
                    <EmptyState icon={Compass} title="No available food matches right now" description="Verified donors publish surplus throughout the day. Check the ShareShelf map or update your accepted categories to see more." action={<Link to="/discover" className="btn-primary">Refresh matches</Link>} />
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {listings.slice(0, 4).map((listing) => (
                      <ListingCard key={listing.id} listing={listing} showMatch />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {user.role === 'volunteer' && (
            <>
              <section className="card overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="text-xl font-semibold text-forest-950">Your active collection run</h2>
                    <p className="mt-0.5 text-xs text-stone-500">RouteRescue groups nearby pickups into a single deadline-aware run.</p>
                  </div>
                  <Link to="/routes" className="btn-secondary btn-sm">Open RouteRescue <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
                {routes === null ? (
                  <SkeletonRows rows={2} className="p-5" />
                ) : !activeRoute ? (
                  <EmptyState
                    icon={Truck}
                    title="No active run assigned"
                    description="When a donor approves a request, RouteRescue may assign you a pickup. You'll get a notification with the details."
                    action={<Link to="/routes" className="btn-secondary">View past runs</Link>}
                  />
                ) : (
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge status="active">Active run</Badge>
                      {activeRoute.urgent && <span className="badge border-clay-100 bg-clay-50 text-clay-600"><Clock3 className="h-3 w-3" /> Urgent deadline</span>}
                      <span className="text-xs font-semibold text-stone-500">{activeRoute.stops.length} stops · {activeRoute.distance_km} km · ≈ {Math.round(activeRoute.duration_min)} min</span>
                    </div>
                    <div className="relative mt-5 space-y-0">
                      {activeRoute.stops.map((stop, index) => (
                        <div key={`${stop.kind}-${stop.listing_id}-${index}`} className="relative flex gap-4 pb-5 last:pb-0">
                          {index < activeRoute.stops.length - 1 && <span className="absolute left-[13px] top-7 h-[calc(100%-20px)] w-px bg-forest-900/15" aria-hidden="true" />}
                          <span className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white ${stop.kind === 'pickup' ? 'bg-forest-900' : 'bg-clay-600'}`}>{stop.order}</span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <p className="text-sm font-bold text-forest-950">{stop.kind === 'pickup' ? 'Pick up' : 'Deliver to'} · {stop.organization}</p>
                            <p className="mt-0.5 text-xs text-stone-500">{stop.address}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                              {stop.quantity_kg != null && <span className="font-semibold text-forest-800">{kg(stop.quantity_kg)}</span>}
                              {stop.deadline && <span className="font-semibold text-clay-600">Deadline {formatDateTime(stop.deadline, false)}</span>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <Link to="/routes" className="btn-primary mt-5">Review stops & confirm handovers <ArrowRight className="h-4 w-4" /></Link>
                  </div>
                )}
              </section>

              <section className="card p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="eyebrow">How your contribution is counted</p>
                    <h2 className="mt-1 text-xl font-semibold text-forest-950">Only confirmed receipts count as rescued food</h2>
                  </div>
                  <BarChart3 className="hidden h-5 w-5 text-forest-600 sm:block" />
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-forest-50 p-4">
                    <p className="font-display text-2xl font-semibold text-forest-950">{analytics?.metrics.successful_deliveries ?? '—'}</p>
                    <p className="mt-1 text-xs text-stone-600">confirmed deliveries</p>
                  </div>
                  <div className="rounded-xl bg-forest-50 p-4">
                    <p className="font-display text-2xl font-semibold text-forest-950">{analytics?.metrics.collected_kg != null ? kg(analytics.metrics.collected_kg) : '—'}</p>
                    <p className="mt-1 text-xs text-stone-600">collected by you</p>
                  </div>
                  <div className="rounded-xl bg-forest-50 p-4">
                    <p className="font-display text-2xl font-semibold text-forest-950">{analytics?.collection_performance.avg_pickup_to_delivery_min != null ? `${Math.round(analytics.collection_performance.avg_pickup_to_delivery_min)} min` : '—'}</p>
                    <p className="mt-1 text-xs text-stone-600">average pickup-to-delivery</p>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Right sidebar */}
        <div className="space-y-6 xl:col-span-4">
          {user.role === 'donor' && (
            <section className="overflow-hidden rounded-2xl bg-forest-950 p-5 text-cream shadow-card sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-forest-300">WasteWise forecast</p>
                  <h2 className="mt-1 font-display text-xl font-semibold">Tomorrow’s likely surplus</h2>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-forest-100"><BrainCircuit className="h-5 w-5" /></span>
              </div>
              {forecastError && <p className="mt-4 rounded-xl bg-white/[0.06] p-3 text-xs leading-relaxed text-forest-100/80">{forecastError}</p>}
              {!forecast && !forecastError && <div className="skeleton mt-5 h-28 bg-white/10" />}
              {forecast && (
                <>
                  <div className="mt-5 flex items-end gap-2">
                    <span className="font-display text-4xl font-semibold leading-none">{kg(forecast.total_predicted_kg)}</span>
                    <span className="pb-1 text-xs text-forest-200/65">predicted across {forecast.categories.length} {forecast.categories.length === 1 ? 'category' : 'categories'}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-forest-100">Confidence: {forecast.confidence_label} ({Math.round(forecast.confidence * 100)}%)</span>
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-forest-100">{forecast.data_points} history points</span>
                  </div>
                  <div className="mt-5 space-y-3.5">
                    {forecast.categories.slice(0, 4).map((cat) => (
                      <div key={cat.category}>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="font-semibold text-forest-50">{CATEGORY_LABELS[cat.category]}</span>
                          <span className="font-bold">{kg(cat.predicted_kg)}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full bg-forest-300" style={{ width: `${Math.max(5, Math.min(100, (cat.predicted_kg / Math.max(forecast.total_predicted_kg, 1)) * 100))}%` }} />
                        </div>
                        <p className="mt-1 text-[10px] text-forest-200/55">{cat.recommendation.message}</p>
                      </div>
                    ))}
                  </div>
                  {forecast.urgency === 'high' && (
                    <div className="mt-5 flex items-start gap-2 rounded-xl border border-clay-500/30 bg-clay-500/15 p-3 text-xs leading-relaxed text-clay-100">
                      <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" />
                      Time-sensitive categories are expected. Consider listing earlier in the day.
                    </div>
                  )}
                  <p className="mt-4 text-[10px] leading-relaxed text-forest-200/45">{forecast.disclaimer}</p>
                  <Link to="/foodcycle" className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-cream hover:text-forest-200">
                    Open FoodCycle waste screening <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              )}
            </section>
          )}

          {user.role === 'recipient' && (
            <section className="card p-5 sm:p-6">
              <p className="eyebrow">Your request pipeline</p>
              <h2 className="mt-1 text-xl font-semibold text-forest-950">Requests at a glance</h2>
              {requests === null ? (
                <div className="mt-4 space-y-3"><div className="skeleton h-12" /><div className="skeleton h-12" /></div>
              ) : requests.length === 0 ? (
                <p className="mt-3 text-sm leading-relaxed text-stone-500">You haven’t requested any food yet. Browse recommended listings to make your first request.</p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {(['pending', 'approved', 'completed', 'rejected', 'cancelled', 'expired'] as const).map((status) => {
                    const count = requests.filter((r) => r.status === status).length
                    if (count === 0) return null
                    return (
                      <div key={status} className="flex items-center justify-between gap-3 rounded-xl border border-forest-900/[0.07] px-3.5 py-2.5">
                        <Badge status={status} />
                        <span className="text-sm font-bold text-forest-950">{count}</span>
                      </div>
                    )
                  })}
                </div>
              )}
              <Link to="/requests" className="btn-secondary mt-5 w-full">View all requests <ArrowRight className="h-4 w-4" /></Link>
            </section>
          )}

          <section className="card p-5 sm:p-6">
            <p className="eyebrow">Quick links</p>
            <div className="mt-3 space-y-1.5">
              {user.role === 'recipient' && (
                <Link to="/discover" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-forest-900 transition hover:bg-forest-50"><span className="flex items-center gap-2.5"><Compass className="h-4 w-4" /> Discover surplus</span><ArrowRight className="h-3.5 w-3.5 text-stone-400" /></Link>
              )}
              {user.role === 'donor' && (
                <Link to="/listings/new" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-forest-900 transition hover:bg-forest-50"><span className="flex items-center gap-2.5"><PackagePlus className="h-4 w-4" /> List surplus food</span><ArrowRight className="h-3.5 w-3.5 text-stone-400" /></Link>
              )}
              <Link to="/map" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-forest-900 transition hover:bg-forest-50"><span className="flex items-center gap-2.5"><MapIcon className="h-4 w-4" /> ShareShelf community map</span><ArrowRight className="h-3.5 w-3.5 text-stone-400" /></Link>
              {user.role !== 'recipient' && (
                <Link to="/routes" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-forest-900 transition hover:bg-forest-50"><span className="flex items-center gap-2.5"><RouteIcon className="h-4 w-4" /> RouteRescue collection runs</span><ArrowRight className="h-3.5 w-3.5 text-stone-400" /></Link>
              )}
              <Link to="/analytics" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-forest-900 transition hover:bg-forest-50"><span className="flex items-center gap-2.5"><BarChart3 className="h-4 w-4" /> {user.role === 'volunteer' ? 'My impact' : 'Analytics'}</span><ArrowRight className="h-3.5 w-3.5 text-stone-400" /></Link>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-2 text-forest-800">
              <CheckCircle2 className="h-4 w-4" />
              <p className="text-sm font-bold">How a rescue is confirmed</p>
            </div>
            <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-stone-600">
              <li className="flex gap-2.5"><span className="font-bold text-forest-700">1.</span> Donor lists surplus with a safe collection deadline.</li>
              <li className="flex gap-2.5"><span className="font-bold text-forest-700">2.</span> Recipient requests; donor approves one request.</li>
              <li className="flex gap-2.5"><span className="font-bold text-forest-700">3.</span> RouteRescue assigns a volunteer and plans a route.</li>
              <li className="flex gap-2.5"><span className="font-bold text-forest-700">4.</span> Volunteer confirms pickup, then delivery.</li>
              <li className="flex gap-2.5"><span className="font-bold text-forest-700">5.</span> Recipient confirms receipt — only now is it counted as distributed.</li>
            </ol>
            <p className="mt-4 flex items-center gap-1.5 text-[11px] font-semibold text-stone-500"><Sparkles className="h-3.5 w-3.5 text-clay-500" /> Today is {formatDate(new Date().toISOString())} NPT</p>
          </section>
        </div>
      </div>
    </div>
  )
}
