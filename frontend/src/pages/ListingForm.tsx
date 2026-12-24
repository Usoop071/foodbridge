import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CalendarClock, Info, Loader2, MapPin, PackagePlus, Save, ShieldAlert, Snowflake, Sparkles } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { errorMessage, fromKathmanduInput, kg, toKathmanduInput } from '../lib/format'
import { AREAS, CATEGORY_LABELS, CATEGORY_OPTIONS, FOOD_CATEGORIES } from '../lib/constants'
import type { FoodCategory, Listing, Profile, StorageType } from '../types'
import { useToast } from '../components/Toast'
import { Field, InlineAlert, PageHeader, SkeletonRows } from '../components/ui'

export default function ListingForm() {
  const { id } = useParams()
  const editing = Boolean(id)
  const navigate = useNavigate()
  const toast = useToast()
  const { user } = useAuth()

  const now = useMemo(() => new Date(), [])
  const [loading, setLoading] = useState(editing)
  const [loadError, setLoadError] = useState('')
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'bakery' as FoodCategory,
    quantity_kg: '',
    servings: '',
    allergens: '',
    storage_type: 'ambient' as StorageType,
    package_condition: 'sealed',
    handling_notes: '',
    prepared_at: toKathmanduInput(new Date(now.getTime() - 60 * 60000)),
    safe_deadline: toKathmanduInput(new Date(now.getTime() + 6 * 60 * 60000)),
    pickup_address: '',
    pickup_area: '',
    pickup_instructions: '',
    area: '',
    latitude: null as number | null,
    longitude: null as number | null,
  })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [original, setOriginal] = useState<Listing | null>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        if (editing) {
          const listing = await api<Listing>(`/listings/${id}`)
          if (!active) return
          setOriginal(listing)
          setForm({
            title: listing.title,
            description: listing.description ?? '',
            category: listing.category,
            quantity_kg: String(listing.quantity_kg),
            servings: listing.servings ? String(listing.servings) : '',
            allergens: listing.allergens ?? '',
            storage_type: listing.storage_type,
            package_condition: listing.package_condition,
            handling_notes: listing.handling_notes ?? '',
            prepared_at: toKathmanduInput(new Date(`${listing.prepared_at}Z`)),
            safe_deadline: toKathmanduInput(new Date(`${listing.safe_deadline}Z`)),
            pickup_address: listing.pickup_address,
            pickup_area: listing.pickup_area,
            pickup_instructions: listing.pickup_instructions ?? '',
            area: listing.pickup_area,
            latitude: listing.latitude,
            longitude: listing.longitude,
          })
        } else {
          const profile = await api<Profile>('/profile')
          if (!active) return
          const org = profile.organization
          const categories = org?.donor_profile?.food_categories ?? []
          if (org) {
            setForm((current) => ({
              ...current,
              category: (categories[0] as FoodCategory) || 'bakery',
              pickup_address: org.address,
              pickup_area: org.area,
              area: org.area,
              latitude: org.latitude,
              longitude: org.longitude,
              pickup_instructions: org.donor_profile?.pickup_instructions ?? '',
            }))
          }
        }
      } catch (err) {
        if (active) setLoadError(errorMessage(err))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [editing, id])

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function selectArea(name: string) {
    const found = AREAS.find((item) => item.name === name)
    setForm((current) => ({
      ...current,
      area: name,
      pickup_area: name,
      latitude: found?.latitude ?? current.latitude,
      longitude: found?.longitude ?? current.longitude,
    }))
  }

  const preparedDate = form.prepared_at ? new Date(`${form.prepared_at}:00+05:45`) : null
  const deadlineDate = form.safe_deadline ? new Date(`${form.safe_deadline}:00+05:45`) : null
  const windowHours = preparedDate && deadlineDate ? (deadlineDate.getTime() - preparedDate.getTime()) / 3600000 : null
  const timeSensitive = windowHours !== null && windowHours <= 8 && ['bakery', 'prepared', 'produce', 'dairy'].includes(form.category)

  function validate(): string {
    if (form.title.trim().length < 3) return 'Give the listing a clear title of at least 3 characters.'
    if (!(Number(form.quantity_kg) > 0)) return 'Quantity must be greater than zero kilograms.'
    if (form.servings && !(Number(form.servings) >= 1)) return 'Servings must be a positive whole number.'
    if (!form.prepared_at || !form.safe_deadline) return 'Enter both preparation time and safe collection deadline.'
    const prep = new Date(`${form.prepared_at}:00+05:45`)
    const deadline = new Date(`${form.safe_deadline}:00+05:45`)
    if (Number.isNaN(prep.getTime()) || Number.isNaN(deadline.getTime())) return 'Enter valid preparation and deadline times.'
    if (deadline <= prep) return 'The safe collection deadline must be after the preparation time.'
    if (prep.getTime() > Date.now() + 10 * 60000) return 'Preparation time cannot be in the future.'
    if (deadline.getTime() <= Date.now()) return 'The safe collection deadline must be in the future.'
    if (!editing) {
      if (form.pickup_address.trim().length < 5) return 'Enter the full pickup address.'
      if (!form.pickup_area.trim()) return 'Select a pickup area.'
    }
    return ''
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const problem = validate()
    if (problem) {
      setError(problem)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setError('')
    setSubmitting(true)
    try {
      if (editing) {
        const payload: Record<string, unknown> = {
          title: form.title.trim(),
          description: form.description.trim() || null,
          quantity_kg: Number(form.quantity_kg),
          servings: form.servings ? Number(form.servings) : null,
          allergens: form.allergens.trim() || null,
          storage_type: form.storage_type,
          handling_notes: form.handling_notes.trim() || null,
          safe_deadline: fromKathmanduInput(form.safe_deadline),
          pickup_instructions: form.pickup_instructions.trim() || null,
        }
        const updated = await api<Listing>(`/listings/${id}`, { method: 'PATCH', body: payload })
        toast.success('Listing updated and recipient matches refreshed.')
        navigate(`/listings/${updated.id}`)
      } else {
        const payload = {
          title: form.title.trim(),
          description: form.description.trim() || null,
          category: form.category,
          quantity_kg: Number(form.quantity_kg),
          servings: form.servings ? Number(form.servings) : null,
          allergens: form.allergens.trim() || null,
          storage_type: form.storage_type,
          requires_refrigeration: ['refrigerated', 'frozen'].includes(form.storage_type),
          package_condition: form.package_condition,
          handling_notes: form.handling_notes.trim() || null,
          prepared_at: fromKathmanduInput(form.prepared_at),
          safe_deadline: fromKathmanduInput(form.safe_deadline),
          pickup_address: form.pickup_address.trim(),
          pickup_area: form.pickup_area.trim(),
          pickup_instructions: form.pickup_instructions.trim() || null,
          latitude: form.latitude,
          longitude: form.longitude,
        }
        const created = await api<Listing>('/listings', { method: 'POST', body: payload })
        toast.success('Surplus listed. Nearby recipient NGOs have been scored and ranked.')
        navigate(`/listings/${created.id}`)
      }
    } catch (err) {
      setError(errorMessage(err))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div>
        <PageHeader eyebrow="Donor workspace" title={editing ? 'Edit listing' : 'List surplus food'} />
        <SkeletonRows rows={4} />
      </div>
    )
  }
  if (loadError) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-red-700">{loadError}</p>
        <Link to="/listings" className="btn-secondary mt-4"><ArrowLeft className="h-4 w-4" /> Back to listings</Link>
      </div>
    )
  }

  const blocked = user?.organization && user.organization.verification_status !== 'verified' && !editing
  const notAvailable = editing && original && original.status !== 'available'
  const orgCategories = user?.organization ? undefined : undefined

  return (
    <div>
      <PageHeader
        eyebrow="Donor workspace"
        title={editing ? 'Edit listing' : 'List surplus food'}
        description={editing ? 'Update the details recipients see. Matching is refreshed automatically after saving.' : 'Share what is left over, how it has been stored, and when it must be collected. Matching and WasteWise run automatically.'}
        actions={<Link to={editing ? `/listings/${id}` : '/listings'} className="btn-secondary"><ArrowLeft className="h-4 w-4" /> Cancel</Link>}
      />

      {blocked && (
        <InlineAlert tone="warning" className="mb-6">
          <div className="flex items-start gap-3"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" /><p>Your organization is not verified yet, so publishing will be rejected. You can still complete this form to see what details are required, or ask an administrator to review your account.</p></div>
        </InlineAlert>
      )}
      {notAvailable && (
        <InlineAlert tone="warning" className="mb-6">
          <div className="flex items-start gap-3"><Info className="mt-0.5 h-5 w-5 shrink-0" /><p>This listing is <strong>{original?.status}</strong> and can no longer be edited. Only available listings can be changed.</p></div>
        </InlineAlert>
      )}
      {error && <InlineAlert tone="danger" className="mb-6">{error}</InlineAlert>}

      <form onSubmit={onSubmit} className="grid gap-6 xl:grid-cols-12" noValidate>
        <div className="space-y-6 xl:col-span-8">
          <section className="card p-5 sm:p-6">
            <h2 className="text-xl font-semibold text-forest-950">What are you sharing?</h2>
            <p className="mt-1 text-sm text-stone-500">Describe the food honestly so recipients and volunteers know what to expect.</p>
            <div className="mt-5 space-y-4">
              <Field label="Listing title" htmlFor="title" required hint="For example: “Surplus bread & pastry boxes — baked this morning”.">
                <input id="title" className="input" value={form.title} onChange={(e) => update('title', e.target.value)} maxLength={160} placeholder="What is the surplus?" required disabled={Boolean(notAvailable)} />
              </Field>
              <Field label="Description" htmlFor="description" hint="Include what happened, how it is packed, and anything a recipient should know.">
                <textarea id="description" className="textarea" value={form.description} onChange={(e) => update('description', e.target.value)} maxLength={1500} placeholder="A short, practical description of the food and its packaging." disabled={Boolean(notAvailable)} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Food category" htmlFor="category" required>
                  <select id="category" className="select" value={form.category} onChange={(e) => update('category', e.target.value as FoodCategory)} disabled={editing || Boolean(notAvailable)}>
                    {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  {editing && <p className="mt-1.5 text-xs text-stone-500">Withdraw and relist if the category changes.</p>}
                </Field>
                <Field label="Quantity (kg)" htmlFor="quantity" required>
                  <input id="quantity" type="number" min="0.1" step="0.1" className="input" value={form.quantity_kg} onChange={(e) => update('quantity_kg', e.target.value)} placeholder="e.g. 30" required disabled={Boolean(notAvailable)} />
                </Field>
                <Field label="Estimated servings" htmlFor="servings" hint="Optional. Leave blank if unknown; about 2 servings per kg is a common estimate.">
                  <input id="servings" type="number" min="1" step="1" className="input" value={form.servings} onChange={(e) => update('servings', e.target.value)} placeholder="e.g. 60" disabled={Boolean(notAvailable)} />
                </Field>
                <Field label="Allergens" htmlFor="allergens" hint="e.g. gluten, dairy, nuts, eggs, sesame. Write “None known” if none.">
                  <input id="allergens" className="input" value={form.allergens} onChange={(e) => update('allergens', e.target.value)} maxLength={255} placeholder="e.g. Gluten, dairy, eggs" disabled={Boolean(notAvailable)} />
                </Field>
              </div>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="text-xl font-semibold text-forest-950">Storage, handling & time window</h2>
            <p className="mt-1 text-sm text-stone-500">FoodBridge uses these fields for matching, storage checks, and FoodCycle screening. They never replace human inspection.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Storage type" htmlFor="storage" required>
                <select id="storage" className="select" value={form.storage_type} onChange={(e) => update('storage_type', e.target.value as StorageType)} disabled={Boolean(notAvailable)}>
                  <option value="ambient">Ambient — cool, dry place</option>
                  <option value="refrigerated">Refrigerated</option>
                  <option value="frozen">Frozen</option>
                </select>
              </Field>
              <Field label="Package condition" htmlFor="package" required>
                <select id="package" className="select" value={form.package_condition} onChange={(e) => update('package_condition', e.target.value)} disabled={editing || Boolean(notAvailable)}>
                  <option value="sealed">Sealed and intact</option>
                  <option value="opened">Opened but protected</option>
                  <option value="damaged">Damaged packaging</option>
                </select>
              </Field>
              <Field label="Prepared at (NPT)" htmlFor="prepared" required>
                <input id="prepared" type="datetime-local" className="input" value={form.prepared_at} onChange={(e) => update('prepared_at', e.target.value)} required disabled={editing || Boolean(notAvailable)} />
                {editing && <p className="mt-1.5 text-xs text-stone-500">Preparation time is fixed after publishing.</p>}
              </Field>
              <Field label="Safe collection deadline (NPT)" htmlFor="deadline" required hint="When the food should no longer be offered for donation.">
                <input id="deadline" type="datetime-local" className="input" value={form.safe_deadline} onChange={(e) => update('safe_deadline', e.target.value)} required disabled={Boolean(notAvailable)} />
              </Field>
              <Field label="Handling notes" htmlFor="handling" className="sm:col-span-2" hint="Temperature, stacking, separation of allergens, or anything volunteers must know.">
                <textarea id="handling" className="textarea min-h-[76px]" value={form.handling_notes} onChange={(e) => update('handling_notes', e.target.value)} maxLength={1000} placeholder="e.g. Keep refrigerated until handover. Boxes are stacked by type." disabled={Boolean(notAvailable)} />
              </Field>
            </div>

            {windowHours !== null && windowHours > 0 && (
              <div className={clsx('mt-5 flex items-start gap-3 rounded-xl border p-4 text-sm leading-relaxed', timeSensitive ? 'border-clay-500/25 bg-clay-50 text-clay-600' : 'border-forest-900/10 bg-forest-50 text-forest-800')}>
                {timeSensitive ? <CalendarClock className="mt-0.5 h-5 w-5 shrink-0" /> : <Sparkles className="mt-0.5 h-5 w-5 shrink-0" />}
                <div>
                  <p className="font-bold">{timeSensitive ? 'This will be flagged as time-sensitive' : 'Collection window'}</p>
                  <p className="mt-0.5 text-xs leading-relaxed opacity-90">
                    {timeSensitive
                      ? `${CATEGORY_LABELS[form.category]} with a ${windowHours < 1 ? 'very short' : `${Math.round(windowHours * 10) / 10} hour`} collection window. WasteWise prioritises urgent deadlines when matching and routing.`
                      : `You are giving recipients about ${Math.round(windowHours)} hours to request and arrange collection.`}
                    {['refrigerated', 'frozen'].includes(form.storage_type) && ' Cold storage will be required for recipients and noted for volunteers.'}
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-forest-700" />
              <h2 className="text-xl font-semibold text-forest-950">Pickup location</h2>
            </div>
            {editing ? (
              <div className="mt-4 rounded-xl bg-forest-50 px-4 py-3 text-sm text-forest-900">
                <p className="font-semibold">{form.pickup_address}</p>
                <p className="mt-0.5 text-xs text-stone-500">{form.pickup_area}, {form.pickup_area === 'Patan' ? 'Lalitpur' : 'Kathmandu'}</p>
                <p className="mt-2 text-xs text-stone-500">Pickup location cannot be changed after publishing. You can still update pickup instructions below.</p>
              </div>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field label="Pickup area" htmlFor="area" required>
                  <select id="area" className="select" value={form.area || form.pickup_area} onChange={(e) => selectArea(e.target.value)}>
                    {form.area === '' && <option value={form.pickup_area}>{form.pickup_area}</option>}
                    {AREAS.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                  </select>
                  <p className="mt-1.5 text-xs text-stone-500">Used to place the listing accurately on ShareShelf.</p>
                </Field>
                <Field label="Full pickup address" htmlFor="address" required>
                  <input id="address" className="input" value={form.pickup_address} onChange={(e) => update('pickup_address', e.target.value)} maxLength={255} required />
                </Field>
              </div>
            )}
            <Field label="Pickup instructions" htmlFor="instructions" className="mt-4" hint="Where should the volunteer go? Who should they ask for?">
              <textarea id="instructions" className="textarea min-h-[76px]" value={form.pickup_instructions} onChange={(e) => update('pickup_instructions', e.target.value)} maxLength={1000} placeholder="e.g. Ask for the surplus counter at the side entrance." disabled={Boolean(notAvailable)} />
            </Field>
          </section>
        </div>

        <div className="xl:col-span-4">
          <div className="sticky top-24 space-y-4">
            <section className="rounded-2xl bg-forest-950 p-5 text-cream shadow-card sm:p-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-forest-300">Before you publish</p>
              <h2 className="mt-1 font-display text-xl font-semibold">What happens next</h2>
              <ol className="mt-4 space-y-3 text-xs leading-relaxed text-forest-100/75">
                {[
                  'Matching scores every verified recipient NGO on category, distance, capacity, deadline and cold storage.',
                  'Recipients can request the quantity they can safely accept. You approve one request.',
                  'RouteRescue assigns a volunteer and plans the collection route against your deadline.',
                  'Food is only counted as rescued after the recipient confirms receipt.',
                ].map((text, index) => (
                  <li key={text} className="flex gap-3">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-cream">{index + 1}</span>
                    {text}
                  </li>
                ))}
              </ol>
              <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.05] p-3.5 text-[11px] leading-relaxed text-forest-100/70">
                {['refrigerated', 'frozen'].includes(form.storage_type) && <p className="mb-2 flex items-center gap-1.5 font-semibold text-forest-100"><Snowflake className="h-3.5 w-3.5" /> Recipients must have cold storage to request this listing.</p>}
                {Number(form.quantity_kg) > 0 ? (
                  <p>You are listing <strong className="text-cream">{kg(Number(form.quantity_kg))}</strong>{form.servings ? ` (≈ ${Number(form.servings).toLocaleString('en-IN')} servings)` : ''}. Nothing is counted as rescued until receipt is confirmed.</p>
                ) : (
                  <p>Enter a quantity to see a summary here.</p>
                )}
              </div>
            </section>

            <section className="card p-5">
              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-stone-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" />
                <p>By publishing you confirm the food was stored as described and is being offered in good faith. Recipients and volunteers still inspect it before acceptance — FoodBridge does not certify food safety.</p>
              </div>
              <button type="submit" disabled={submitting || Boolean(notAvailable)} className="btn-primary btn-lg mt-4 w-full">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <Save className="h-4 w-4" /> : <PackagePlus className="h-4 w-4" />}
                {submitting ? 'Saving…' : editing ? 'Save changes' : 'Publish surplus listing'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
              <Link to={editing ? `/listings/${id}` : '/listings'} className="btn-ghost mt-2 w-full">Cancel</Link>
            </section>
          </div>
        </div>
      </form>
    </div>
  )
}
