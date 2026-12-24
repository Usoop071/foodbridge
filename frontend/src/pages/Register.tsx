import { useMemo, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Building2, Check, Eye, EyeOff, HeartHandshake, Loader2, Truck } from 'lucide-react'
import clsx from 'clsx'
import { Logo } from '../components/Logo'
import { useAuth, homeForRole } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { AREAS, CATEGORY_OPTIONS, FOOD_CATEGORIES } from '../lib/constants'
import { errorMessage } from '../lib/format'
import type { Role } from '../types'

type RegisterRole = 'donor' | 'recipient' | 'volunteer'

const ROLE_CARDS: { role: RegisterRole; title: string; text: string; icon: typeof Building2 }[] = [
  { role: 'donor', title: 'Food business', text: 'Restaurant, bakery, grocery, or kitchen with surplus to share.', icon: Building2 },
  { role: 'recipient', title: 'NGO / recipient', text: 'Community kitchen, shelter, or food bank that can receive food.', icon: HeartHandshake },
  { role: 'volunteer', title: 'Volunteer', text: 'Collect approved donations and deliver them to recipients.', icon: Truck },
]

export default function Register() {
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [role, setRole] = useState<RegisterRole>('donor')
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirm: '',
    organization_name: '',
    organization_description: '',
    business_type: 'bakery',
    address: '',
    area: 'Thamel',
    operating_hours: '',
    food_categories: ['bakery'] as string[],
    contact_person: '',
    accepted_categories: ['bakery', 'produce', 'grains', 'packaged'] as string[],
    storage_capacity_kg: '100',
    has_refrigeration: false,
    refrigeration_capacity_kg: '0',
    vehicle_type: 'motorbike',
    max_capacity_kg: '25',
    service_areas: ['Thamel', 'New Baneshwor', 'Patan'] as string[],
  })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const area = useMemo(() => AREAS.find((item) => item.name === form.area) ?? AREAS[0], [form.area])

  if (user) return <Navigate to={homeForRole(user.role)} replace />

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function toggleList(key: 'food_categories' | 'accepted_categories' | 'service_areas', value: string) {
    setForm((current) => {
      const list = current[key]
      return { ...current, [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] }
    })
  }

  function validate(): string {
    if (form.full_name.trim().length < 2) return 'Enter your full name.'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return 'Enter a valid email address.'
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) return 'Password must be at least 8 characters and include a letter and a number.'
    if (form.password !== form.confirm) return 'Passwords do not match.'
    if (role !== 'volunteer') {
      if (form.organization_name.trim().length < 2) return 'Enter your organization name.'
      if (form.address.trim().length < 5) return 'Enter your full street address.'
      if (role === 'donor' && form.food_categories.length === 0) return 'Select at least one surplus food category.'
      if (role === 'recipient') {
        if (form.accepted_categories.length === 0) return 'Select at least one accepted food category.'
        if (!(Number(form.storage_capacity_kg) > 0)) return 'Storage capacity must be greater than zero.'
        if (form.has_refrigeration && Number(form.refrigeration_capacity_kg) < 0) return 'Refrigeration capacity cannot be negative.'
      }
    } else {
      if (!(Number(form.max_capacity_kg) > 0)) return 'Carrying capacity must be greater than zero.'
      if (form.service_areas.length === 0) return 'Select at least one service area.'
    }
    return ''
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const problem = validate()
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    setSubmitting(true)
    const payload: Record<string, unknown> = {
      role,
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      password: form.password,
    }
    if (role !== 'volunteer') {
      Object.assign(payload, {
        organization_name: form.organization_name.trim(),
        organization_description: form.organization_description.trim() || null,
        address: form.address.trim(),
        area: area.name,
        city: area.name === 'Patan' ? 'Lalitpur' : 'Kathmandu',
        latitude: area.latitude,
        longitude: area.longitude,
        operating_hours: form.operating_hours.trim() || null,
      })
      if (role === 'donor') {
        Object.assign(payload, { business_type: form.business_type, food_categories: form.food_categories })
      } else {
        Object.assign(payload, {
          contact_person: form.contact_person.trim() || form.full_name.trim(),
          accepted_categories: form.accepted_categories,
          storage_capacity_kg: Number(form.storage_capacity_kg),
          has_refrigeration: form.has_refrigeration,
          refrigeration_capacity_kg: form.has_refrigeration ? Number(form.refrigeration_capacity_kg || 0) : 0,
        })
      }
    } else {
      Object.assign(payload, {
        vehicle_type: form.vehicle_type,
        max_capacity_kg: Number(form.max_capacity_kg),
        service_areas: form.service_areas,
        base_latitude: area.latitude,
        base_longitude: area.longitude,
      })
    }
    try {
      const created = await register(payload)
      toast.success(
        created.role === 'volunteer'
          ? 'Volunteer account created. Check collection runs for assignments.'
          : 'Account created. An administrator must verify your organization before you can transact.',
      )
      navigate(homeForRole(created.role), { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-cream">
      <header className="border-b border-forest-900/[0.07] bg-cream/90">
        <div className="container-page flex h-[74px] items-center justify-between">
          <Logo />
          <div className="flex items-center gap-2">
            <Link to="/" className="btn-ghost btn-sm hidden sm:inline-flex"><ArrowLeft className="h-4 w-4" /> Home</Link>
            <Link to="/login" className="btn-secondary btn-sm">Sign in</Link>
          </div>
        </div>
      </header>

      <main className="container-page py-10 sm:py-14">
        <div className="mx-auto max-w-3xl">
          <div className="mb-8 text-center">
            <p className="eyebrow mb-2">Join FoodBridge</p>
            <h1 className="text-balance text-4xl font-semibold text-forest-950 sm:text-5xl">Create your account</h1>
            <p className="mx-auto mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-stone-600">
              Choose how you’ll use the platform. Donor and NGO organizations are reviewed by an administrator before they can publish or request food.
            </p>
          </div>

          <div className="mb-6 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Account type">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon
              const selected = role === card.role
              return (
                <button
                  key={card.role}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setRole(card.role)
                    setError('')
                  }}
                  className={clsx(
                    'rounded-2xl border p-4 text-left transition',
                    selected ? 'border-forest-900 bg-forest-950 text-cream shadow-card' : 'border-forest-900/10 bg-paper text-forest-950 hover:border-forest-900/30',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className={clsx('flex h-9 w-9 items-center justify-center rounded-xl', selected ? 'bg-white/10 text-cream' : 'bg-forest-50 text-forest-800')}>
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    {selected && <Check className="h-4 w-4 text-forest-200" />}
                  </div>
                  <p className="mt-3 text-sm font-bold">{card.title}</p>
                  <p className={clsx('mt-1 text-xs leading-relaxed', selected ? 'text-forest-100/70' : 'text-stone-500')}>{card.text}</p>
                </button>
              )
            })}
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={onSubmit} className="card p-6 sm:p-8" noValidate>
            <SectionTitle title="Your account" />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-name" className="label">Full name <span className="text-clay-600">*</span></label>
                <input id="reg-name" className="input" value={form.full_name} onChange={(e) => update('full_name', e.target.value)} autoComplete="name" placeholder="e.g. Aarav Shrestha" required />
              </div>
              <div>
                <label htmlFor="reg-phone" className="label">Phone number</label>
                <input id="reg-phone" className="input" value={form.phone} onChange={(e) => update('phone', e.target.value)} autoComplete="tel" placeholder="98XXXXXXXX" />
              </div>
              <div>
                <label htmlFor="reg-email" className="label">Email address <span className="text-clay-600">*</span></label>
                <input id="reg-email" type="email" className="input" value={form.email} onChange={(e) => update('email', e.target.value)} autoComplete="email" placeholder="you@organisation.org" required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-password" className="label">Password <span className="text-clay-600">*</span></label>
                  <div className="relative">
                    <input id="reg-password" type={showPassword ? 'text' : 'password'} className="input pr-9" value={form.password} onChange={(e) => update('password', e.target.value)} autoComplete="new-password" placeholder="8+ chars" required />
                    <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-stone-500 hover:text-forest-900" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-confirm" className="label">Confirm <span className="text-clay-600">*</span></label>
                  <input id="reg-confirm" type={showPassword ? 'text' : 'password'} className="input" value={form.confirm} onChange={(e) => update('confirm', e.target.value)} autoComplete="new-password" placeholder="Repeat" required />
                </div>
              </div>
            </div>
            <p className="mt-2 text-xs text-stone-500">Use at least 8 characters with a letter and a number.</p>

            <div className="my-7 h-px bg-forest-900/[0.08]" />

            <AnimatePresence mode="wait">
              {role !== 'volunteer' ? (
                <motion.div key="org" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  <SectionTitle title={role === 'donor' ? 'Your food business' : 'Your organization'} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-org" className="label">Organization name <span className="text-clay-600">*</span></label>
                      <input id="reg-org" className="input" value={form.organization_name} onChange={(e) => update('organization_name', e.target.value)} placeholder={role === 'donor' ? 'e.g. Sunrise Bakery' : 'e.g. Hope Kitchen Nepal'} required />
                    </div>
                    {role === 'donor' ? (
                      <div>
                        <label htmlFor="reg-btype" className="label">Business type <span className="text-clay-600">*</span></label>
                        <select id="reg-btype" className="select" value={form.business_type} onChange={(e) => update('business_type', e.target.value)}>
                          <option value="bakery">Bakery</option>
                          <option value="restaurant">Restaurant / café</option>
                          <option value="grocery">Grocery store</option>
                          <option value="cloud_kitchen">Cloud kitchen / caterer</option>
                          <option value="other">Other food business</option>
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="reg-contact" className="label">Contact person</label>
                        <input id="reg-contact" className="input" value={form.contact_person} onChange={(e) => update('contact_person', e.target.value)} placeholder="Receiving coordinator" />
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <label htmlFor="reg-desc" className="label">Short description</label>
                      <textarea id="reg-desc" className="textarea min-h-[76px]" value={form.organization_description} onChange={(e) => update('organization_description', e.target.value)} placeholder={role === 'donor' ? 'What you make or sell, and what surplus neighbours can expect.' : 'Who you serve and how donated food is used.'} />
                    </div>
                    <div>
                      <label htmlFor="reg-area" className="label">Area <span className="text-clay-600">*</span></label>
                      <select id="reg-area" className="select" value={form.area} onChange={(e) => update('area', e.target.value)}>
                        {AREAS.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                      </select>
                      <p className="mt-1.5 text-xs text-stone-500">Used as your pickup or delivery location on the map.</p>
                    </div>
                    <div>
                      <label htmlFor="reg-hours" className="label">Operating hours</label>
                      <input id="reg-hours" className="input" value={form.operating_hours} onChange={(e) => update('operating_hours', e.target.value)} placeholder="e.g. 7:00 AM – 8:00 PM" />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="reg-address" className="label">Street address <span className="text-clay-600">*</span></label>
                      <input id="reg-address" className="input" value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="e.g. Paknajol Marg, Thamel, Kathmandu" required />
                    </div>
                  </div>

                  {role === 'donor' ? (
                    <div className="mt-5">
                      <p className="label">Surplus categories you typically have</p>
                      <CategoryPicker selected={form.food_categories} onToggle={(value) => toggleList('food_categories', value)} />
                      <p className="mt-1.5 text-xs text-stone-500">WasteWise uses these categories to structure your surplus forecasts.</p>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-5">
                      <div>
                        <p className="label">Accepted food categories <span className="text-clay-600">*</span></p>
                        <CategoryPicker selected={form.accepted_categories} onToggle={(value) => toggleList('accepted_categories', value)} />
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-storage" className="label">Storage capacity (kg) <span className="text-clay-600">*</span></label>
                          <input id="reg-storage" type="number" min={1} step="1" className="input" value={form.storage_capacity_kg} onChange={(e) => update('storage_capacity_kg', e.target.value)} required />
                          <p className="mt-1.5 text-xs text-stone-500">Matching reserves capacity for approved, in-progress donations.</p>
                        </div>
                        <div>
                          <label htmlFor="reg-cold" className="label">Refrigeration capacity (kg)</label>
                          <input id="reg-cold" type="number" min={0} step="1" className="input" value={form.refrigeration_capacity_kg} onChange={(e) => update('refrigeration_capacity_kg', e.target.value)} disabled={!form.has_refrigeration} />
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-forest-900/10 bg-forest-50/60 px-4 py-3">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest-800" checked={form.has_refrigeration} onChange={(e) => update('has_refrigeration', e.target.checked)} />
                        <span>
                          <span className="block text-sm font-semibold text-forest-950">We have working refrigeration</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">Required to request chilled or frozen listings such as dairy and prepared meals.</span>
                        </span>
                      </label>
                    </div>
                  )}
                  <div className="mt-6 rounded-xl border border-amber-500/20 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-600">
                    New organization accounts start as <strong>pending verification</strong>. An administrator reviews your details before you can {role === 'donor' ? 'publish listings' : 'request donations'}.
                  </div>
                </motion.div>
              ) : (
                <motion.div key="vol" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  <SectionTitle title="Your volunteering" />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-vehicle" className="label">Vehicle type <span className="text-clay-600">*</span></label>
                      <select id="reg-vehicle" className="select" value={form.vehicle_type} onChange={(e) => update('vehicle_type', e.target.value)}>
                        <option value="motorbike">Motorbike</option>
                        <option value="scooter">Scooter</option>
                        <option value="bicycle">Bicycle</option>
                        <option value="car">Car / van</option>
                        <option value="on_foot">On foot / cargo trolley</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="reg-cap" className="label">Maximum carrying capacity (kg) <span className="text-clay-600">*</span></label>
                      <input id="reg-cap" type="number" min={1} step="1" className="input" value={form.max_capacity_kg} onChange={(e) => update('max_capacity_kg', e.target.value)} required />
                    </div>
                    <div>
                      <label htmlFor="reg-base" className="label">Starting area for routes</label>
                      <select id="reg-base" className="select" value={form.area} onChange={(e) => update('area', e.target.value)}>
                        {AREAS.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                      </select>
                      <p className="mt-1.5 text-xs text-stone-500">RouteRescue starts each run from this area. You can change it in Settings.</p>
                    </div>
                  </div>
                  <div className="mt-5">
                    <p className="label">Areas you can serve <span className="text-clay-600">*</span></p>
                    <div className="flex flex-wrap gap-2">
                      {AREAS.map((item) => {
                        const active = form.service_areas.includes(item.name)
                        return (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => toggleList('service_areas', item.name)}
                            aria-pressed={active}
                            className={clsx('rounded-full border px-3.5 py-1.5 text-xs font-semibold transition', active ? 'border-forest-900 bg-forest-900 text-cream' : 'border-forest-900/15 bg-white text-stone-600 hover:border-forest-900/30')}
                          >
                            {item.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <div className="mt-6 rounded-xl border border-forest-900/10 bg-forest-50 px-4 py-3 text-xs leading-relaxed text-forest-800">
                    Volunteers can accept assignments immediately. RouteRescue assigns up to four active stops per volunteer and checks that your carrying capacity fits the pickup.
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-8 flex flex-col-reverse gap-3 border-t border-forest-900/[0.08] pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-stone-500">By creating an account you agree to handle food safely and follow applicable local requirements.</p>
              <button type="submit" disabled={submitting} className="btn-primary btn-lg shrink-0">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {submitting ? 'Creating account…' : 'Create account'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </form>

          <p className="mt-6 text-center text-sm text-stone-600">
            Already have an account? <Link to="/login" className="link">Sign in</Link>
          </p>
        </div>
      </main>
    </div>
  )
}

function SectionTitle({ title }: { title: string }) {
  return <h2 className="mb-4 text-xl font-semibold text-forest-950">{title}</h2>
}

function CategoryPicker({ selected, onToggle }: { selected: string[]; onToggle: (value: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {FOOD_CATEGORIES.map((category) => {
        const active = selected.includes(category)
        const label = CATEGORY_OPTIONS.find(([value]) => value === category)?.[1] ?? category
        return (
          <button
            key={category}
            type="button"
            onClick={() => onToggle(category)}
            aria-pressed={active}
            className={clsx('inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition', active ? 'border-forest-900 bg-forest-900 text-cream' : 'border-forest-900/15 bg-white text-stone-600 hover:border-forest-900/30')}
          >
            {active && <Check className="h-3 w-3" />} {label}
          </button>
        )
      })}
    </div>
  )
}
