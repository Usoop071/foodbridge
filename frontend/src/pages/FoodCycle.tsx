import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Leaf,
  Loader2,
  Recycle,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  XCircle,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { CATEGORY_LABELS, CATEGORY_OPTIONS, PATHWAY_LABELS } from '../lib/constants'
import { errorMessage, formatDateTime, kg, relativeTime, titleCase } from '../lib/format'
import type { FoodCategory, Listing, ProcessingRecord, WasteDecision, WasteDecisionInput } from '../types'
import { useToast } from '../components/Toast'
import { Badge, EmptyState, ErrorState, Field, InlineAlert, PageHeader, SkeletonRows } from '../components/ui'

const PATHWAYS: { value: NonNullable<WasteDecision['recommended_pathway']>; label: string; hint: string }[] = [
  { value: 'compost', label: 'Approved composting', hint: 'Fruit, vegetables, bakery and other low-risk organic material.' },
  { value: 'biogas', label: 'Organic waste / biogas processing', hint: 'Dairy, prepared meals and mixed organic waste.' },
  { value: 'animal_feed', label: 'Licensed animal-feed processor', hint: 'Only after a documented inspection outcome from the receiving processor.' },
  { value: 'rendering', label: 'Rendering / industrial processing', hint: 'For approved processors handling appropriate material.' },
  { value: 'landfill', label: 'Residual landfill (last resort)', hint: 'Only where no recovery pathway is available.' },
]

const DECISION_STYLES: Record<string, { box: string; icon: typeof CheckCircle2; pill: string }> = {
  eligible_for_donation_review: {
    box: 'border-forest-600/25 bg-forest-50',
    icon: CheckCircle2,
    pill: 'bg-forest-800 text-cream',
  },
  requires_inspection: {
    box: 'border-amber-500/25 bg-amber-50',
    icon: Stethoscope,
    pill: 'bg-amber-500 text-white',
  },
  not_suitable_for_human: {
    box: 'border-clay-500/30 bg-clay-50',
    icon: XCircle,
    pill: 'bg-clay-600 text-white',
  },
  waste_processing: {
    box: 'border-forest-900/15 bg-stone-100',
    icon: Recycle,
    pill: 'bg-stone-800 text-white',
  },
}

const ACTIVE_STATUSES = ['available', 'reserved', 'assigned']

interface FormState {
  condition: WasteDecisionInput['condition']
  storage_history: WasteDecisionInput['storage_history']
  hours_since_prep: string
  package_integrity: WasteDecisionInput['package_integrity']
  temperature_abuse: boolean
  off_odor: boolean
  visible_mold: boolean
  notes: string
}

const EMPTY_FORM: FormState = {
  condition: 'good',
  storage_history: 'ambient',
  hours_since_prep: '4',
  package_integrity: 'sealed',
  temperature_abuse: false,
  off_odor: false,
  visible_mold: false,
  notes: '',
}

function hoursSince(value?: string | null): string {
  if (!value) return '4'
  const date = new Date(/[zZ]$/.test(value) ? value : `${value}Z`)
  if (Number.isNaN(date.getTime())) return '4'
  const hours = Math.max(0, (Date.now() - date.getTime()) / 3600000)
  return String(Math.round(hours * 10) / 10)
}

