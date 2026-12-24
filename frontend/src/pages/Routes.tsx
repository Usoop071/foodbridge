import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  Info,
  Loader2,
  MapPin,
  Navigation,
  PackageCheck,
  RefreshCw,
  Route as RouteIcon,
  Truck,
  UserCheck,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { errorMessage, formatDateTime, formatTime, kg, titleCase } from '../lib/format'
import type { Assignment, AssignmentResult, RoutePlan, RoutePlanResult } from '../types'
import { MapView } from '../components/MapView'
import { useToast } from '../components/Toast'
import { Badge, EmptyState, ErrorState, Field, InlineAlert, Modal, PageHeader, SkeletonRows } from '../components/ui'

type HandoverKind = 'pickup' | 'deliver'

export default function Routes() {
  const { user } = useAuth()
  const toast = useToast()
  const isVolunteer = user?.role === 'volunteer'

  const [routes, setRoutes] = useState<RoutePlan[] | null>(null)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [reoptimizing, setReoptimizing] = useState(false)
  const [actionError, setActionError] = useState('')

  const [handover, setHandover] = useState<{ assignment: Assignment; kind: HandoverKind } | null>(null)
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [submittingHandover, setSubmittingHandover] = useState(false)

  const load = useCallback(async (keepSelection = true) => {
    setError('')
    try {
      const data = await api<RoutePlan[]>('/routes')
      setRoutes(data)
      setSelectedId((current) => {
        if (keepSelection && current && data.some((r) => r.id === current)) return current
        return data.find((r) => r.status === 'active')?.id ?? data[0]?.id ?? null
      })
    } catch (err) {
      setError(errorMessage(err))
      setRoutes(null)
    }
  }, [])

  useEffect(() => {
    load(false)
  }, [load])

  const selected = useMemo(() => (routes ?? []).find((r) => r.id === selectedId) ?? null, [routes, selectedId])
  const activeRoute = useMemo(() => (routes ?? []).find((r) => r.status === 'active'), [routes])

  async function acceptAssignment(assignment: Assignment) {
    setBusyId(assignment.id)
    setActionError('')
    try {
      const result = await api<AssignmentResult>(`/assignments/${assignment.id}/accept`, { method: 'POST' })
      toast.success(result.message)
      await load()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  function openHandover(assignment: Assignment, kind: HandoverKind) {
    setActionError('')
    setNote('')
    setConfirmed(false)
    setHandover({ assignment, kind })
  }

  async function submitHandover() {
    if (!handover) return
    if (!confirmed) {
      setActionError(handover.kind === 'pickup' ? 'Confirm that you inspected the food and packaging at pickup.' : 'Confirm that you handed the food over in a condition fit for inspection.')
      return
    }
    setSubmittingHandover(true)
    setActionError('')
    try {
      const result = await api<AssignmentResult>(`/assignments/${handover.assignment.id}/${handover.kind}`, {
        method: 'POST',
        body: { note: note.trim() || null, condition_confirmed: true },
      })
      toast.success(result.message)
      if (handover.kind === 'deliver') toast.info('The recipient must confirm receipt before this counts as successfully distributed food.')
      setHandover(null)
      await load()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setSubmittingHandover(false)
    }
  }

  async function reoptimize() {
    setReoptimizing(true)
    setActionError('')
    try {
      const result = await api<RoutePlanResult>('/routing/reoptimize', { method: 'POST' })
      toast.success(result.message)
      await load(false)
      setSelectedId(result.route.id)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setReoptimizing(false)
    }
  }

  const selectedDropoffFor = (assignmentId: number) => selected?.stops.find((stop) => stop.kind === 'dropoff' && stop.assignment_id === assignmentId)

  return (
    <div>
      <PageHeader
        eyebrow={isVolunteer ? 'Volunteer workspace' : user?.role === 'admin' ? 'Administration' : 'Donor workspace'}
        title="RouteRescue"
        description={
          isVolunteer
            ? 'Your grouped collection runs, sequenced against safe deadlines. Accept each assignment, inspect at pickup, then confirm delivery.'
            : 'Single-vehicle collection routes for your approved donations. Volunteers confirm every handover, and recipients confirm receipt.'
        }
        actions={
          isVolunteer && activeRoute ? (
            <button onClick={reoptimize} disabled={reoptimizing} className="btn-secondary">
              {reoptimizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Rebuild active route
            </button>
          ) : undefined
        }
      />

      <div className="mb-6 flex items-start gap-3 rounded-2xl border border-forest-900/10 bg-forest-50 px-4 py-3.5 text-xs leading-relaxed text-forest-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
        <p>
          <strong>How RouteRescue works:</strong> one volunteer vehicle per route, with nearby approved pickups grouped into a single run. Up to 6 pickups are sequenced by exact search, otherwise nearest-neighbour with deadline penalties. When the public OSRM service is unreachable, distances and durations use a clearly labelled fallback estimate (great-circle distance × 1.35 road factor at 18 km/h plus service time per stop). <strong>No live traffic or multi-vehicle optimisation is claimed.</strong>
        </p>
      </div>

      {error && <ErrorState message={error} onRetry={() => load(false)} className="card" />}
      {!error && routes === null && <SkeletonRows rows={3} />}

      {!error && routes && routes.length === 0 && (
        <div className="card">
          <EmptyState
            icon={RouteIcon}
            title={isVolunteer ? 'No collection runs yet' : 'No routes for your listings yet'}
            description={
              isVolunteer
                ? 'When a donor approves a request, RouteRescue can assign you a pickup and build your route. You will receive a notification when that happens.'
                : 'Once you approve a request and a volunteer is assigned, RouteRescue creates a route for the collection. If no volunteer was available automatically, open the reserved listing to dispatch one.'
            }
            action={
              isVolunteer
                ? <Link to="/dashboard" className="btn-secondary">Back to overview</Link>
                : user?.role === 'admin'
                  ? <Link to="/admin?tab=listings" className="btn-primary">Review listings</Link>
                  : <Link to="/listings" className="btn-primary">Open my listings</Link>
            }
          />
        </div>
      )}

      {!error && routes && routes.length > 0 && selected && (
        <div className="grid gap-6 xl:grid-cols-12">
          {/* Left main */}
          <div className="space-y-6 xl:col-span-8">
            <section className="card overflow-hidden">
              <div className="flex flex-col justify-between gap-3 border-b border-forest-900/[0.07] px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge status={selected.status}>{selected.status === 'active' ? 'Active run' : 'Completed run'}</Badge>
                    {selected.urgent && <span className="badge border-clay-100 bg-clay-50 text-clay-600"><Clock3 className="h-3 w-3" /> Urgent deadline</span>}
                    <span className="badge border-forest-900/10 bg-white text-stone-600">{selected.source === 'osrm' ? 'OSRM road routing' : 'Fallback distance estimate'}</span>
                  </div>
                  <h2 className="mt-2 text-xl font-semibold text-forest-950">Route #{selected.id}{selected.volunteer_name ? ` · ${selected.volunteer_name}` : ''}</h2>
                  <p className="mt-0.5 text-xs text-stone-500">Built {formatDateTime(selected.created_at)} · updated {formatDateTime(selected.updated_at)}</p>
                </div>
                <div className="flex shrink-0 gap-5">
                  <div><p className="font-display text-3xl font-semibold leading-none text-forest-950">{selected.distance_km}<span className="ml-1 text-sm font-normal text-stone-500">km</span></p><p className="mt-1 text-[11px] font-semibold text-stone-500">route distance</p></div>
                  <div><p className="font-display text-3xl font-semibold leading-none text-forest-950">{Math.round(selected.duration_min)}<span className="ml-1 text-sm font-normal text-stone-500">min</span></p><p className="mt-1 text-[11px] font-semibold text-stone-500">estimated duration</p></div>
                </div>
              </div>
              <MapView
                stops={selected.stops}
                routeGeometry={selected.geometry}
                height="380px"
                className="rounded-none border-0 border-b border-forest-900/[0.07]"
              />
              <div className="px-5 py-4 sm:px-6">
                <p className="text-xs leading-relaxed text-stone-500">{selected.notes || 'Distances and durations are estimates for a single volunteer vehicle. Live traffic is not used.'}</p>
              </div>
            </section>

            <section className="card overflow-hidden">
              <div className="border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                <p className="eyebrow">Stop sequence</p>
                <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Pickups and drop-offs in order</h2>
              </div>
              <div className="px-5 py-5 sm:px-6">
                {selected.stops.map((stop, index) => (
                  <div key={`${stop.kind}-${stop.listing_id}-${index}`} className="relative flex gap-4 pb-6 last:pb-0">
                    {index < selected.stops.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-24px)] w-px bg-forest-900/15" aria-hidden="true" />}
                    <span className={clsx('relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white', stop.kind === 'pickup' ? 'bg-forest-900' : 'bg-clay-600')}>{stop.order}</span>
                    <div className="min-w-0 flex-1 rounded-xl border border-forest-900/[0.08] bg-white px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-stone-500">Stop {stop.order} · {stop.kind === 'pickup' ? 'Pickup' : 'Drop-off'}</p>
                          <p className="mt-0.5 font-bold text-forest-950">{stop.kind === 'pickup' ? 'Pick up' : 'Deliver to'} · {stop.organization}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {stop.urgent && <span className="badge border-clay-100 bg-clay-50 text-clay-600">Urgent</span>}
                          {stop.quantity_kg != null && <span className="badge border-forest-900/10 bg-forest-50 text-forest-800">{kg(stop.quantity_kg)}</span>}
                        </div>
                      </div>
                      <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-stone-600"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" /> {stop.address}, {stop.area}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        {stop.deadline && <span className="font-semibold text-clay-600">Safe pickup deadline: {formatDateTime(stop.deadline)}</span>}
                        {stop.estimated_arrival && <span className="font-semibold text-forest-800">Est. arrival {formatTime(stop.estimated_arrival)}</span>}
                        {stop.estimated_late_minutes ? <span className="font-semibold text-red-600">≈ {stop.estimated_late_minutes} min after deadline</span> : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="card overflow-hidden">
              <div className="border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                <p className="eyebrow">Assignments on this run</p>
                <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Collection handovers</h2>
                <p className="mt-0.5 text-xs text-stone-500">Each pickup is accepted, collected, and delivered separately. The recipient confirms receipt afterwards.</p>
              </div>
              {selected.assignments.length === 0 ? (
                <EmptyState icon={Truck} title="No assignments on this route" />
              ) : (
                <div className="divide-y divide-forest-900/[0.06]">
                  {selected.assignments.map((assignment) => {
                    const dropoff = selectedDropoffFor(assignment.id)
                    const activeAssignment = ['assigned', 'accepted', 'picked_up', 'delivered'].includes(assignment.status)
                    return (
                      <div key={assignment.id} className="p-5 sm:px-6">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge status={assignment.status} />
                              <span className="text-xs text-stone-500">Assignment #{assignment.id}</span>
                            </div>
                            <Link to={`/listings/${assignment.listing_id}`} className="mt-2 block text-base font-bold text-forest-950 hover:text-forest-700 hover:underline">{assignment.listing.title}</Link>
                            <p className="mt-1 text-xs leading-relaxed text-stone-500">
                              Pick up at <strong className="text-forest-900">{assignment.listing.organization?.name}</strong>, {assignment.listing.pickup_address}
                              {dropoff && <> · Deliver to <strong className="text-forest-900">{dropoff.organization}</strong>, {dropoff.address}</>}
                            </p>
                            <p className="mt-1.5 text-xs text-stone-500">{kg(assignment.listing.quantity_kg)} · {titleCase(assignment.listing.storage_type)} storage{assignment.listing.requires_refrigeration ? ' (keep cold)' : ''}</p>
                            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-stone-500">
                              <span>Assigned {formatDateTime(assignment.assigned_at, false)}</span>
                              {assignment.accepted_at && <span className="text-forest-700">Accepted {formatDateTime(assignment.accepted_at, false)}</span>}
                              {assignment.picked_up_at && <span className="text-forest-700">Picked up {formatDateTime(assignment.picked_up_at, false)}</span>}
                              {assignment.delivered_at && <span className="text-forest-700">Delivered {formatDateTime(assignment.delivered_at, false)}</span>}
                            </div>
                            {assignment.delivery_record?.pickup_condition_note && <p className="mt-2 rounded-lg bg-forest-50 px-3 py-2 text-xs text-stone-600"><strong>Pickup note:</strong> {assignment.delivery_record.pickup_condition_note}</p>}
                            {assignment.delivery_record?.delivery_note && <p className="mt-1.5 rounded-lg bg-forest-50 px-3 py-2 text-xs text-stone-600"><strong>Delivery note:</strong> {assignment.delivery_record.delivery_note}</p>}
                          </div>

                          {isVolunteer && activeAssignment && (
                            <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
                              {assignment.status === 'assigned' && (
                                <button onClick={() => acceptAssignment(assignment)} disabled={busyId === assignment.id} className="btn-primary">
                                  {busyId === assignment.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />} Accept assignment
                                </button>
                              )}
                              {assignment.status === 'accepted' && (
                                <button onClick={() => openHandover(assignment, 'pickup')} className="btn-primary"><PackageCheck className="h-4 w-4" /> Confirm pickup</button>
                              )}
                              {assignment.status === 'picked_up' && (
                                <button onClick={() => openHandover(assignment, 'deliver')} className="btn-clay"><Truck className="h-4 w-4" /> Confirm delivery</button>
                              )}
                              {assignment.status === 'delivered' && (
                                <div className="rounded-xl border border-clay-500/25 bg-clay-50 px-3.5 py-3 text-xs leading-relaxed text-clay-600">
                                  <strong className="block text-forest-950">Delivered — awaiting recipient confirmation</strong>
                                  The rescue is complete once the recipient confirms receipt.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        {isVolunteer && assignment.status === 'assigned' && <p className="mt-3 text-xs leading-relaxed text-stone-500">Accept the assignment first, then inspect the food at the donor before confirming pickup.</p>}
                        {!isVolunteer && activeAssignment && (
                          <p className="mt-3 rounded-lg bg-forest-50 px-3.5 py-2.5 text-xs leading-relaxed text-stone-600">
                            {assignment.status === 'assigned' && `${assignment.volunteer_name ?? 'The volunteer'} has been assigned and needs to accept the pickup.`}
                            {assignment.status === 'accepted' && `${assignment.volunteer_name ?? 'The volunteer'} accepted the pickup and will collect it before the safe deadline.`}
                            {assignment.status === 'picked_up' && 'The volunteer collected the food and is delivering it to the recipient.'}
                            {assignment.status === 'delivered' && 'Delivered. The recipient must confirm receipt before it counts as rescued food.'}
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Right sidebar */}
          <div className="space-y-6 xl:col-span-4">
            <section className="card overflow-hidden">
              <div className="border-b border-forest-900/[0.07] px-5 py-4">
                <p className="eyebrow">All routes</p>
                <h2 className="mt-0.5 text-lg font-semibold text-forest-950">{routes.length} {routes.length === 1 ? 'route' : 'routes'}</h2>
              </div>
              <div className="max-h-[540px] space-y-1.5 overflow-y-auto p-3">
                {routes.map((route) => {
                  const active = route.id === selectedId
                  const activeCount = route.assignments.filter((a) => ['assigned', 'accepted', 'picked_up'].includes(a.status)).length
                  return (
                    <button
                      key={route.id}
                      onClick={() => setSelectedId(route.id)}
                      className={clsx('w-full rounded-xl border px-3.5 py-3 text-left transition', active ? 'border-forest-800 bg-forest-50' : 'border-transparent hover:border-forest-900/10 hover:bg-forest-50/50')}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-forest-950">Route #{route.id}</span>
                        <Badge status={route.status}>{route.status === 'active' ? 'Active' : 'Completed'}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-stone-500">{route.volunteer_name || 'Unassigned volunteer'} · {route.stops.length} stops · {route.distance_km} km</p>
                      <p className="mt-1 text-[11px] text-stone-400">{formatDateTime(route.updated_at, false)}{route.status === 'active' ? ` · ${activeCount} handover${activeCount === 1 ? '' : 's'} open` : ''}</p>
                    </button>
                  )
                })}
              </div>
            </section>

            {isVolunteer && selected.id !== activeRoute?.id && activeRoute && (
              <section className="rounded-2xl border border-forest-600/20 bg-forest-50 p-5">
                <p className="text-sm font-bold text-forest-950">You have an active run</p>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">Route #{activeRoute.id} still has handovers waiting. Switch to it to accept, pick up, or deliver.</p>
                <button onClick={() => setSelectedId(activeRoute.id)} className="btn-primary btn-sm mt-3">Open active run <ArrowRight className="h-3.5 w-3.5" /></button>
              </section>
            )}

            <section className="card p-5">
              <p className="eyebrow">RouteRescue limits</p>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-stone-600">
                <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" /> One vehicle per route. Multiple volunteers are never combined into a fleet optimisation.</li>
                <li className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" /> Travel times are estimates. Traffic, road closures, and weather are not live inputs.</li>
                <li className="flex gap-2"><Navigation className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" /> Safe deadlines come from donor listings. If a deadline passes, expiry closes the listing automatically.</li>
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* Handover modal */}
      <Modal
        open={Boolean(handover)}
        onClose={() => setHandover(null)}
        title={handover?.kind === 'pickup' ? 'Confirm pickup' : 'Confirm delivery'}
        description={handover ? `${handover.assignment.listing.title} · ${kg(handover.assignment.listing.quantity_kg)}` : undefined}
        footer={
          <>
            <button onClick={() => setHandover(null)} className="btn-secondary" disabled={submittingHandover}>Cancel</button>
            <button onClick={submitHandover} disabled={submittingHandover} className={handover?.kind === 'deliver' ? 'btn-clay' : 'btn-primary'}>
              {submittingHandover ? <Loader2 className="h-4 w-4 animate-spin" /> : handover?.kind === 'pickup' ? <PackageCheck className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
              {handover?.kind === 'pickup' ? 'Confirm pickup' : 'Confirm delivery'}
            </button>
          </>
        }
      >
        {handover && (
          <div className="space-y-4">
            {handover.kind === 'pickup' ? (
              <>
                <InlineAlert tone="info">
                  Collect from <strong>{handover.assignment.listing.organization?.name}</strong>, {handover.assignment.listing.pickup_address}. Pickup instructions: {handover.assignment.listing.pickup_address ? '' : ''}Ask for the surplus food contact. Safe deadline {formatDateTime(handover.assignment.listing.safe_deadline)}.
                </InlineAlert>
                <div className="rounded-xl bg-forest-50 px-4 py-3 text-xs leading-relaxed text-stone-600"><strong className="text-forest-950">If the food does not match the listing or looks unsafe, do not collect it.</strong> Report the listing or contact the donor instead of confirming pickup.</div>
              </>
            ) : (
              <InlineAlert tone="warning">
                Hand the food to the receiving organization and confirm only after they have received it. Delivery does not complete the rescue — the recipient still needs to inspect the food and confirm receipt.
              </InlineAlert>
            )}
            <Field label={handover.kind === 'pickup' ? 'Pickup condition note (optional)' : 'Delivery note (optional)'} htmlFor="handover-note" hint={handover.kind === 'pickup' ? 'Packaging, temperature, quantity checked, or any concern.' : 'Who received it, where it was handed over, and its condition.'}>
              <textarea id="handover-note" className="textarea min-h-[80px]" value={note} onChange={(e) => setNote(e.target.value)} maxLength={800} placeholder={handover.kind === 'pickup' ? 'e.g. Sealed boxes, still warm; quantity matches listing.' : 'e.g. Handed to kitchen receiving staff in good condition.'} />
            </Field>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-forest-900/10 bg-forest-50/60 px-4 py-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest-800" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span className="text-xs leading-relaxed text-stone-600">
                <strong className="block text-sm text-forest-950">{handover.kind === 'pickup' ? 'I inspected the food and packaging at pickup' : 'I confirm the food was handed over in a condition fit for inspection'}</strong>
                {handover.kind === 'pickup' ? 'Packaging is intact, storage matches the listing, and the quantity is correct.' : 'The recipient has physically received the quantity described above.'}
              </span>
            </label>
            {actionError && <InlineAlert tone="danger">{actionError}</InlineAlert>}
          </div>
        )}
      </Modal>
    </div>
  )
}
