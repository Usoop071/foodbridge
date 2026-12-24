import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock3,
  Edit3,
  Flag,
  HandHeart,
  Info,
  Leaf,
  Loader2,
  MapPin,
  PackageCheck,
  Phone,
  Recycle,
  Send,
  ShieldAlert,
  Snowflake,
  Star,
  Trash2,
  Truck,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { CATEGORY_LABELS, CATEGORY_STYLES, STORAGE_LABELS } from '../lib/constants'
import { errorMessage, formatDateTime, kg, relativeTime, titleCase } from '../lib/format'
import type { ApproveResult, Assignment, DonationRequest, Listing, MapListing, Match, RoutePlan } from '../types'
import { MapView } from '../components/MapView'
import { CategoryIcon } from '../components/CategoryIcon'
import { DeadlinePill } from '../components/DeadlinePill'
import { useToast } from '../components/Toast'
import { Badge, EmptyState, ErrorState, Field, InlineAlert, LoadingBlock, Modal, ProgressBar, SkeletonRows } from '../components/ui'

interface VolunteerCandidate {
  volunteer_id: number
  name: string
  score: number
  distance_to_pickup_km: number
  active_stops: number
  max_capacity_kg: number
  vehicle_type: string
  eligible: boolean
}

const ACTIVE_STATUSES = ['available', 'reserved', 'assigned']
const CLOSED_REASON: Record<string, { title: string; text: string; tone: 'warning' | 'danger' | 'info' }> = {
  expired: {
    title: 'This listing expired before collection was completed',
    tone: 'warning',
    text: 'The safe collection deadline passed. It is not available for donation and is not counted as rescued food.',
  },
  withdrawn: {
    title: 'This listing was withdrawn',
    tone: 'info',
    text: 'The donor or an administrator withdrew it before collection. Any open requests and active assignments were closed.',
  },
  redirected: {
    title: 'This listing was redirected to waste processing',
    tone: 'warning',
    text: 'FoodCycle screening or the donor determined it should not proceed through human donation. The pathway and quantity are recorded separately from rescued food.',
  },
}

