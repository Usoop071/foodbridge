import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Building2,
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  MapPin,
  Save,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Truck,
  UserRound,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { AREAS, CATEGORY_LABELS, CATEGORY_OPTIONS, ROLE_LABELS } from '../lib/constants'
import { errorMessage, formatDateTime, kg } from '../lib/format'
import type { FoodCategory, Profile } from '../types'
import { useToast } from '../components/Toast'
import { Avatar, ErrorState, Field, InlineAlert, PageHeader, SkeletonRows } from '../components/ui'

const ORG_STATUS_STYLES: Record<string, string> = {
  verified: 'bg-forest-100 text-forest-800 border-forest-200',
  pending: 'bg-amber-50 text-amber-600 border-amber-100',
  rejected: 'bg-red-50 text-red-700 border-red-100',
  suspended: 'bg-stone-800 text-stone-100 border-stone-800',
}

const VEHICLES = ['bicycle', 'motorcycle', 'scooter', 'car', 'van', 'on_foot']

export default function Settings() {
  const { user, refreshUser } = useAuth()
  const toast = useToast()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Common fields
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  // Organization fields
  const [description, setDescription] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [address, setAddress] = useState('')
  const [area, setArea] = useState('')
  const [operatingHours, setOperatingHours] = useState('')
  const [pickupInstructions, setPickupInstructions] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [storageCapacity, setStorageCapacity] = useState('')
  const [hasRefrigeration, setHasRefrigeration] = useState(false)
  const [refrigerationCapacity, setRefrigerationCapacity] = useState('')
  // Volunteer fields
  const [vehicleType, setVehicleType] = useState('motorcycle')
  const [maxCapacity, setMaxCapacity] = useState('')
  const [serviceAreas, setServiceAreas] = useState<string[]>([])
  const [baseLatitude, setBaseLatitude] = useState('')
  const [baseLongitude, setBaseLongitude] = useState('')
  const [isAvailable, setIsAvailable] = useState(true)

  const [profileError, setProfileError] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  // Password fields
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  const applyProfile = useCallback((data: Profile) => {
    setProfile(data)
    setFullName(data.user.full_name)
    setPhone(data.user.phone ?? '')
    const org = data.organization
    if (org) {
      setDescription(org.description ?? '')
      setContactPhone(org.contact_phone ?? '')
      setAddress(org.address)
      setArea(org.area)
      if (org.org_type === 'business') {
        const dp = org.donor_profile
        setOperatingHours(dp?.operating_hours ?? '')
        setPickupInstructions(dp?.pickup_instructions ?? '')
        setCategories(dp?.food_categories ?? [])
      } else {
        const rp = org.recipient_profile
        setOperatingHours(rp?.operating_hours ?? '')
        setCategories(rp?.accepted_categories ?? [])
        setStorageCapacity(rp ? String(rp.storage_capacity_kg) : '')
        setHasRefrigeration(Boolean(rp?.has_refrigeration))
        setRefrigerationCapacity(rp ? String(rp.refrigeration_capacity_kg) : '')
      }
    }
    const vp = data.volunteer_profile
    if (vp) {
      setVehicleType(vp.vehicle_type)
      setMaxCapacity(String(vp.max_capacity_kg))
      setServiceAreas(vp.service_areas ?? [])
      setBaseLatitude(String(vp.base_latitude))
      setBaseLongitude(String(vp.base_longitude))
      setIsAvailable(vp.is_available)
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      applyProfile(await api<Profile>('/profile'))
    } catch (err) {
      setLoadError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [applyProfile])

  useEffect(() => {
    load()
  }, [load])

  const role = user?.role
  const org = profile?.organization
  const isDonor = role === 'donor'
  const isRecipient = role === 'recipient'
  const isVolunteer = role === 'volunteer'
  const isOrgRole = isDonor || isRecipient

  function toggleCategory(value: string) {
    setCategories((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]))
  }

  function toggleServiceArea(value: string) {
    setServiceAreas((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]))
  }

  const saveBlocker = useMemo(() => {
    if (profileError) return profileError
    return ''
  }, [profileError])

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    setProfileError('')
    if (fullName.trim().length < 2) {
      setProfileError('Enter your full name (at least 2 characters).')
      return
    }
    const payload: Record<string, unknown> = {
      full_name: fullName.trim(),
      phone: phone.trim() || null,
    }
    if (isOrgRole && org) {
      if (address.trim().length < 5) {
        setProfileError('Enter the organization’s full address (at least 5 characters).')
        return
      }
      payload.description = description.trim() || null
      payload.contact_phone = contactPhone.trim() || null
      payload.address = address.trim()
      payload.area = area
      payload.operating_hours = operatingHours.trim() || null
      if (categories.length === 0) {
        setProfileError(isDonor ? 'Select at least one food category your business shares.' : 'Select at least one food category your organization accepts.')
        return
      }
      if (isDonor) {
        payload.food_categories = categories
        payload.pickup_instructions = pickupInstructions.trim() || null
      } else {
        payload.accepted_categories = categories
        const cap = Number(storageCapacity)
        if (!(cap > 0)) {
          setProfileError('Storage capacity must be greater than zero kilograms.')
          return
        }
        payload.storage_capacity_kg = cap
        payload.has_refrigeration = hasRefrigeration
        const cold = Number(refrigerationCapacity || 0)
        if (cold < 0 || Number.isNaN(cold)) {
          setProfileError('Refrigeration capacity cannot be negative.')
          return
        }
        if (hasRefrigeration && cold <= 0) {
          setProfileError('Enter the cold-storage capacity, or turn off “has refrigeration”.')
          return
        }
        payload.refrigeration_capacity_kg = hasRefrigeration ? cold : 0
      }
    }
    if (isVolunteer) {
      if (!vehicleType) {
        setProfileError('Choose your vehicle type.')
        return
      }
      const cap = Number(maxCapacity)
      if (!(cap > 0)) {
        setProfileError('Maximum carrying capacity must be greater than zero kilograms.')
        return
      }
      const lat = Number(baseLatitude)
      const lng = Number(baseLongitude)
      if (Number.isNaN(lat) || lat < -90 || lat > 90 || Number.isNaN(lng) || lng < -180 || lng > 180) {
        setProfileError('Enter a valid base latitude (-90 to 90) and longitude (-180 to 180), or pick a Kathmandu area above.')
        return
      }
      if (serviceAreas.length === 0) {
        setProfileError('Select at least one area you can collect from.')
        return
      }
      payload.vehicle_type = vehicleType
      payload.max_capacity_kg = cap
      payload.service_areas = serviceAreas
      payload.base_latitude = lat
      payload.base_longitude = lng
      payload.is_available = isAvailable
    }

    setSavingProfile(true)
    try {
      const updated = await api<Profile>('/profile', { method: 'PUT', body: payload })
      applyProfile(updated)
      await refreshUser()
      toast.success('Profile saved. Matching and routing will use your updated details.')
    } catch (err) {
      setProfileError(errorMessage(err))
    } finally {
      setSavingProfile(false)
    }
  }

  function pickVolunteerArea(name: string) {
    const found = AREAS.find((item) => item.name === name)
    if (!found) return
    setBaseLatitude(String(found.latitude))
    setBaseLongitude(String(found.longitude))
    setServiceAreas((current) => (current.includes(name) ? current : [...current, name]))
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault()
    setPasswordError('')
    if (!currentPassword || !newPassword) {
      setPasswordError('Enter your current password and a new password.')
      return
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPasswordError('New password must be at least 8 characters and include a letter and a number.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The new password and confirmation do not match.')
      return
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password.')
      return
    }
    setSavingPassword(true)
    try {
      const result = await api<{ message: string }>('/profile/password', { method: 'POST', body: { current_password: currentPassword, new_password: newPassword } })
      toast.success(result.message)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setPasswordError(errorMessage(err))
    } finally {
      setSavingPassword(false)
    }
  }

  if (loading) {
    return (
      <div>
        <PageHeader eyebrow="Account" title="Profile & settings" />
        <SkeletonRows rows={4} />
      </div>
    )
  }
  if (loadError || !profile) {
    return (
      <div>
        <PageHeader eyebrow="Account" title="Profile & settings" />
        <div className="card"><ErrorState message={loadError || 'Profile could not be loaded'} onRetry={load} /></div>
      </div>
    )
  }

  const status = org?.verification_status
  const verified = status === 'verified'

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Profile & settings"
        description="Keep your contact, organization, and availability details accurate. Matching, storage checks, and routing use these fields immediately after saving."
      />

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          {/* Identity */}
          <form onSubmit={saveProfile} noValidate>
            <section className="card p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <UserRound className="h-5 w-5 text-forest-700" />
                <h2 className="text-xl font-semibold text-forest-950">Your account</h2>
              </div>
              <div className="mt-5 flex items-center gap-4 rounded-xl bg-forest-50 px-4 py-3.5">
                <Avatar name={fullName || user?.full_name} className="h-12 w-12 text-sm" />
                <div className="min-w-0">
                  <p className="truncate font-bold text-forest-950">{user?.full_name}</p>
                  <p className="truncate text-xs text-stone-500">{profile.user.email} · {role ? ROLE_LABELS[role] : ''}</p>
                </div>
                {profile.user.is_active && <span className="badge ml-auto shrink-0 border-forest-200 bg-forest-100 text-forest-800"><CheckCircle2 className="h-3 w-3" /> Active</span>}
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="set-name" required>
                  <input id="set-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} required />
                </Field>
                <Field label="Phone" htmlFor="set-phone" hint="Used by donors, recipients, or dispatchers when coordinating a handover.">
                  <input id="set-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="+977 …" />
                </Field>
                <Field label="Email" htmlFor="set-email" hint="Email is your sign-in identifier and cannot be changed here.">
                  <input id="set-email" className="input bg-forest-50/60" value={profile.user.email} disabled readOnly />
                </Field>
                <Field label="Account created" htmlFor="set-created">
                  <input id="set-created" className="input bg-forest-50/60" value={formatDateTime(profile.user.created_at, false)} disabled readOnly />
                </Field>
              </div>
            </section>

            {/* Organization profile */}
            {isOrgRole && org && (
              <section className="card mt-6 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-forest-700" />
                  <h2 className="text-xl font-semibold text-forest-950">{isDonor ? 'Donor organization' : 'Recipient organization'}</h2>
                </div>
                <p className="mt-1 text-sm text-stone-500">These details appear on your listings and in matching. Organization name and registered map location are fixed; contact the platform team to change them.</p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field label="Organization name" htmlFor="set-org-name">
                    <input id="set-org-name" className="input bg-forest-50/60" value={org.name} disabled readOnly />
                  </Field>
                  <Field label="Registered map location" htmlFor="set-org-loc">
                    <input id="set-org-loc" className="input bg-forest-50/60" value={`${org.latitude.toFixed(4)}, ${org.longitude.toFixed(4)}`} disabled readOnly />
                  </Field>
                  <Field label="Area" htmlFor="set-area" required hint="Neighborhood used for matching and map labels. Changing it does not move your registered map coordinates.">
                    <select id="set-area" className="select" value={area} onChange={(e) => setArea(e.target.value)}>
                      {!AREAS.some((item) => item.name === area) && area && <option value={area}>{area}</option>}
                      {AREAS.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Contact phone" htmlFor="set-contact-phone" hint="Shown to matched organizations and volunteers.">
                    <input id="set-contact-phone" className="input" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} maxLength={30} placeholder="+977 …" />
                  </Field>
                  <Field label="Full address" htmlFor="set-address" required className="sm:col-span-2">
                    <input id="set-address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={255} required />
                  </Field>
                  <Field label="Description" htmlFor="set-description" className="sm:col-span-2" hint="Tell the network who you are and what kind of food or programme you support.">
                    <textarea id="set-description" className="textarea min-h-[80px]" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
                  </Field>
                  <Field label="Operating hours" htmlFor="set-hours" hint="e.g. Sun–Fri, 7:00 AM – 7:00 PM.">
                    <input id="set-hours" className="input" value={operatingHours} onChange={(e) => setOperatingHours(e.target.value)} maxLength={120} />
                  </Field>
                  {isDonor && (
                    <Field label="Default pickup instructions" htmlFor="set-pickup" hint="Pre-fills new listings; you can edit each listing separately.">
                      <input id="set-pickup" className="input" value={pickupInstructions} onChange={(e) => setPickupInstructions(e.target.value)} maxLength={1000} placeholder="Where volunteers should go and who to ask for" />
                    </Field>
                  )}
                </div>

                <div className="mt-5">
                  <p className="label">{isDonor ? 'Food categories your business shares' : 'Food categories your organization accepts'} <span className="text-clay-600">*</span></p>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORY_OPTIONS.map(([value, label]) => {
                      const active = categories.includes(value)
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => toggleCategory(value)}
                          aria-pressed={active}
                          className={clsx('inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition', active ? 'border-forest-800 bg-forest-800 text-cream' : 'border-forest-900/12 bg-white text-stone-600 hover:border-forest-900/30')}
                        >
                          {active && <Check className="h-3.5 w-3.5" />} {label}
                        </button>
                      )
                    })}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-stone-500">{isDonor ? 'Used by FoodBridge to promote your listings to compatible recipient NGOs.' : 'Matching only ranks listings in these categories as compatible with your organization.'}</p>
                </div>

                {isRecipient && (
                  <div className="mt-5 rounded-2xl border border-forest-900/10 bg-forest-50/50 p-4 sm:p-5">
                    <div className="flex items-center gap-2">
                      <Snowflake className="h-4 w-4 text-sky-700" />
                      <h3 className="text-sm font-bold text-forest-950">Storage capacity</h3>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-stone-500">FoodBridge reserves approved, in-progress donations against this capacity. A request that would exceed free storage is rejected by the server.</p>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Field label="Total storage capacity (kg)" htmlFor="set-storage" required>
                        <input id="set-storage" type="number" min="0.1" step="0.1" className="input" value={storageCapacity} onChange={(e) => setStorageCapacity(e.target.value)} required />
                      </Field>
                      <Field label="Cold-storage capacity (kg)" htmlFor="set-cold" required={hasRefrigeration}>
                        <input id="set-cold" type="number" min="0" step="0.1" className="input" value={refrigerationCapacity} onChange={(e) => setRefrigerationCapacity(e.target.value)} disabled={!hasRefrigeration} required={hasRefrigeration} />
                      </Field>
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-forest-900/10 bg-white px-4 py-3 sm:col-span-2">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest-800" checked={hasRefrigeration} onChange={(e) => { setHasRefrigeration(e.target.checked); if (!e.target.checked) setRefrigerationCapacity('0') }} />
                        <span>
                          <span className="block text-sm font-bold text-forest-950">We have working cold storage</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">Required to request refrigerated or frozen listings. Cold capacity must be at least the quantity of an approved cold listing; total storage must cover all in-progress approved donations.</span>
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Volunteer profile */}
            {isVolunteer && profile.volunteer_profile && (
              <section className="card mt-6 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <Truck className="h-5 w-5 text-forest-700" />
                  <h2 className="text-xl font-semibold text-forest-950">Volunteer availability & capacity</h2>
                </div>
                <p className="mt-1 text-sm text-stone-500">RouteRescue only assigns available volunteers whose carrying capacity covers the pickup. Keep this current when your availability changes.</p>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field label="Vehicle type" htmlFor="set-vehicle" required>
                    <select id="set-vehicle" className="select" value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
                      {!VEHICLES.includes(vehicleType) && <option value={vehicleType}>{vehicleType}</option>}
                      {VEHICLES.map((item) => <option key={item} value={item}>{item === 'on_foot' ? 'On foot' : item[0].toUpperCase() + item.slice(1)}</option>)}
                    </select>
                  </Field>
                  <Field label="Maximum carrying capacity (kg)" htmlFor="set-capacity" required hint="Largest single pickup you can transport safely.">
                    <input id="set-capacity" type="number" min="0.1" step="0.1" className="input" value={maxCapacity} onChange={(e) => setMaxCapacity(e.target.value)} required />
                  </Field>
                  <div className="sm:col-span-2">
                    <label className={clsx('flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3.5 transition', isAvailable ? 'border-forest-600/30 bg-forest-50' : 'border-forest-900/10 bg-white')}>
                      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest-800" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} />
                      <span>
                        <span className="block text-sm font-bold text-forest-950">{isAvailable ? 'Available for collection assignments' : 'Not available right now'}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">When unavailable, RouteRescue will not auto-assign you pickups and you will not appear as an eligible manual choice. Existing assignments are not cancelled automatically.</span>
                      </span>
                    </label>
                  </div>
                  <Field label="Base latitude" htmlFor="set-lat" required hint="Used to rank volunteers by distance to the pickup.">
                    <input id="set-lat" type="number" step="0.0001" min="-90" max="90" className="input" value={baseLatitude} onChange={(e) => setBaseLatitude(e.target.value)} required />
                  </Field>
                  <Field label="Base longitude" htmlFor="set-lng" required>
                    <input id="set-lng" type="number" step="0.0001" min="-180" max="180" className="input" value={baseLongitude} onChange={(e) => setBaseLongitude(e.target.value)} required />
                  </Field>
                  <div className="sm:col-span-2">
                    <p className="label">Set base from a Kathmandu area</p>
                    <div className="flex flex-wrap gap-2">
                      {AREAS.map((item) => (
                        <button key={item.name} type="button" onClick={() => pickVolunteerArea(item.name)} className={clsx('inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition', serviceAreas.includes(item.name) ? 'border-forest-800 bg-forest-50 text-forest-900' : 'border-forest-900/10 bg-white text-stone-600 hover:border-forest-900/30')}>
                          <MapPin className="h-3.5 w-3.5" /> {item.name}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-xs text-stone-500">Clicking an area sets your base coordinates to that neighborhood and adds it to your service areas. You can fine-tune coordinates above.</p>
                  </div>
                </div>
                <div className="mt-5">
                  <p className="label">Areas you can collect from <span className="text-clay-600">*</span></p>
                  <div className="flex flex-wrap gap-2">
                    {AREAS.map((item) => {
                      const active = serviceAreas.includes(item.name)
                      return (
                        <button key={item.name} type="button" onClick={() => toggleServiceArea(item.name)} aria-pressed={active} className={clsx('inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition', active ? 'border-forest-800 bg-forest-800 text-cream' : 'border-forest-900/12 bg-white text-stone-600 hover:border-forest-900/30')}>
                          {active && <Check className="h-3.5 w-3.5" />} {item.name}
                        </button>
                      )
                    })}
                  </div>
                  {serviceAreas.filter((name) => !AREAS.some((item) => item.name === name)).map((name) => (
                    <button key={name} type="button" onClick={() => toggleServiceArea(name)} className="mt-2 mr-2 inline-flex items-center gap-1.5 rounded-xl border border-forest-800 bg-forest-800 px-3.5 py-2 text-xs font-bold text-cream">
                      {name} <X className="h-3.5 w-3.5" />
                    </button>
                  ))}
                  <p className="mt-2 text-xs leading-relaxed text-stone-500">RouteRescue prefers volunteers whose service areas include the pickup area, but remains a single-vehicle planner — it does not coordinate multiple volunteers.</p>
                </div>
              </section>
            )}

            {saveBlocker && <InlineAlert tone="danger" className="mt-5">{saveBlocker}</InlineAlert>}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => { applyProfile(profile); setProfileError('') }} disabled={savingProfile} className="btn-secondary">Discard changes</button>
              <button type="submit" disabled={savingProfile} className="btn-primary">
                {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {savingProfile ? 'Saving…' : 'Save profile'}
              </button>
            </div>
          </form>

          {/* Password */}
          <form onSubmit={changePassword} className="card mt-6 p-5 sm:p-6" noValidate>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-forest-700" />
                  <h2 className="text-xl font-semibold text-forest-950">Change password</h2>
                </div>
                <p className="mt-1 text-sm text-stone-500">Use at least 8 characters with a letter and a number. Demo accounts share a public password, so change it if you create a real account.</p>
              </div>
              <button type="button" onClick={() => setShowPasswords((v) => !v)} className="btn-ghost btn-sm shrink-0" aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}>
                {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {showPasswords ? 'Hide' : 'Show'}
              </button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <Field label="Current password" htmlFor="set-current" required>
                <input id="set-current" type={showPasswords ? 'text' : 'password'} className="input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
              </Field>
              <Field label="New password" htmlFor="set-new" required>
                <input id="set-new" type={showPasswords ? 'text' : 'password'} className="input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
              </Field>
              <Field label="Confirm new password" htmlFor="set-confirm" required>
                <input id="set-confirm" type={showPasswords ? 'text' : 'password'} className="input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
              </Field>
            </div>
            {passwordError && <InlineAlert tone="danger" className="mt-4">{passwordError}</InlineAlert>}
            <div className="mt-5 flex justify-end">
              <button type="submit" disabled={savingPassword} className="btn-primary">
                {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} {savingPassword ? 'Updating…' : 'Update password'}
              </button>
            </div>
          </form>
        </div>

        {/* Sidebar */}
        <div className="space-y-6 xl:col-span-4">
          {isOrgRole && org && (
            <section className="card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">Verification</p>
                  <h2 className="mt-1 text-lg font-semibold text-forest-950">{org.name}</h2>
                </div>
                <span className={clsx('badge shrink-0', ORG_STATUS_STYLES[status ?? ''] ?? 'border-stone-200 bg-stone-100 text-stone-600')}>
                  {status === 'verified' ? <ShieldCheck className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                  {status === 'verified' ? 'Verified' : status === 'pending' ? 'Pending verification' : status ? status[0].toUpperCase() + status.slice(1) : 'Unknown'}
                </span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-stone-600">
                {verified
                  ? isDonor
                    ? 'Your organization is verified. You can publish surplus listings and receive donation requests.'
                    : 'Your organization is verified. You can request available food and confirm receipts when deliveries arrive.'
                  : status === 'pending'
                    ? `Your registration is in the administrator verification queue. ${isDonor ? 'Publishing listings' : 'Requesting donations'} unlocks once verified — you will receive a notification.`
                    : status === 'rejected'
                      ? `Your organization was not approved. ${isDonor ? 'Publishing listings' : 'Requesting donations'} is locked until an administrator verifies you.`
                      : 'Your organization is suspended. Publishing and requesting are locked until an administrator restores access.'}
              </p>
              {org.verification_note && (
                <div className="mt-3 rounded-xl bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-600">
                  <strong>Administrator note:</strong> {org.verification_note}
                </div>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-stone-500">Verification is a human administrative decision based on the details you provide. It is not a food-safety certification.</p>
              {org.is_demo && <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 text-[11px] leading-relaxed text-stone-600"><strong>Demo organization:</strong> this record is fictional seed data for the FoodBridge demonstration. It does not represent a real partnership.</p>}
            </section>
          )}

          {isVolunteer && profile.volunteer_profile && (
            <section className="card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">Dispatch status</p>
                  <h2 className="mt-1 text-lg font-semibold text-forest-950">{profile.volunteer_profile.is_available ? 'Available for pickups' : 'Currently unavailable'}</h2>
                </div>
                <span className={clsx('flex h-10 w-10 items-center justify-center rounded-xl', profile.volunteer_profile.is_available ? 'bg-forest-50 text-forest-700' : 'bg-stone-100 text-stone-500')}><Truck className="h-5 w-5" /></span>
              </div>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Vehicle</dt><dd className="font-semibold capitalize text-forest-950">{profile.volunteer_profile.vehicle_type.replace('_', ' ')}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Max load</dt><dd className="font-semibold text-forest-950">{kg(profile.volunteer_profile.max_capacity_kg, 0)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Service areas</dt><dd className="text-right font-semibold text-forest-950">{profile.volunteer_profile.service_areas.join(', ') || '—'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-stone-500">Base</dt><dd className="font-semibold text-forest-950">{profile.volunteer_profile.base_latitude.toFixed(4)}, {profile.volunteer_profile.base_longitude.toFixed(4)}</dd></div>
              </dl>
              <p className="mt-3 text-[11px] leading-relaxed text-stone-500">Saved details above update this summary. RouteRescue uses base distance, active load, and capacity for automatic assignment.</p>
            </section>
          )}

          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-2 text-forest-800">
              <Info className="h-4 w-4" />
              <p className="text-sm font-bold">Time zone & demo data</p>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-stone-600">All times are stored in UTC and displayed in Nepal Time (NPT, UTC+05:45). Seeded demo accounts are labelled where they appear and are separate from real account records.</p>
            <Link to={role === 'admin' ? '/admin' : role === 'recipient' ? '/discover' : role === 'volunteer' ? '/routes' : '/listings'} className="btn-secondary btn-sm mt-4">Back to workspace</Link>
          </section>
        </div>
      </div>
    </div>
  )
}