export default function FoodCycle() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const canRecord = user?.role === 'donor' || user?.role === 'admin'

  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [category, setCategory] = useState<FoodCategory>('bakery')
  const [listing, setListing] = useState<Listing | null>(null)
  const [listingLoading, setListingLoading] = useState(false)
  const [activeListings, setActiveListings] = useState<Listing[]>([])
  const [result, setResult] = useState<WasteDecision | null>(null)
  const [assessedInput, setAssessedInput] = useState<WasteDecisionInput | null>(null)
  const [assessing, setAssessing] = useState(false)
  const [error, setError] = useState('')

  const [pathway, setPathway] = useState('')
  const [redirectNote, setRedirectNote] = useState('')
  const [redirecting, setRedirecting] = useState(false)
  const [redirectError, setRedirectError] = useState('')
  const [redirectedRecord, setRedirectedRecord] = useState<ProcessingRecord | null>(null)

  const [records, setRecords] = useState<ProcessingRecord[] | null>(canRecord ? null : [])
  const [recordsError, setRecordsError] = useState('')
  const [updatingId, setUpdatingId] = useState<number | null>(null)

  const listingId = searchParams.get('listing') || ''

  const loadRecords = useCallback(async () => {
    if (!canRecord) return
    setRecordsError('')
    try {
      setRecords(await api<ProcessingRecord[]>('/foodcycle/processing'))
    } catch (err) {
      setRecordsError(errorMessage(err))
    }
  }, [canRecord])

  const loadActiveListings = useCallback(async () => {
    if (!canRecord) return
    try {
      const data = await api<Listing[]>('/listings?limit=200')
      setActiveListings(data.filter((l) => ACTIVE_STATUSES.includes(l.status)))
    } catch {
      setActiveListings([])
    }
  }, [canRecord])

  useEffect(() => {
    loadRecords()
    loadActiveListings()
  }, [loadRecords, loadActiveListings])

  const applyListing = useCallback((data: Listing) => {
    setListing(data)
    setCategory(data.category)
    setForm({
      condition: 'good',
      storage_history: data.storage_type as FormState['storage_history'],
      hours_since_prep: hoursSince(data.prepared_at),
      package_integrity: ['sealed', 'opened', 'damaged'].includes(data.package_condition)
        ? (data.package_condition as FormState['package_integrity'])
        : 'sealed',
      temperature_abuse: false,
      off_odor: false,
      visible_mold: false,
      notes: '',
    })
    setResult(null)
    setAssessedInput(null)
    setError('')
    setRedirectError('')
    setRedirectedRecord(null)
    setRedirectNote('')
  }, [])

  useEffect(() => {
    let active = true
    if (!listingId) {
      setListing(null)
      setResult(null)
      setAssessedInput(null)
      setRedirectedRecord(null)
      return
    }
    setListingLoading(true)
    api<Listing>(`/listings/${listingId}`)
      .then((data) => {
        if (active) applyListing(data)
      })
      .catch((err) => {
        if (active) setError(errorMessage(err))
      })
      .finally(() => {
        if (active) setListingLoading(false)
      })
    return () => {
      active = false
    }
  }, [listingId, applyListing])

  function selectListing(nextId: string) {
    const params = new URLSearchParams(searchParams)
    if (nextId) params.set('listing', nextId)
    else params.delete('listing')
    setSearchParams(params, { replace: true })
    if (!nextId) {
      setListing(null)
      setResult(null)
      setAssessedInput(null)
      setRedirectedRecord(null)
    }
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setResult(null)
    setAssessedInput(null)
  }

  const listingOptions = useMemo(() => {
    const base = [...activeListings]
    if (listing && !base.some((item) => item.id === listing.id)) base.unshift(listing)
    return base
  }, [activeListings, listing])

  const effectiveCategory: FoodCategory = listing ? listing.category : category
  const canRedirect = Boolean(canRecord && listing && ACTIVE_STATUSES.includes(listing.status) && result && !redirectedRecord)
  const pathwayOptions = useMemo(() => {
    if (result?.recommended_pathway && result.recommended_pathway !== 'animal_feed') return PATHWAYS
    return PATHWAYS
  }, [result])

  async function runAssessment(event: FormEvent) {
    event.preventDefault()
    setError('')
    const hours = Number(form.hours_since_prep)
    if (form.hours_since_prep === '' || Number.isNaN(hours) || hours < 0) {
      setError('Enter how many hours have passed since the food was prepared (0 or more).')
      return
    }
    const payload: WasteDecisionInput = {
      listing_id: listing ? listing.id : null,
      category: effectiveCategory,
      condition: form.condition,
      storage_history: form.storage_history,
      hours_since_prep: hours,
      package_integrity: form.package_integrity,
      temperature_abuse: form.temperature_abuse,
      off_odor: form.off_odor,
      visible_mold: form.visible_mold,
      notes: form.notes.trim() || null,
    }
    setAssessing(true)
    setResult(null)
    setAssessedInput(null)
    try {
      const decision = await api<WasteDecision>('/foodcycle/assess', { method: 'POST', body: payload })
      setResult(decision)
      setAssessedInput(payload)
      setRedirectError('')
      setRedirectedRecord(null)
      setRedirectNote('')
      setPathway(decision.recommended_pathway ?? '')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setAssessing(false)
    }
  }

  async function redirectListing() {
    if (!listing || !result || !assessedInput) return
    if (!pathway) {
      setRedirectError('Choose a waste-processing pathway to record how the food will be handled.')
      return
    }
    if (pathway === 'animal_feed' && result.decision !== 'requires_inspection') {
      setRedirectError('Animal-feed routing requires an inspection outcome of “requires inspection” and a licensed processor. It cannot be auto-selected here.')
      return
    }
    setRedirecting(true)
    setRedirectError('')
    try {
      const record = await api<ProcessingRecord>(`/listings/${listing.id}/redirect`, {
        method: 'POST',
        body: { pathway, notes: redirectNote.trim() || null, assessment: assessedInput },
      })
      setRedirectedRecord(record)
      toast.success('Listing redirected to waste processing and removed from donation feeds. The quantity is recorded separately from rescued food.')
      await Promise.all([loadRecords(), loadActiveListings(), api<Listing>(`/listings/${listing.id}`).then(setListing).catch(() => undefined)])
    } catch (err) {
      setRedirectError(errorMessage(err))
    } finally {
      setRedirecting(false)
    }
  }

  async function advanceRecord(record: ProcessingRecord, next: 'received' | 'processed') {
    setUpdatingId(record.id)
    try {
      await api<ProcessingRecord>(`/foodcycle/processing/${record.id}`, { method: 'PATCH', body: { status: next } })
      toast.success(next === 'processed' ? 'Marked as processed at the receiving pathway.' : 'Marked as received by the waste-processing partner.')
      await loadRecords()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="FoodCycle · waste decision engine"
        title="Screen food before it becomes waste"
        description="A transparent rule-based screen that separates food suitable for donation review from food that needs inspection or should go to an approved waste pathway. It never certifies food as safe."
        actions={
          canRecord ? (
            <Link to="/listings" className="btn-secondary"><Leaf className="h-4 w-4" /> My listings</Link>
          ) : (
            <Link to="/discover" className="btn-secondary"><Sparkles className="h-4 w-4" /> Discover surplus</Link>
          )
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[
          { icon: CheckCircle2, title: 'Eligible for donation review', text: 'No red flags from the screening rules. Still inspect at handover.', tone: 'text-forest-700 bg-forest-50' },
          { icon: Stethoscope, title: 'Requires inspection', text: 'Pause donation until a trained person reviews condition and storage.', tone: 'text-amber-600 bg-amber-50' },
          { icon: XCircle, title: 'Not suitable for human use', text: 'Divert to an approved processing pathway and record the quantity.', tone: 'text-clay-600 bg-clay-50' },
        ].map((item) => (
          <div key={item.title} className="card flex items-start gap-3 p-4">
            <span className={clsx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', item.tone)}><item.icon className="h-[18px] w-[18px]" /></span>
            <div>
              <p className="text-sm font-bold text-forest-950">{item.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{item.text}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Assessment form */}
        <div className="space-y-6 xl:col-span-7">
          <form onSubmit={runAssessment} className="card p-5 sm:p-6" noValidate>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Screening inputs</p>
                <h2 className="mt-1 text-xl font-semibold text-forest-950">Describe the food’s condition and history</h2>
              </div>
              <ShieldAlert className="hidden h-5 w-5 text-forest-600 sm:block" />
            </div>

            {canRecord && (
              <Field label="Listing to screen" htmlFor="fc-listing" className="mt-5" hint="Optional. Linking a listing lets you record a waste-processing pathway and pre-fills category, storage, packaging, and time since preparation.">
                <select id="fc-listing" className="select" value={listingId} onChange={(e) => selectListing(e.target.value)} disabled={listingLoading}>
                  <option value="">No listing — standalone screening</option>
                  {listingOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      #{item.id} · {item.title} ({titleCase(item.status)}, {kg(item.quantity_kg)})
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {listingLoading && <div className="skeleton mt-4 h-20" />}

            {listing && (
              <div className="mt-4 rounded-xl border border-forest-900/10 bg-forest-50 px-4 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge status={listing.status} />
                  <span className="badge border-forest-900/10 bg-white text-stone-600">{CATEGORY_LABELS[listing.category]}</span>
                  <span className="badge border-forest-900/10 bg-white text-stone-600">{kg(listing.quantity_kg)}</span>
                  {listing.is_demo && <span className="badge border-stone-200 bg-stone-100 text-stone-500">Demo record</span>}
                </div>
                <p className="mt-2 text-sm font-bold text-forest-950">{listing.title}</p>
                <p className="mt-0.5 text-xs text-stone-500">Prepared {formatDateTime(listing.prepared_at, false)} · safe collection deadline {formatDateTime(listing.safe_deadline, false)}</p>
                {!ACTIVE_STATUSES.includes(listing.status) && (
                  <p className="mt-2 text-xs font-semibold text-clay-600">This listing is {titleCase(listing.status)} and can no longer be redirected. You can still run a standalone-style screen for learning.</p>
                )}
              </div>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Food category" htmlFor="fc-category" required hint={listing ? 'Locked to the linked listing category.' : undefined}>
                <select id="fc-category" className="select" value={effectiveCategory} onChange={(e) => { setCategory(e.target.value as FoodCategory); setResult(null); setAssessedInput(null) }} disabled={Boolean(listing)}>
                  {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Field>
              <Field label="Observed condition" htmlFor="fc-condition" required>
                <select id="fc-condition" className="select" value={form.condition} onChange={(e) => update('condition', e.target.value as FormState['condition'])}>
                  <option value="excellent">Excellent — looks and smells fresh</option>
                  <option value="good">Good — normal for its age</option>
                  <option value="fair">Fair — some quality loss, needs a closer look</option>
                  <option value="poor">Poor — noticeably deteriorated, needs inspection</option>
                  <option value="spoiled">Spoiled — clearly unfit</option>
                </select>
              </Field>
              <Field label="Storage history" htmlFor="fc-storage" required hint="Where has the food been since it was prepared?">
                <select id="fc-storage" className="select" value={form.storage_history} onChange={(e) => update('storage_history', e.target.value as FormState['storage_history'])}>
                  <option value="ambient">Ambient — cool, dry place</option>
                  <option value="refrigerated">Refrigerated (cold chain kept)</option>
                  <option value="frozen">Frozen (cold chain kept)</option>
                  <option value="unrefrigerated">Unrefrigerated where cold storage was needed</option>
                  <option value="unknown">Unknown / not recorded</option>
                </select>
              </Field>
              <Field label="Hours since preparation" htmlFor="fc-hours" required hint="Whole or decimal hours, e.g. 6 or 2.5.">
                <input id="fc-hours" type="number" min="0" max="720" step="0.5" className="input" value={form.hours_since_prep} onChange={(e) => update('hours_since_prep', e.target.value)} required />
              </Field>
              <Field label="Packaging integrity" htmlFor="fc-package" required className="sm:col-span-2">
                <select id="fc-package" className="select" value={form.package_integrity} onChange={(e) => update('package_integrity', e.target.value as FormState['package_integrity'])}>
                  <option value="sealed">Sealed and intact</option>
                  <option value="opened">Opened but protected</option>
                  <option value="damaged">Damaged packaging</option>
                </select>
              </Field>
            </div>

            <fieldset className="mt-5">
              <legend className="label">Observed warning signs</legend>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {([
                  ['temperature_abuse', 'Temperature abuse', 'Cold chain broken or food left warm'],
                  ['off_odor', 'Off odour', 'Unpleasant or unusual smell'],
                  ['visible_mold', 'Visible mould', 'Any mould growth seen'],
                ] as const).map(([key, label, hint]) => (
                  <label key={key} className={clsx('flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition', form[key] ? 'border-clay-500/40 bg-clay-50' : 'border-forest-900/10 hover:border-forest-900/25')}>
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-clay-600" checked={form[key]} onChange={(e) => update(key, e.target.checked)} />
                    <span>
                      <span className="block text-[0.8125rem] font-bold text-forest-950">{label}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-stone-500">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <Field label="Assessor notes (optional)" htmlFor="fc-notes" className="mt-4" hint="Anything a human inspector should know. Notes are recorded as requiring review.">
              <textarea id="fc-notes" className="textarea min-h-[72px]" value={form.notes} onChange={(e) => update('notes', e.target.value)} maxLength={800} placeholder="e.g. Boxes were left near the kitchen door during the lunch rush." />
            </Field>

            {error && <InlineAlert tone="danger" className="mt-4">{error}</InlineAlert>}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="submit" disabled={assessing || listingLoading} className="btn-primary">
                {assessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}
                {assessing ? 'Running screening rules…' : 'Run FoodCycle screening'}
              </button>
              <button
                type="button"
                onClick={() => { setForm(listing ? { ...EMPTY_FORM, storage_history: listing.storage_type as FormState['storage_history'], hours_since_prep: hoursSince(listing.prepared_at), package_integrity: ['sealed', 'opened', 'damaged'].includes(listing.package_condition) ? (listing.package_condition as FormState['package_integrity']) : 'sealed' } : EMPTY_FORM); setResult(null); setAssessedInput(null); setError('') }}
                className="btn-ghost"
              >
                <RefreshCw className="h-4 w-4" /> Reset inputs
              </button>
            </div>
            <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-stone-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" />
              Screening uses conservative category and storage time windows, cold-chain requirements, packaging, and reported warning signs. A passed screen is not permission to donate — a trained person still inspects the food, and local rules and donor policy always apply.
            </p>
          </form>

          {/* Processing records */}
          {canRecord && (
            <section className="card overflow-hidden">
              <div className="flex flex-col justify-between gap-2 border-b border-forest-900/[0.07] px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <div>
                  <p className="eyebrow">Waste processing records</p>
                  <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Redirected food & its pathway</h2>
                  <p className="mt-0.5 text-xs text-stone-500">Kept separate from rescued-food analytics. Recorded, received, and processed quantities are tracked here.</p>
                </div>
                <button onClick={loadRecords} className="btn-secondary btn-sm shrink-0"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
              </div>
              {recordsError && <ErrorState message={recordsError} onRetry={loadRecords} />}
              {!recordsError && records === null && <SkeletonRows rows={2} className="p-5" />}
              {!recordsError && records && records.length === 0 && (
                <EmptyState icon={Recycle} title="No waste-processing records yet" description="When you screen a listing and redirect it to an approved pathway, the record appears here so the diverted quantity stays separate from rescued food." />
              )}
              {!recordsError && records && records.length > 0 && (
                <div className="divide-y divide-forest-900/[0.06]">
                  {records.map((record) => (
                    <div key={record.id} className="p-5 sm:px-6">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge status={record.status}>{titleCase(record.status)}</Badge>
                            <span className="badge border-stone-200 bg-stone-100 text-stone-700">{PATHWAY_LABELS[record.pathway] ?? titleCase(record.pathway)}</span>
                            <span className="text-xs font-bold text-forest-950">{kg(record.quantity_kg)}</span>
                          </div>
                          <Link to={`/listings/${record.listing_id}`} className="mt-2 block text-sm font-bold text-forest-950 hover:text-forest-700 hover:underline">
                            {record.listing_title || `Listing #${record.listing_id}`}
                          </Link>
                          <p className="mt-1 text-xs text-stone-500">Recorded {relativeTime(record.recorded_at)} · {formatDateTime(record.recorded_at, false)}{record.processed_at ? ` · Processed ${formatDateTime(record.processed_at, false)}` : ''}</p>
                          {record.notes && <p className="mt-2 rounded-lg bg-forest-50 px-3 py-2 text-xs leading-relaxed text-stone-600">{record.notes}</p>}
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                          {record.status === 'recorded' && (
                            <button onClick={() => advanceRecord(record, 'received')} disabled={updatingId === record.id} className="btn-secondary btn-sm">
                              {updatingId === record.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5" />} Mark received
                            </button>
                          )}
                          {record.status === 'received' && (
                            <button onClick={() => advanceRecord(record, 'processed')} disabled={updatingId === record.id} className="btn-primary btn-sm">
                              {updatingId === record.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Mark processed
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Result column */}
        <div className="space-y-6 xl:col-span-5">
          {!result && (
            <section className="rounded-2xl bg-forest-950 p-5 text-cream shadow-card sm:p-6 xl:sticky xl:top-24">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-forest-100"><Recycle className="h-5 w-5" /></span>
              <h2 className="mt-4 font-display text-2xl font-semibold leading-tight">Screening result will appear here</h2>
              <p className="mt-2 text-sm leading-relaxed text-forest-100/70">Complete the inputs and run the screen. FoodCycle explains every rule it applied, what actions are required, and — when human donation is not appropriate — which processing pathway fits the material.</p>
              <ul className="mt-5 space-y-3 text-xs leading-relaxed text-forest-100/75">
                <li className="flex gap-2.5"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-300" /> Never clears food for human consumption based on an expiry or best-before date.</li>
                <li className="flex gap-2.5"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-300" /> Animal-feed routing is never automatic — it needs a documented inspection and licensed processor.</li>
                <li className="flex gap-2.5"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-300" /> Any doubt about safety means the food does not go to human donation.</li>
              </ul>
            </section>
          )}

          {result && (
            <>
              <section className={clsx('rounded-2xl border p-5 shadow-card sm:p-6', DECISION_STYLES[result.decision]?.box ?? 'border-forest-900/10 bg-paper')}>
                {(() => {
                  const style = DECISION_STYLES[result.decision] ?? DECISION_STYLES.waste_processing
                  const Icon = style.icon
                  return (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="eyebrow">FoodCycle decision</p>
                          <h2 className="mt-1 font-display text-[1.7rem] font-semibold leading-tight text-forest-950">{result.decision_label}</h2>
                        </div>
                        <span className={clsx('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', style.pill)}><Icon className="h-5 w-5" /></span>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <span className={clsx('badge border-transparent', result.human_consumption_eligible ? 'bg-forest-800 text-cream' : 'bg-clay-600 text-white')}>
                          {result.human_consumption_eligible ? 'May proceed to donation review' : 'Do not offer for human donation yet'}
                        </span>
                        {result.pathway_label && <span className="badge border-forest-900/10 bg-white/70 text-forest-950">{result.pathway_label}</span>}
                      </div>

                      <div className="mt-5">
                        <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500">Why this decision</h3>
                        <ul className="mt-2 space-y-2">
                          {result.reasons.map((reason, index) => (
                            <li key={`${reason}-${index}`} className="flex items-start gap-2.5 text-sm leading-relaxed text-forest-950">
                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-700" /> {reason}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-5">
                        <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500">Required actions</h3>
                        <ol className="mt-2 space-y-2">
                          {result.required_actions.map((action, index) => (
                            <li key={`${action}-${index}`} className="flex items-start gap-2.5 text-sm leading-relaxed text-forest-950">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest-900 text-[10px] font-bold text-cream">{index + 1}</span> {action}
                            </li>
                          ))}
                        </ol>
                      </div>
                    </>
                  )
                })()}
              </section>

              {/* Redirect panel */}
              {canRecord && listing && assessedInput && (
                <section className="card p-5 sm:p-6">
                  {redirectedRecord ? (
                    <div>
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-forest-700" />
                        <div>
                          <h2 className="text-xl font-semibold text-forest-950">Redirected to {PATHWAY_LABELS[redirectedRecord.pathway] ?? titleCase(redirectedRecord.pathway)}</h2>
                          <p className="mt-1 text-sm leading-relaxed text-stone-600">{kg(redirectedRecord.quantity_kg)} is recorded as waste-processing material — not as rescued food. Open requests and active assignments for this listing were closed.</p>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Link to={`/listings/${listing.id}`} className="btn-secondary btn-sm">Open listing <ArrowRight className="h-3.5 w-3.5" /></Link>
                        <button onClick={loadRecords} className="btn-ghost btn-sm"><RefreshCw className="h-3.5 w-3.5" /> View processing record</button>
                      </div>
                    </div>
                  ) : ACTIVE_STATUSES.includes(listing.status) ? (
                    <>
                      <p className="eyebrow">Record the outcome</p>
                      <h2 className="mt-1 text-xl font-semibold text-forest-950">Redirect this listing to waste processing</h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                        {result.decision === 'eligible_for_donation_review'
                          ? 'Screening passed, so redirecting is optional. You may still choose a documented processing pathway if the food can no longer be donated.'
                          : 'Human donation should not proceed. Choose the pathway that will actually handle this material and record it against the listing.'}
                      </p>
                      <Field label="Processing pathway" htmlFor="fc-pathway" required className="mt-4">
                        <select id="fc-pathway" className="select" value={pathway} onChange={(e) => setPathway(e.target.value)}>
                          <option value="">Select a pathway…</option>
                          {pathwayOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                        </select>
                      </Field>
                      {pathway && <p className="mt-1.5 text-xs leading-relaxed text-stone-500">{PATHWAYS.find((p) => p.value === pathway)?.hint}</p>}
                      {result.recommended_pathway && pathway !== result.recommended_pathway && (
                        <InlineAlert tone="info" className="mt-3 text-xs">
                          FoodCycle suggested <strong>{result.pathway_label ?? PATHWAY_LABELS[result.recommended_pathway]}</strong>. You can choose another pathway if it is what will actually receive the material, but the recorded decision will be kept with the processing record.
                        </InlineAlert>
                      )}
                      <Field label="Handover note (optional)" htmlFor="fc-redirect-note" className="mt-4" hint="Who is receiving it, when, and anything the record should show.">
                        <textarea id="fc-redirect-note" className="textarea min-h-[72px]" value={redirectNote} onChange={(e) => setRedirectNote(e.target.value)} maxLength={800} placeholder="e.g. Scheduled for the municipal compost pickup on Thursday morning." />
                      </Field>
                      <InlineAlert tone="warning" className="mt-4">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <p className="text-xs leading-relaxed">Redirecting removes “{listing.title}” from ShareShelf and recipient feeds, expires any open requests, and cancels an active assignment if collection has not happened yet. <strong>This cannot be undone.</strong></p>
                        </div>
                      </InlineAlert>
                      {redirectError && <InlineAlert tone="danger" className="mt-3">{redirectError}</InlineAlert>}
                      <button onClick={redirectListing} disabled={redirecting || !pathway} className="btn-danger mt-4 w-full">
                        {redirecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Recycle className="h-4 w-4" />}
                        {redirecting ? 'Recording redirect…' : `Redirect ${kg(listing.quantity_kg)} to processing`}
                      </button>
                    </>
                  ) : (
                    <InlineAlert tone="info">This listing is now <strong>{titleCase(listing.status)}</strong>, so it can no longer be redirected. The screening result above is still available for reference.</InlineAlert>
                  )}
                </section>
              )}

              {canRecord && !listing && (
                <section className="card p-5 sm:p-6">
                  <p className="eyebrow">Standalone screening</p>
                  <h2 className="mt-1 text-xl font-semibold text-forest-950">No listing is linked</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">You screened this food without attaching it to one of your listings. To divert an actual listing and create a processing record, choose the listing in the form and run the screen again.</p>
                  <Link to="/listings" className="btn-secondary btn-sm mt-4">Choose one of my listings <ArrowRight className="h-3.5 w-3.5" /></Link>
                </section>
              )}

              {!canRecord && (
                <section className="card p-5 sm:p-6">
                  <p className="eyebrow">What to do with this result</p>
                  <h2 className="mt-1 text-xl font-semibold text-forest-950">Share this with the donor</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                    {result.decision === 'eligible_for_donation_review'
                      ? 'You can request the listing if you can inspect and collect it within its safe deadline. Screening is not a safety guarantee, and only receipt confirmation counts it as rescued.'
                      : 'Do not request or collect this food for human donation. The donor or an administrator records the waste-processing pathway on the listing.'}
                  </p>
                  <Link to={listing ? `/listings/${listing.id}` : '/discover'} className="btn-secondary btn-sm mt-4">Back to {listing ? 'listing' : 'discover'} <ArrowRight className="h-3.5 w-3.5" /></Link>
                </section>
              )}

              <section className="card p-5">
                <div className="flex items-start gap-2.5 text-xs leading-relaxed text-stone-600">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" />
                  <div>
                    <p className="font-bold text-forest-950">Decision-support limits</p>
                    <p className="mt-1">{result.disclaimer}</p>
                    {result.applicable_guidance.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5">
                        {result.applicable_guidance.map((line) => <li key={line} className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-forest-500" />{line}</li>)}
                      </ul>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