export default function ListingDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()

  const [listing, setListing] = useState<Listing | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [matchesError, setMatchesError] = useState('')
  const [requests, setRequests] = useState<DonationRequest[] | null>(null)
  const [volunteers, setVolunteers] = useState<VolunteerCandidate[]>([])
  const [volunteerNote, setVolunteerNote] = useState('')
  const [assignments, setAssignments] = useState<Assignment[]>([])

  const [approveTarget, setApproveTarget] = useState<DonationRequest | null>(null)
  const [assignMode, setAssignMode] = useState<'auto' | 'manual'>('auto')
  const [volunteerId, setVolunteerId] = useState('')
  const [decisionNote, setDecisionNote] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  const [rejectTarget, setRejectTarget] = useState<DonationRequest | null>(null)
  const [rejectNote, setRejectNote] = useState('')
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('Food safety concern')
  const [reportDetails, setReportDetails] = useState('')
  const [dispatchVolunteerId, setDispatchVolunteerId] = useState('')

  const [requestQty, setRequestQty] = useState('')
  const [requestMessage, setRequestMessage] = useState('')
  const [requestBusy, setRequestBusy] = useState(false)
  const [requestError, setRequestError] = useState('')

  const isDonor = user?.role === 'donor'
  const isRecipient = user?.role === 'recipient'
  const isOwner = isDonor && listing?.organization_id === user?.organization_id
  const isAdmin = user?.role === 'admin'
  const canManage = isOwner || isAdmin

  const load = useCallback(async (quiet = false) => {
    if (!id) return
    if (!quiet) setLoading(true)
    setError('')
    try {
      const data = await api<Listing>(`/listings/${id}`)
      setListing(data)
      setRequestQty((current) => current || String(data.quantity_kg))
      const active = ACTIVE_STATUSES.includes(data.status)

      if (user && (user.role === 'donor' || user.role === 'admin')) {
        if (active) {
          try {
            setMatches(await api<Match[]>(`/listings/${id}/matches`))
            setMatchesError('')
          } catch (err) {
            setMatchesError(errorMessage(err))
          }
        } else {
          setMatches(null)
        }
        const [reqData, volData] = await Promise.all([
          api<DonationRequest[]>('/requests').catch(() => [] as DonationRequest[]),
          ['available', 'reserved'].includes(data.status)
            ? api<{ recommended: VolunteerCandidate[]; note: string }>(`/listings/${id}/volunteers`).catch(() => ({ recommended: [], note: '' }))
            : Promise.resolve({ recommended: [], note: '' }),
        ])
        setRequests(reqData.filter((r) => r.listing_id === data.id))
        setVolunteers(volData.recommended)
        setVolunteerNote(volData.note)
        setAssignments(data.status === 'assigned' || ['collected', 'delivered', 'completed'].includes(data.status) ? await api<RoutePlan[]>('/routes').then((plans) => plans.flatMap((p) => p.assignments).filter((a) => a.listing_id === data.id)).catch(() => []) : [])
      } else if (user?.role === 'recipient') {
        const reqs = await api<DonationRequest[]>('/requests').catch(() => [] as DonationRequest[])
        setRequests(reqs.filter((r) => r.listing_id === data.id))
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [id, user])

  useEffect(() => {
    load()
  }, [load])

  const closeActionModals = () => {
    setApproveTarget(null)
    setRejectTarget(null)
    setWithdrawOpen(false)
    setDispatchVolunteerId('')
    setActionError('')
  }

  const org = listing?.organization

  const mapListing = useMemo<MapListing[]>(() => {
    if (!listing) return []
    return [{
      id: listing.id,
      title: listing.title,
      description: listing.description,
      category: listing.category,
      quantity_kg: listing.quantity_kg,
      storage_type: listing.storage_type,
      requires_refrigeration: listing.requires_refrigeration,
      safe_deadline: listing.safe_deadline,
      pickup_area: listing.pickup_area,
      latitude: listing.latitude,
      longitude: listing.longitude,
      is_demo: listing.is_demo,
      organization: { id: listing.organization.id, name: listing.organization.name, area: listing.organization.area, is_demo: listing.organization.is_demo },
    }]
  }, [listing])

  const myRequest = useMemo(() => (isRecipient && requests ? requests[0] : undefined), [isRecipient, requests])
  const pendingRequests = useMemo(() => (requests ?? []).filter((r) => r.status === 'pending'), [requests])
  const approvedRequest = useMemo(() => (requests ?? []).find((r) => ['approved', 'completed'].includes(r.status)), [requests])
  const activeAssignment = useMemo(
    () => assignments.find((a) => ['assigned', 'accepted', 'picked_up', 'delivered'].includes(a.status)),
    [assignments],
  )
  const needsDispatch = isOwner && listing?.status === 'reserved' && pendingRequests.length === 0 && !activeAssignment

  async function approveRequest() {
    if (!approveTarget) return
    if (assignMode === 'manual' && !volunteerId) {
      setActionError('Choose a volunteer, or switch to automatic selection.')
      return
    }
    setActionBusy(true)
    setActionError('')
    try {
      const result = await api<ApproveResult>(`/requests/${approveTarget.id}/approve`, {
        method: 'POST',
        body: {
          auto_assign: true,
          volunteer_id: assignMode === 'manual' ? Number(volunteerId) : null,
          decision_note: decisionNote.trim() || null,
        },
      })
      toast.success(result.message)
      if (!result.assignment) {
        toast.info('No volunteer was assigned automatically. Use RouteRescue on this listing to dispatch a volunteer.')
      }
      closeActionModals()
      await load(true)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  async function rejectRequest() {
    if (!rejectTarget) return
    setActionBusy(true)
    setActionError('')
    try {
      await api(`/requests/${rejectTarget.id}/reject`, { method: 'POST', body: { decision_note: rejectNote.trim() || null } })
      toast.success('Request declined. The recipient has been notified.')
      closeActionModals()
      setRejectNote('')
      await load(true)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  async function withdrawListing() {
    if (!listing) return
    setActionBusy(true)
    setActionError('')
    try {
      await api(`/listings/${listing.id}/withdraw`, { method: 'POST' })
      toast.success('Listing withdrawn. Open requests and assignments have been closed.')
      closeActionModals()
      await load(true)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  async function dispatchVolunteer() {
    if (!listing || !dispatchVolunteerId) {
      setActionError('Choose a volunteer to assign.')
      return
    }
    setActionBusy(true)
    setActionError('')
    try {
      const result = await api<{ route: RoutePlan; message: string }>('/routing/plan', {
        method: 'POST',
        body: { listing_id: listing.id, volunteer_id: Number(dispatchVolunteerId) },
      })
      toast.success(result.message)
      closeActionModals()
      await load(true)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault()
    if (!listing) return
    const qty = Number(requestQty)
    if (!(qty > 0)) {
      setRequestError('Enter a quantity greater than zero.')
      return
    }
    if (qty > listing.quantity_kg + 1e-6) {
      setRequestError(`You can request at most ${kg(listing.quantity_kg)}.`)
      return
    }
    setRequestBusy(true)
    setRequestError('')
    try {
      await api(`/listings/${listing.id}/requests`, {
        method: 'POST',
        body: { quantity_kg: qty, message: requestMessage.trim() || null },
      })
      toast.success('Request submitted. The donor has been notified and will approve or decline it.')
      setRequestMessage('')
      await load(true)
    } catch (err) {
      setRequestError(errorMessage(err))
    } finally {
      setRequestBusy(false)
    }
  }

  async function submitReport(event: FormEvent) {
    event.preventDefault()
    if (!listing) return
    setActionBusy(true)
    setActionError('')
    try {
      const result = await api<{ message: string }>(`/listings/${listing.id}/report`, {
        method: 'POST',
        body: { reason: reportReason, details: reportDetails.trim() || null },
      })
      toast.success(result.message)
      setReportOpen(false)
      setReportDetails('')
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  if (loading) {
    return (
      <div>
        <Link to="/listings" className="btn-ghost btn-sm mb-4"><ArrowLeft className="h-4 w-4" /> Back</Link>
        <div className="card"><LoadingBlock label="Loading listing…" /></div>
      </div>
    )
  }
  if (error || !listing) {
    return (
      <div className="card">
        <ErrorState message={error || 'Listing not found'} onRetry={() => load()} />
        <div className="pb-6 text-center"><Link to="/dashboard" className="btn-secondary btn-sm">Back to dashboard</Link></div>
      </div>
    )
  }

  const active = ACTIVE_STATUSES.includes(listing.status)
  const closedInfo = CLOSED_REASON[listing.status]
  const pipeline = [
    { title: 'Listed', text: 'Surplus published with safe deadline', done: true, current: listing.status === 'available' },
    { title: 'Request approved', text: 'Recipient matched and reserved', done: ['reserved', 'assigned', 'collected', 'delivered', 'completed'].includes(listing.status), current: listing.status === 'reserved' },
    { title: 'Collection & delivery', text: 'Volunteer confirms pickup and handover', done: listing.status === 'completed', current: ['assigned', 'collected', 'delivered'].includes(listing.status) },
    { title: 'Receipt confirmed', text: 'Recipient accepts — counted as rescued', done: listing.status === 'completed', current: false },
  ]

  const backTo = user?.role === 'donor' ? '/listings' : user?.role === 'recipient' ? '/discover' : user?.role === 'admin' ? '/admin?tab=listings' : '/dashboard'

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link to={backTo} className="btn-ghost btn-sm -ml-2"><ArrowLeft className="h-4 w-4" /> Back</Link>
        <div className="flex flex-wrap items-center gap-2">
          {isOwner && listing.status === 'available' && <Link to={`/listings/${listing.id}/edit`} className="btn-secondary btn-sm"><Edit3 className="h-3.5 w-3.5" /> Edit listing</Link>}
          {isOwner && active && <Link to={`/foodcycle?listing=${listing.id}`} className="btn-secondary btn-sm"><Recycle className="h-3.5 w-3.5" /> Screen with FoodCycle</Link>}
          {isOwner && active && <button onClick={() => { setActionError(''); setWithdrawOpen(true) }} className="btn-danger btn-sm"><Trash2 className="h-3.5 w-3.5" /> Withdraw</button>}
          {!isAdmin && listing.organization_id !== user?.organization_id && listing.status !== 'withdrawn' && (
            <button onClick={() => { setActionError(''); setReportOpen(true) }} className="btn-ghost btn-sm text-stone-600"><Flag className="h-3.5 w-3.5" /> Report listing</button>
          )}
        </div>
      </div>

      {/* Title block */}
      <div className="card overflow-hidden">
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx('badge', CATEGORY_STYLES[listing.category])}><CategoryIcon category={listing.category} className="h-3.5 w-3.5" /> {CATEGORY_LABELS[listing.category]}</span>
            <Badge status={listing.status} />
            {listing.status === 'available' && (listing.urgency === 'critical' || listing.urgency === 'urgent') && <span className="badge border-clay-100 bg-clay-50 text-clay-600"><Clock3 className="h-3 w-3" /> Time-sensitive</span>}
            {listing.is_demo && <span className="badge border-stone-200 bg-stone-100 text-stone-500">Demo record</span>}
            {listing.open_reports ? <span className="badge border-red-100 bg-red-50 text-red-700">{listing.open_reports} open {listing.open_reports === 1 ? 'report' : 'reports'}</span> : null}
          </div>
          <h1 className="mt-3 text-balance font-display text-3xl font-semibold leading-tight text-forest-950 sm:text-[2.5rem]">{listing.title}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-stone-600">
            <span className="font-bold text-forest-900">{org?.name}</span>
            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {listing.pickup_area}, {org?.city}</span>
            <span className="text-xs text-stone-400">Listed {relativeTime(listing.created_at)}</span>
            {org?.verification_status === 'verified' && <span className="inline-flex items-center gap-1 text-xs font-semibold text-forest-700"><CheckCircle2 className="h-3.5 w-3.5" /> Verified organization</span>}
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-forest-50 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500">Quantity</p>
              <p className="mt-1 font-display text-2xl font-semibold text-forest-950">{kg(listing.quantity_kg)}</p>
              {listing.servings ? <p className="text-xs text-stone-500">≈ {listing.servings.toLocaleString('en-IN')} servings</p> : null}
            </div>
            <div className="rounded-xl bg-forest-50 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500">Safe collection deadline</p>
              <p className="mt-1 text-[0.95rem] font-bold text-forest-950">{formatDateTime(listing.safe_deadline)}</p>
              <DeadlinePill deadline={listing.safe_deadline} status={listing.status} className="mt-0.5" />
            </div>
            <div className="rounded-xl bg-forest-50 px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500">Storage</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-[0.95rem] font-bold text-forest-950">
                {listing.requires_refrigeration && <Snowflake className="h-4 w-4 text-sky-700" />} {STORAGE_LABELS[listing.storage_type]}
              </p>
              <p className="text-xs text-stone-500">{listing.requires_refrigeration ? 'Cold storage required' : 'No cold storage required'}</p>
            </div>
          </div>
        </div>

        {/* Pipeline */}
        <div className="border-t border-forest-900/[0.07] bg-forest-50/40 px-5 py-5 sm:px-7">
          <div className="grid gap-4 sm:grid-cols-4">
            {pipeline.map((step, index) => (
              <div key={step.title} className="flex gap-3">
                <span className={clsx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold',
                  step.done ? 'bg-forest-800 text-cream' : step.current ? 'bg-clay-600 text-white' : 'border border-forest-900/15 bg-paper text-stone-400',
                )}>
                  {step.done && !step.current ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <div className="min-w-0">
                  <p className={clsx('text-[0.8125rem] font-bold leading-tight', step.done || step.current ? 'text-forest-950' : 'text-stone-400')}>{step.title}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-stone-500">{step.text}</p>
                </div>
              </div>
            ))}
          </div>
          {listing.status === 'delivered' && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-clay-500/20 bg-clay-50 px-3.5 py-2.5 text-xs leading-relaxed text-clay-600">
              <PackageCheck className="mt-0.5 h-4 w-4 shrink-0" /> The volunteer marked this as delivered. It is not counted as rescued until {approvedRequest?.recipient_organization.name ?? 'the recipient'} confirms receipt.
            </p>
          )}
          {listing.status === 'completed' && listing.completed_at && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-forest-600/20 bg-forest-50 px-3.5 py-2.5 text-xs leading-relaxed text-forest-800">
              <HandHeart className="mt-0.5 h-4 w-4 shrink-0" /> Receipt confirmed {formatDateTime(listing.completed_at)}. {kg(listing.quantity_kg)} is recorded as successfully distributed food.
            </p>
          )}
        </div>
      </div>

      {closedInfo && (
        <InlineAlert tone={closedInfo.tone} className="mt-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div><p className="font-bold">{closedInfo.title}</p><p className="mt-0.5 text-xs leading-relaxed opacity-90">{closedInfo.text}</p></div>
          </div>
        </InlineAlert>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-12">
        {/* Main column */}
        <div className="space-y-6 xl:col-span-8">
          <section className="card p-5 sm:p-6">
            <h2 className="text-xl font-semibold text-forest-950">About this food</h2>
            <p className="mt-3 whitespace-pre-line text-[0.9375rem] leading-relaxed text-stone-600">{listing.description || 'No description was provided by the donor.'}</p>

            <dl className="mt-6 grid gap-x-6 gap-y-4 border-t border-forest-900/[0.07] pt-5 sm:grid-cols-2">
              <div><dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-stone-500">Prepared at</dt><dd className="mt-1 text-sm font-semibold text-forest-950">{formatDateTime(listing.prepared_at)}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-stone-500">Package condition</dt><dd className="mt-1 text-sm font-semibold capitalize text-forest-950">{titleCase(listing.package_condition)}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-stone-500">Allergens</dt><dd className="mt-1 text-sm leading-relaxed text-forest-950">{listing.allergens || 'None declared — confirm with the donor if you have allergies.'}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-stone-500">Handling notes</dt><dd className="mt-1 text-sm leading-relaxed text-forest-950">{listing.handling_notes || 'No special handling notes.'}</dd></div>
            </dl>
            <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-600">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Always inspect food visually and by smell at handover. FoodBridge and FoodCycle provide decision support, not food-safety certification.
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-xl font-semibold text-forest-950">Pickup location & contact</h2>
                <p className="mt-0.5 text-xs text-stone-500">{listing.pickup_address}</p>
              </div>
            </div>
            <MapView listings={mapListing} height="300px" className="rounded-none border-0 border-b border-forest-900/[0.07]" />
            <div className="grid gap-4 px-5 py-5 sm:grid-cols-2 sm:px-6">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-stone-500">Pickup instructions</p>
                <p className="mt-1.5 text-sm leading-relaxed text-stone-700">{listing.pickup_instructions || 'Ask for the surplus food contact when you arrive.'}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-stone-500">Donor organization</p>
                <p className="mt-1.5 text-sm font-bold text-forest-950">{org?.name}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{org?.address}</p>
                <p className="mt-2 text-[11px] leading-relaxed text-stone-500">Contact details are shared with the approved recipient and assigned volunteer through notifications and the request record.</p>
              </div>
            </div>
          </section>

          {/* Donor: matching & requests */}
          {canManage && (
            <>
              {active && (
                <section className="card overflow-hidden">
                  <div className="flex flex-col justify-between gap-2 border-b border-forest-900/[0.07] px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                    <div>
                      <p className="eyebrow">FoodBridge matching</p>
                      <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Ranked recipient NGOs</h2>
                      <p className="mt-0.5 text-xs text-stone-500">Weighted 100-point score: category 30, distance 25, capacity 20, deadline 15, storage 10.</p>
                    </div>
                    <span className="badge shrink-0 border-forest-200 bg-forest-50 text-forest-700">Refreshed live</span>
                  </div>
                  {matchesError && <ErrorState message={matchesError} onRetry={() => load(true)} />}
                  {!matchesError && matches === null && <SkeletonRows rows={3} className="p-5" />}
                  {!matchesError && matches && matches.length === 0 && <EmptyState icon={Users} title="No verified recipient NGOs yet" description="Once recipient organizations are verified, they will be scored and ranked here." />}
                  {!matchesError && matches && matches.length > 0 && (
                    <div className="divide-y divide-forest-900/[0.06]">
                      {matches.map((match) => (
                        <div key={match.recipient_organization_id} className={clsx('p-5 sm:px-6', !match.eligible && 'bg-stone-50/60')}>
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex items-start gap-3">
                              <span className={clsx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold', match.rank === 1 && match.eligible ? 'bg-forest-900 text-cream' : 'bg-forest-50 text-forest-800')}>#{match.rank}</span>
                              <div>
                                <p className="font-bold text-forest-950">{match.recipient_name}</p>
                                <p className="mt-0.5 text-xs text-stone-500">{match.recipient_area} · {match.distance_km.toFixed(1)} km away · accepts {match.accepted_categories.map((c) => CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS] ?? c).join(', ') || '—'}</p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {match.eligible ? <span className="badge border-forest-200 bg-forest-50 text-forest-700"><CheckCircle2 className="h-3 w-3" /> Eligible for full listing</span> : <span className="badge border-amber-100 bg-amber-50 text-amber-600">Not eligible for full listing</span>}
                                  {listing.requires_refrigeration && (match.has_refrigeration ? <span className="badge border-sky-100 bg-sky-50 text-sky-700"><Snowflake className="h-3 w-3" /> Cold storage</span> : <span className="badge border-red-100 bg-red-50 text-red-700">No cold storage</span>)}
                                </div>
                              </div>
                            </div>
                            <div className="w-full shrink-0 sm:w-44">
                              <div className="flex items-end justify-between"><span className="text-[11px] font-semibold text-stone-500">Match score</span><span className="font-display text-2xl font-semibold leading-none text-forest-950">{Math.round(match.score)}<span className="text-xs font-normal text-stone-400">/100</span></span></div>
                              <ProgressBar value={match.score} tone={match.eligible ? 'forest' : 'clay'} />
                            </div>
                          </div>
                          <p className="mt-3 text-sm leading-relaxed text-stone-600">{match.explanation}</p>
                          {match.breakdown && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {(['category', 'distance', 'capacity', 'deadline', 'storage'] as const).map((factor) => (
                                <span key={factor} className="rounded-lg border border-forest-900/[0.08] bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-600">
                                  {titleCase(factor)} <strong className="text-forest-900">{match.breakdown[factor] ?? 0}</strong><span className="font-normal text-stone-400">/{match.breakdown.max?.[factor] ?? '—'}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              <section className="card overflow-hidden">
                <div className="border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                  <p className="eyebrow">Requests</p>
                  <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Requests for this listing</h2>
                  <p className="mt-0.5 text-xs text-stone-500">Approving a request reserves the listing and automatically declines competing pending requests.</p>
                </div>
                {requests === null ? <SkeletonRows rows={2} className="p-5" /> : requests.length === 0 ? (
                  <EmptyState icon={Send} title="No requests yet" description="Verified recipient NGOs can see this listing on ShareShelf and in their matched feed. Requests will appear here." />
                ) : (
                  <div className="divide-y divide-forest-900/[0.06]">
                    {requests.map((req) => (
                      <div key={req.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-forest-950">{req.recipient_organization.name}</p>
                            <Badge status={req.status} />
                          </div>
                          <p className="mt-1 text-sm text-stone-600">Requested <strong className="text-forest-900">{kg(req.quantity_kg)}</strong> · {req.recipient_organization.area} · {relativeTime(req.created_at)}</p>
                          {req.message && <p className="mt-1.5 rounded-lg bg-forest-50 px-3 py-2 text-xs leading-relaxed text-stone-600">“{req.message}”</p>}
                          {req.decision_note && <p className="mt-1.5 text-xs text-stone-500"><strong>Decision note:</strong> {req.decision_note}</p>}
                          {req.requester_name && <p className="mt-1 text-[11px] text-stone-400">Submitted by {req.requester_name}</p>}
                        </div>
                        {req.status === 'pending' && listing.status === 'available' && (
                          <div className="flex shrink-0 gap-2">
                            <button onClick={() => { setActionError(''); setApproveTarget(req); setAssignMode('auto'); setVolunteerId(''); setDecisionNote('') }} className="btn-primary btn-sm"><Check className="h-3.5 w-3.5" /> Approve</button>
                            <button onClick={() => { setActionError(''); setRejectTarget(req); setRejectNote('') }} className="btn-secondary btn-sm"><X className="h-3.5 w-3.5" /> Decline</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {needsDispatch && listing.status === 'reserved' && (
                <section className="card overflow-hidden border-clay-500/30">
                  <div className="border-b border-forest-900/[0.07] bg-clay-50/60 px-5 py-4 sm:px-6">
                    <p className="eyebrow text-clay-600">RouteRescue dispatch needed</p>
                    <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Assign a volunteer & plan the route</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
                      {approvedRequest ? `${kg(approvedRequest.quantity_kg)} is reserved for ${approvedRequest.recipient_organization.name}, ` : 'The request is approved, '}
                      but no volunteer is collecting it yet. Choose an available volunteer to create the collection assignment and route.
                    </p>
                  </div>
                  <div className="p-5 sm:p-6">
                    {volunteers.length === 0 ? (
                      <InlineAlert tone="warning">No available volunteer currently has the carrying capacity for this pickup. Ask a volunteer to mark themselves available in Settings, then return here.</InlineAlert>
                    ) : (
                      <>
                        <div className="space-y-2">
                          {volunteers.map((candidate) => (
                            <label key={candidate.volunteer_id} className={clsx('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition sm:items-center', !candidate.eligible && 'cursor-not-allowed opacity-55', dispatchVolunteerId === String(candidate.volunteer_id) ? 'border-forest-800 bg-forest-50' : 'border-forest-900/10 hover:border-forest-900/25')}>
                              <input type="radio" name="dispatch-volunteer" className="mt-0.5 h-4 w-4 accent-forest-800" disabled={!candidate.eligible} checked={dispatchVolunteerId === String(candidate.volunteer_id)} onChange={() => setDispatchVolunteerId(String(candidate.volunteer_id))} />
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-forest-950">{candidate.name} {candidate.eligible ? <span className="badge border-forest-200 bg-forest-50 text-forest-700">Recommended #{volunteers.indexOf(candidate) + 1}</span> : <span className="badge border-stone-200 bg-stone-100 text-stone-500">Unavailable for this load</span>}</span>
                                <span className="mt-1 block text-xs text-stone-500">{titleCase(candidate.vehicle_type)} · capacity {kg(candidate.max_capacity_kg, 0)} · {candidate.distance_to_pickup_km} km from pickup · {candidate.active_stops} active {candidate.active_stops === 1 ? 'stop' : 'stops'}</span>
                              </span>
                            </label>
                          ))}
                        </div>
                        {volunteerNote && <p className="mt-3 text-[11px] leading-relaxed text-stone-500">{volunteerNote}</p>}
                        <button onClick={dispatchVolunteer} disabled={actionBusy || !dispatchVolunteerId} className="btn-primary mt-4">
                          {actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />} Assign volunteer & create route
                        </button>
                      </>
                    )}
                    {actionError && <p className="mt-3 text-sm font-medium text-red-600" role="alert">{actionError}</p>}
                  </div>
                </section>
              )}

              {activeAssignment && (
                <section className="card p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="eyebrow">Collection assignment</p>
                      <h2 className="mt-0.5 text-xl font-semibold text-forest-950">{activeAssignment.volunteer_name || 'Volunteer'} is handling this rescue</h2>
                      <p className="mt-1 text-xs text-stone-500">Assigned {formatDateTime(activeAssignment.assigned_at)}</p>
                    </div>
                    <Badge status={activeAssignment.status} />
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-4">
                    {[
                      { label: 'Assigned', value: activeAssignment.assigned_at, done: true },
                      { label: 'Accepted', value: activeAssignment.accepted_at, done: Boolean(activeAssignment.accepted_at) },
                      { label: 'Picked up', value: activeAssignment.picked_up_at, done: Boolean(activeAssignment.picked_up_at) },
                      { label: 'Delivered', value: activeAssignment.delivered_at, done: Boolean(activeAssignment.delivered_at) },
                    ].map((step) => (
                      <div key={step.label} className={clsx('rounded-xl border px-3.5 py-3', step.done ? 'border-forest-600/20 bg-forest-50' : 'border-forest-900/10 bg-white')}>
                        <p className={clsx('text-xs font-bold', step.done ? 'text-forest-800' : 'text-stone-400')}>{step.done ? '✓ ' : ''}{step.label}</p>
                        <p className="mt-0.5 text-[11px] text-stone-500">{step.value ? formatDateTime(step.value, false) : 'Pending'}</p>
                      </div>
                    ))}
                  </div>
                  {activeAssignment.listing.status === 'delivered' && <p className="mt-4 text-xs leading-relaxed text-stone-600">The recipient needs to confirm receipt from their Requests page before this counts as distributed.</p>}
                </section>
              )}
            </>
          )}

          {isRecipient && myRequest && (
            <section className="card p-5 sm:p-6">
              <p className="eyebrow">Your request</p>
              <h2 className="mt-0.5 text-xl font-semibold text-forest-950">You requested {kg(myRequest.quantity_kg)}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-2"><Badge status={myRequest.status} /><span className="text-xs text-stone-500">Submitted {formatDateTime(myRequest.created_at)}</span></div>
              {myRequest.message && <p className="mt-3 rounded-xl bg-forest-50 px-4 py-3 text-sm leading-relaxed text-stone-600">“{myRequest.message}”</p>}
              {myRequest.decision_note && <p className="mt-2 text-xs text-stone-500"><strong>Donor note:</strong> {myRequest.decision_note}</p>}
              <Link to="/requests" className="btn-secondary btn-sm mt-4">Track in My requests <ArrowRight className="h-3.5 w-3.5" /></Link>
            </section>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6 xl:col-span-4">
          {isRecipient && (
            <section className="card p-5 sm:p-6">
              <p className="eyebrow">Request this donation</p>
              <h2 className="mt-1 text-xl font-semibold text-forest-950">{listing.status === 'available' ? 'Can your organization collect it?' : 'Requests are closed'}</h2>
              {listing.organization_id === user?.organization_id ? (
                <InlineAlert tone="info" className="mt-4">This listing belongs to your own organization, so you cannot request it.</InlineAlert>
              ) : listing.status !== 'available' ? (
                <InlineAlert tone="info" className="mt-4">This listing is <strong>{titleCase(listing.status)}</strong> and is no longer accepting new requests.</InlineAlert>
              ) : (
                <>
                  {listing.match_score != null && (
                    <div className="mt-4 rounded-xl border border-forest-900/[0.08] bg-forest-50/60 p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-forest-900">Your organization’s match</span>
                        <span className="font-display text-2xl font-semibold leading-none text-forest-950">{Math.round(listing.match_score)}<span className="text-xs font-normal text-stone-400">/100</span></span>
                      </div>
                      <ProgressBar value={listing.match_score} tone={listing.match_score >= 70 ? 'forest' : listing.match_score >= 45 ? 'amber' : 'clay'} />
                      {listing.match_reasons && listing.match_reasons.length > 0 && (
                        <ul className="mt-3 space-y-1.5">
                          {listing.match_reasons.map((reason) => <li key={reason} className="flex items-start gap-2 text-xs leading-snug text-stone-600"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-forest-600" />{reason}</li>)}
                        </ul>
                      )}
                    </div>
                  )}
                  {myRequest && ['pending', 'approved'].includes(myRequest.status) ? (
                    <InlineAlert tone="success" className="mt-4">
                      You already have an <strong>{myRequest.status}</strong> request for {kg(myRequest.quantity_kg)}. <Link to="/requests" className="link">Track request</Link>
                    </InlineAlert>
                  ) : (
                    <form onSubmit={submitRequest} className="mt-4 space-y-4" noValidate>
                      {listing.match_reasons?.some((reason) => reason.startsWith('does not accept') || reason.startsWith('lacks the refrigeration') || reason.startsWith('cannot reach')) && (
                        <InlineAlert tone="warning">
                          Matching flagged a possible blocker: {listing.match_reasons.filter((r) => r.startsWith('does not accept') || r.startsWith('lacks the refrigeration') || r.startsWith('cannot reach') || r.startsWith('only has') || r.startsWith('has no free')).join('; ')}. You can still submit a partial request, and the server will validate it.
                        </InlineAlert>
                      )}
                      <Field label="Quantity to request (kg)" htmlFor="req-qty" required hint={`Available: ${kg(listing.quantity_kg)}. Request only what your storage can accept.`}>
                        <input id="req-qty" type="number" className="input" min="0.1" max={listing.quantity_kg} step="0.1" value={requestQty} onChange={(e) => setRequestQty(e.target.value)} required />
                      </Field>
                      <Field label="Message to donor" htmlFor="req-msg" hint="Explain how the food will be used and when you can receive it.">
                        <textarea id="req-msg" className="textarea min-h-[86px]" value={requestMessage} onChange={(e) => setRequestMessage(e.target.value)} maxLength={800} placeholder="e.g. We can collect this afternoon for our evening meal programme." />
                      </Field>
                      {requestError && <InlineAlert tone="danger">{requestError}</InlineAlert>}
                      <button type="submit" disabled={requestBusy} className="btn-primary w-full">
                        {requestBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {requestBusy ? 'Submitting request…' : 'Submit request'}
                      </button>
                      <p className="text-[11px] leading-relaxed text-stone-500">Your request is pending until the donor approves it. Storage capacity is validated by the server, including active approved donations.</p>
                    </form>
                  )}
                </>
              )}
            </section>
          )}

          {isRecipient && listing.status === 'delivered' && myRequest?.status === 'approved' && (
            <section className="rounded-2xl border border-clay-500/30 bg-clay-50 p-5">
              <PackageCheck className="h-5 w-5 text-clay-600" />
              <h2 className="mt-2 font-display text-xl font-semibold text-forest-950">Food delivered — confirm receipt</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">Inspect the food and confirm receipt in My requests. Until then it is not counted as rescued.</p>
              <Link to="/requests" className="btn-clay mt-4 w-full">Go to My requests</Link>
            </section>
          )}

          {isOwner && (
            <section className="card p-5 sm:p-6">
              <p className="eyebrow">Quick facts</p>
              <dl className="mt-3 space-y-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Listing ID</dt><dd className="font-semibold text-forest-950">#{listing.id}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Created</dt><dd className="text-right font-semibold text-forest-950">{formatDateTime(listing.created_at, false)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Pending requests</dt><dd className="font-semibold text-forest-950">{pendingRequests.length}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Data source</dt><dd className="font-semibold text-forest-950">{listing.is_demo ? 'Demo seed' : 'Real account'}</dd></div>
              </dl>
              {listing.status === 'available' && (
                <p className="mt-4 rounded-xl bg-forest-50 px-3.5 py-3 text-xs leading-relaxed text-stone-600">
                  <strong className="text-forest-900">Time-sensitivity:</strong>{' '}
                  {listing.urgency === 'critical' ? 'under 3 hours left — contact recipients or prioritise a nearby NGO.' : listing.urgency === 'urgent' ? 'under 8 hours left — approve a request soon so a volunteer can collect in time.' : 'deadline is comfortably ahead. Recipients have time to plan.'}
                </p>
              )}
            </section>
          )}

          {(isRecipient || isOwner) && (
            <section className="card p-5">
              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-stone-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" />
                <p>Areas and distances are shown in Kathmandu Valley. Times are displayed in Nepal Time (NPT, UTC+05:45).</p>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Approve modal */}
      <Modal
        open={Boolean(approveTarget)}
        onClose={closeActionModals}
        title="Approve this request"
        description={approveTarget ? `${approveTarget.recipient_organization.name} requested ${kg(approveTarget.quantity_kg)} of “${listing.title}”.` : undefined}
        footer={
          <>
            <button onClick={closeActionModals} className="btn-secondary" disabled={actionBusy}>Cancel</button>
            <button onClick={approveRequest} className="btn-primary" disabled={actionBusy}>{actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve request</button>
          </>
        }
      >
        <div className="space-y-4">
          <InlineAlert tone="info">
            Approving reserves the listing for {approveTarget?.recipient_organization.name}. Every other pending request for this listing is automatically declined and notified.
          </InlineAlert>
          <div>
            <p className="label">Volunteer assignment</p>
            <div className="space-y-2">
              <label className={clsx('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5', assignMode === 'auto' ? 'border-forest-800 bg-forest-50' : 'border-forest-900/10')}>
                <input type="radio" name="assign-mode" className="mt-0.5 h-4 w-4 accent-forest-800" checked={assignMode === 'auto'} onChange={() => setAssignMode('auto')} />
                <span><span className="block text-sm font-bold text-forest-950">Auto-assign the best available volunteer</span><span className="mt-0.5 block text-xs leading-relaxed text-stone-500">RouteRescue ranks available volunteers by distance to pickup, current load, and carrying capacity, then combines the pickup into one deadline-aware route.</span></span>
              </label>
              <label className={clsx('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5', assignMode === 'manual' ? 'border-forest-800 bg-forest-50' : 'border-forest-900/10')}>
                <input type="radio" name="assign-mode" className="mt-0.5 h-4 w-4 accent-forest-800" checked={assignMode === 'manual'} onChange={() => { setAssignMode('manual'); if (!volunteerId) { const first = volunteers.find((v) => v.eligible); if (first) setVolunteerId(String(first.volunteer_id)) } }} />
                <span><span className="block text-sm font-bold text-forest-950">Choose a volunteer myself</span><span className="mt-0.5 block text-xs text-stone-500">Only volunteers with enough carrying capacity and fewer than 4 active stops are selectable.</span></span>
              </label>
            </div>
          </div>
          {assignMode === 'manual' && (
            <Field label="Volunteer" htmlFor="approve-volunteer" required>
              <select id="approve-volunteer" className="select" value={volunteerId} onChange={(e) => setVolunteerId(e.target.value)}>
                <option value="">Select an available volunteer…</option>
                {volunteers.map((candidate) => (
                  <option key={candidate.volunteer_id} value={candidate.volunteer_id} disabled={!candidate.eligible}>
                    {candidate.name} — {titleCase(candidate.vehicle_type)}, {kg(candidate.max_capacity_kg, 0)} capacity, {candidate.distance_to_pickup_km} km away{candidate.eligible ? '' : ' (not eligible)'}
                  </option>
                ))}
              </select>
              {volunteers.length === 0 && <p className="mt-1.5 text-xs text-amber-600">No volunteer candidates are loaded right now. Use auto-assign, or dispatch from RouteRescue after approving.</p>}
            </Field>
          )}
          <Field label="Note to recipient (optional)" htmlFor="decision-note" hint="Shared in the approval notification.">
            <textarea id="decision-note" className="textarea min-h-[72px]" value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} maxLength={500} placeholder="e.g. Please collect from the side entrance before 6 PM." />
          </Field>
          {actionError && <InlineAlert tone="danger">{actionError}</InlineAlert>}
        </div>
      </Modal>

      {/* Reject modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={closeActionModals}
        title="Decline this request"
        description={rejectTarget ? `${rejectTarget.recipient_organization.name} requested ${kg(rejectTarget.quantity_kg)}.` : undefined}
        footer={
          <>
            <button onClick={closeActionModals} className="btn-secondary" disabled={actionBusy}>Cancel</button>
            <button onClick={rejectRequest} className="btn-danger" disabled={actionBusy}>{actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Decline request</button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-stone-600">The listing stays available for other recipients, and {rejectTarget?.recipient_organization.name} will be notified.</p>
          <Field label="Reason (optional)" htmlFor="reject-note" hint="A short, respectful note helps the recipient plan.">
            <textarea id="reject-note" className="textarea min-h-[80px]" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} maxLength={500} placeholder="e.g. We can only accommodate a full-listing collection today." />
          </Field>
          {actionError && <InlineAlert tone="danger">{actionError}</InlineAlert>}
        </div>
      </Modal>

      {/* Withdraw modal */}
      <Modal
        open={withdrawOpen}
        onClose={closeActionModals}
        title="Withdraw this listing?"
        size="sm"
        footer={
          <>
            <button onClick={closeActionModals} className="btn-secondary" disabled={actionBusy}>Keep listing</button>
            <button onClick={withdrawListing} className="btn-danger" disabled={actionBusy}>{actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Withdraw listing</button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-stone-600">
          “{listing.title}” will be removed from ShareShelf and recipient feeds. Any pending or approved requests will be expired, and an active collection assignment will be cancelled and the volunteer notified. This cannot be undone.
        </p>
        {(assignMode || activeAssignment) && null}
        {actionError && <InlineAlert tone="danger" className="mt-4">{actionError}</InlineAlert>}
      </Modal>

      {/* Report modal */}
      <Modal
        open={reportOpen}
        onClose={closeActionModals}
        title="Report this listing"
        description="Reports go to platform administrators for moderation. Use this for safety, accuracy, or packaging concerns."
        footer={
          <>
            <button onClick={closeActionModals} className="btn-secondary" disabled={actionBusy}>Cancel</button>
            <button onClick={submitReport} className="btn-primary" disabled={actionBusy}>{actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />} Submit report</button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Reason" htmlFor="report-reason" required>
            <select id="report-reason" className="select" value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
              <option>Food safety concern</option>
              <option>Packaging concern</option>
              <option>Listing details inaccurate</option>
              <option>Suspected misuse or spam</option>
              <option>Other concern</option>
            </select>
          </Field>
          <Field label="Details" htmlFor="report-details" hint="What did you notice? Include anything an administrator should check.">
            <textarea id="report-details" className="textarea" value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} maxLength={800} placeholder="Describe the concern…" />
          </Field>
          {actionError && <InlineAlert tone="danger">{actionError}</InlineAlert>}
        </div>
      </Modal>
    </div>
  )
}
