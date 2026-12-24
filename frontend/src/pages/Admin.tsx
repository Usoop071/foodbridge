import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Flag,
  History,
  Inbox,
  Leaf,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { errorMessage, formatDateTime, kg, relativeTime, titleCase } from '../lib/format'
import { CATEGORY_LABELS, ROLE_LABELS } from '../lib/constants'
import type { AdminOverview, AuditEntry, Listing, Organization, Report, Role, User } from '../types'
import { CategoryIcon } from '../components/CategoryIcon'
import { DeadlinePill } from '../components/DeadlinePill'
import { useToast } from '../components/Toast'
import { Avatar, Badge, EmptyState, ErrorState, Field, InlineAlert, Modal, PageHeader, SkeletonRows, StatCard, Tabs } from '../components/ui'

const ADMIN_TABS = ['overview', 'verification', 'organizations', 'users', 'listings', 'reports', 'audit'] as const
type AdminTab = (typeof ADMIN_TABS)[number]

const ORG_STATUS_STYLES: Record<string, string> = {
  verified: 'bg-forest-100 text-forest-800 border-forest-200',
  pending: 'bg-amber-50 text-amber-600 border-amber-100',
  rejected: 'bg-red-50 text-red-700 border-red-100',
  suspended: 'bg-stone-800 text-stone-100 border-stone-800',
}
const ORG_STATUS_LABELS: Record<string, string> = {
  verified: 'Verified',
  pending: 'Pending verification',
  rejected: 'Rejected',
  suspended: 'Suspended',
}

function OrgStatusBadge({ status }: { status: string }) {
  return <span className={clsx('badge', ORG_STATUS_STYLES[status] ?? 'bg-stone-100 text-stone-600 border-stone-200')}>{ORG_STATUS_LABELS[status] ?? titleCase(status)}</span>
}

function orgSummary(org: Organization): string {
  if (org.org_type === 'business') {
    const dp = org.donor_profile
    if (!dp) return 'Donor profile not completed'
    const cats = (dp.food_categories ?? []).map((c) => CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS] ?? c).join(', ')
    return `${titleCase(dp.business_type || 'business')}${cats ? ` · shares ${cats}` : ''}${dp.operating_hours ? ` · ${dp.operating_hours}` : ''}`
  }
  const rp = org.recipient_profile
  if (!rp) return 'Recipient profile not completed'
  const cats = (rp.accepted_categories ?? []).map((c) => CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS] ?? c).join(', ')
  return `Accepts ${cats || '—'} · ${kg(rp.storage_capacity_kg)} storage${rp.has_refrigeration ? ` · cold ${kg(rp.refrigeration_capacity_kg)}` : ' · no cold storage'}`
}

function detailPairs(details: Record<string, unknown>): string {
  return Object.entries(details ?? {})
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${titleCase(key)}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(' · ')
}

export default function Admin() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab') || 'overview'
  const tab: AdminTab = (ADMIN_TABS as readonly string[]).includes(rawTab) ? (rawTab as AdminTab) : 'overview'

  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [orgs, setOrgs] = useState<Organization[] | null>(null)
  const [users, setUsers] = useState<User[] | null>(null)
  const [listings, setListings] = useState<Listing[] | null>(null)
  const [reports, setReports] = useState<Report[] | null>(null)
  const [audit, setAudit] = useState<AuditEntry[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [orgSearch, setOrgSearch] = useState('')
  const [orgStatus, setOrgStatus] = useState('all')
  const [userRole, setUserRole] = useState('all')
  const [userSearch, setUserSearch] = useState('')
  const [listingStatus, setListingStatus] = useState('active')
  const [listingSearch, setListingSearch] = useState('')
  const [reportFilter, setReportFilter] = useState('open')

  const [verifyTarget, setVerifyTarget] = useState<{ org: Organization; status: 'verified' | 'rejected' | 'suspended' } | null>(null)
  const [verifyNote, setVerifyNote] = useState('')
  const [withdrawTarget, setWithdrawTarget] = useState<Listing | null>(null)
  const [reportTarget, setReportTarget] = useState<Report | null>(null)
  const [reportAction, setReportAction] = useState<'resolve' | 'dismiss'>('resolve')
  const [reportNote, setReportNote] = useState('')
  const [reportWithdraw, setReportWithdraw] = useState(false)
  const [userTarget, setUserTarget] = useState<User | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  const load = useCallback(async (which: AdminTab, silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      if (which === 'overview') {
        setOverview(await api<AdminOverview>('/admin/overview'))
      } else if (which === 'verification' || which === 'organizations') {
        setOrgs(await api<Organization[]>('/admin/organizations'))
      } else if (which === 'users') {
        setUsers(await api<User[]>('/admin/users'))
      } else if (which === 'listings') {
        setListings(await api<Listing[]>('/admin/listings'))
      } else if (which === 'reports') {
        setReports(await api<Report[]>('/admin/reports'))
      } else if (which === 'audit') {
        setAudit(await api<AuditEntry[]>('/admin/audit-logs?limit=150'))
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(tab)
  }, [tab, load])

  function setTab(next: string) {
    const params = new URLSearchParams(searchParams)
    params.set('tab', next)
    setSearchParams(params)
  }

  function closeModals() {
    setVerifyTarget(null)
    setWithdrawTarget(null)
    setReportTarget(null)
    setUserTarget(null)
    setActionError('')
  }

  async function submitVerify() {
    if (!verifyTarget) return
    setBusy(true)
    setActionError('')
    try {
      const updated = await api<Organization>(`/admin/organizations/${verifyTarget.org.id}/verify`, {
        method: 'POST',
        body: { status: verifyTarget.status, note: verifyNote.trim() || null },
      })
      setOrgs((current) => current?.map((org) => (org.id === updated.id ? updated : org)) ?? current)
      toast.success(`${updated.name} is now marked ${verifyTarget.status}. The organization has been notified.`)
      closeModals()
      setVerifyNote('')
      load('overview', true).catch(() => undefined)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitWithdraw() {
    if (!withdrawTarget) return
    setBusy(true)
    setActionError('')
    try {
      const updated = await api<Listing>(`/admin/listings/${withdrawTarget.id}/withdraw`, { method: 'POST' })
      setListings((current) => current?.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) ?? current)
      toast.success('Listing withdrawn. Open requests and active assignments were closed and affected users notified.')
      closeModals()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitReport() {
    if (!reportTarget) return
    if (reportAction === 'resolve' && !reportNote.trim()) {
      setActionError('Add a short resolution note so the reporter and audit trail show what was decided.')
      return
    }
    setBusy(true)
    setActionError('')
    try {
      const updated = await api<Report>(`/admin/reports/${reportTarget.id}/resolve`, {
        method: 'POST',
        body: { action: reportAction, resolution_note: reportNote.trim() || null, withdraw_listing: reportAction === 'resolve' ? reportWithdraw : false },
      })
      setReports((current) => current?.map((item) => (item.id === updated.id ? updated : item)) ?? current)
      toast.success(reportAction === 'resolve' ? 'Report resolved and reporter notified.' : 'Report dismissed and reporter notified.')
      closeModals()
      setReportNote('')
      setReportWithdraw(false)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function toggleUser() {
    if (!userTarget) return
    setBusy(true)
    setActionError('')
    try {
      const updated = await api<User>(`/admin/users/${userTarget.id}/status`, { method: 'PATCH', body: { is_active: !userTarget.is_active } })
      setUsers((current) => current?.map((item) => (item.id === updated.id ? updated : item)) ?? current)
      toast.success(updated.is_active ? `${updated.full_name}'s account reactivated.` : `${updated.full_name}'s account deactivated.`)
      closeModals()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const filteredOrgs = useMemo(() => {
    let data = orgs ?? []
    if (tab === 'verification') data = data.filter((org) => org.verification_status === 'pending')
    else if (orgStatus !== 'all') data = data.filter((org) => org.verification_status === orgStatus)
    if (orgSearch.trim()) {
      const q = orgSearch.trim().toLowerCase()
      data = data.filter((org) => [org.name, org.area, org.contact_email, org.address, org.org_type].some((value) => (value ?? '').toLowerCase().includes(q)))
    }
    return data
  }, [orgs, tab, orgStatus, orgSearch])

  const filteredUsers = useMemo(() => {
    let data = users ?? []
    if (userRole !== 'all') data = data.filter((item) => item.role === userRole)
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase()
      data = data.filter((item) => item.full_name.toLowerCase().includes(q) || item.email.toLowerCase().includes(q) || (item.organization?.name ?? '').toLowerCase().includes(q))
    }
    return data
  }, [users, userRole, userSearch])

  const filteredListings = useMemo(() => {
    let data = listings ?? []
    if (listingStatus === 'active') data = data.filter((item) => ['available', 'reserved', 'assigned'].includes(item.status))
    else if (listingStatus !== 'all') data = data.filter((item) => item.status === listingStatus)
    if (listingSearch.trim()) {
      const q = listingSearch.trim().toLowerCase()
      data = data.filter((item) => item.title.toLowerCase().includes(q) || item.pickup_area.toLowerCase().includes(q) || item.organization.name.toLowerCase().includes(q))
    }
    return data
  }, [listings, listingStatus, listingSearch])

  const filteredReports = useMemo(() => {
    const data = reports ?? []
    return reportFilter === 'all' ? data : data.filter((report) => report.status === reportFilter)
  }, [reports, reportFilter])

  const pendingCount = (orgs ?? []).filter((org) => org.verification_status === 'pending').length
  const openReportsCount = (reports ?? []).filter((report) => report.status === 'open').length
  const activeListingsCount = (listings ?? []).filter((item) => ['available', 'reserved', 'assigned'].includes(item.status)).length

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'verification', label: 'Verification', count: tab === 'overview' ? overview?.pending_verifications : orgs ? pendingCount : undefined },
    { id: 'organizations', label: 'Organizations' },
    { id: 'users', label: 'Users' },
    { id: 'listings', label: 'Listings' },
    { id: 'reports', label: 'Reports', count: tab === 'overview' ? overview?.open_reports : reports ? openReportsCount : undefined },
    { id: 'audit', label: 'Audit log' },
  ]

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Platform operations"
        description="Verify organizations, moderate listings and reports, manage accounts, and follow every consequential action in the audit trail."
        actions={<button onClick={() => load(tab)} disabled={loading} className="btn-secondary"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>}
      />

      <div className="mb-6"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>

      {error && <ErrorState message={error} onRetry={() => load(tab)} className="card mb-6" />}

      {/* OVERVIEW */}
      {tab === 'overview' && !error && (
        loading && !overview ? (
          <div className="space-y-6"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-5"><div className="skeleton h-4 w-24" /><div className="skeleton mt-4 h-9 w-28" /></div>)}</div><SkeletonRows rows={4} /></div>
        ) : overview ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Pending verifications" icon={ShieldCheck} tone={overview.pending_verifications > 0 ? 'amber' : 'forest'} value={overview.pending_verifications} helper="Organizations waiting for a verification decision" />
              <StatCard label="Open reports" icon={Flag} tone={overview.open_reports > 0 ? 'clay' : 'plain'} value={overview.open_reports} helper="Safety, accuracy, or misuse reports needing review" />
              <StatCard label="Active listings" icon={ClipboardList} tone="plain" value={overview.active_listings} helper={`${overview.pending_requests} pending donation requests`} />
              <StatCard label="Confirmed distributed" icon={PackageCheck} tone="forest" value={kg(overview.completed_kg)} helper={`${overview.completed_donations} completed rescues with recipient-confirmed receipts`} />
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-12">
              <div className="space-y-6 xl:col-span-7">
                {overview.pending_verifications > 0 && (
                  <InlineAlert tone="warning">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex items-start gap-3">
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
                        <p><strong>{overview.pending_verifications} {overview.pending_verifications === 1 ? 'organization is' : 'organizations are'} awaiting verification.</strong> Donors cannot publish listings and NGOs cannot request donations until verified.</p>
                      </div>
                      <button onClick={() => setTab('verification')} className="btn-secondary btn-sm shrink-0">Review queue <ArrowRight className="h-3.5 w-3.5" /></button>
                    </div>
                  </InlineAlert>
                )}
                {overview.open_reports > 0 && (
                  <InlineAlert tone="danger">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex items-start gap-3">
                        <Flag className="mt-0.5 h-5 w-5 shrink-0" />
                        <p><strong>{overview.open_reports} open {overview.open_reports === 1 ? 'report needs' : 'reports need'} moderation.</strong> Review the listing details and decide whether to resolve, dismiss, or withdraw the listing.</p>
                      </div>
                      <button onClick={() => setTab('reports')} className="btn-secondary btn-sm shrink-0">Open reports <ArrowRight className="h-3.5 w-3.5" /></button>
                    </div>
                  </InlineAlert>
                )}

                <section className="card overflow-hidden">
                  <div className="border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                    <p className="eyebrow">Snapshot</p>
                    <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Platform at a glance</h2>
                  </div>
                  <div className="grid gap-6 p-5 sm:grid-cols-2 sm:p-6">
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500">People by role</h3>
                      <div className="mt-3 space-y-2">
                        {Object.entries(overview.users_by_role).map(([role, count]) => (
                          <div key={role} className="flex items-center justify-between text-sm">
                            <span className="text-stone-600">{ROLE_LABELS[role as Role] ?? titleCase(role)}</span>
                            <span className="font-bold text-forest-950">{count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500">Organizations by verification</h3>
                      <div className="mt-3 space-y-2">
                        {Object.entries(overview.organizations_by_status).map(([status, count]) => (
                          <div key={status} className="flex items-center justify-between gap-3 text-sm">
                            <span className="text-stone-600">{ORG_STATUS_LABELS[status] ?? titleCase(status)}</span>
                            <span className="font-bold text-forest-950">{count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500">Listings by status</h3>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {Object.entries(overview.listings_by_status).filter(([, count]) => count > 0).map(([status, count]) => (
                          <span key={status} className="inline-flex items-center gap-2 rounded-xl border border-forest-900/[0.08] bg-white px-3 py-2">
                            <Badge status={status} />
                            <span className="text-sm font-bold text-forest-950">{count}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                      <div className="rounded-xl bg-forest-50 px-4 py-3.5"><p className="font-display text-2xl font-semibold text-forest-950">{overview.active_routes}</p><p className="mt-0.5 text-xs text-stone-600">active collection routes</p></div>
                      <div className="rounded-xl bg-forest-50 px-4 py-3.5"><p className="font-display text-2xl font-semibold text-forest-950">{overview.pending_requests}</p><p className="mt-0.5 text-xs text-stone-600">pending donation requests</p></div>
                    </div>
                  </div>
                </section>
              </div>

              <div className="space-y-6 xl:col-span-5">
                <section className="card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-forest-900/[0.07] px-5 py-4">
                    <div>
                      <p className="eyebrow">Recent activity</p>
                      <h2 className="mt-0.5 text-lg font-semibold text-forest-950">Audit trail</h2>
                    </div>
                    <button onClick={() => setTab('audit')} className="btn-secondary btn-sm">View all <ArrowRight className="h-3.5 w-3.5" /></button>
                  </div>
                  {overview.recent_audit.length === 0 ? (
                    <EmptyState icon={History} title="No audit entries yet" />
                  ) : (
                    <div className="divide-y divide-forest-900/[0.06]">
                      {overview.recent_audit.map((entry) => (
                        <div key={entry.id} className="flex items-start gap-3 px-5 py-3">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-700"><Activity className="h-3.5 w-3.5" /></span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-forest-950">{titleCase(entry.action)}</p>
                            <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-stone-500">{entry.actor_name || 'System'} · {titleCase(entry.entity_type)} #{entry.entity_id ?? '—'}{Object.keys(entry.details ?? {}).length ? ` · ${detailPairs(entry.details)}` : ''}</p>
                          </div>
                          <span className="shrink-0 text-[10px] font-semibold text-stone-400">{relativeTime(entry.created_at)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                <section className="rounded-2xl bg-forest-950 p-5 text-cream sm:p-6">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-forest-300">Moderation principle</p>
                  <h2 className="mt-1 font-display text-xl font-semibold">Verify people, not just paperwork</h2>
                  <p className="mt-2 text-xs leading-relaxed text-forest-100/70">Verification is a human administrative decision. FoodBridge does not automatically verify organizations, certify food safety, or treat an unexpired deadline as proof that food is safe. Every verification, withdrawal, and report decision is recorded in the audit log.</p>
                </section>
              </div>
            </div>
          </>
        ) : null
      )}

      {/* VERIFICATION */}
      {tab === 'verification' && !error && (
        <>
          {loading && !orgs ? <SkeletonRows rows={4} /> : (
            <>
              <InlineAlert tone="info" className="mb-5">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
                  <p className="text-xs leading-relaxed">Review each organization’s contact details, area, and profile before deciding. Approving unlocks publishing for donors or requesting for recipient NGOs. The organization receives your note as a notification.</p>
                </div>
              </InlineAlert>
              {filteredOrgs.length === 0 ? (
                <div className="card"><EmptyState icon={CheckCircle2} title="Verification queue is clear" description="No organizations are waiting for review. New donor and recipient registrations will appear here." action={<button onClick={() => setTab('organizations')} className="btn-secondary">View all organizations</button>} /></div>
              ) : (
                <div className="grid gap-5 lg:grid-cols-2">
                  {filteredOrgs.map((org) => (
                    <article key={org.id} className="card overflow-hidden">
                      <div className="p-5 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className={clsx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', org.org_type === 'ngo' ? 'bg-clay-50 text-clay-600' : 'bg-forest-50 text-forest-700')}><Building2 className="h-5 w-5" /></span>
                            <div>
                              <h2 className="text-lg font-bold leading-tight text-forest-950">{org.name}</h2>
                              <p className="mt-0.5 text-xs text-stone-500">{org.org_type === 'ngo' ? 'Recipient NGO' : 'Food donor'} · {org.area}, {org.city}</p>
                            </div>
                          </div>
                          <OrgStatusBadge status={org.verification_status} />
                        </div>
                        <p className="mt-3 text-sm leading-relaxed text-stone-600">{org.description || 'No organization description was provided.'}</p>
                        <dl className="mt-4 grid gap-x-4 gap-y-2.5 text-xs sm:grid-cols-2">
                          <div><dt className="font-bold text-stone-500">Contact</dt><dd className="mt-0.5 text-forest-950">{org.contact_email}{org.contact_phone ? ` · ${org.contact_phone}` : ''}</dd></div>
                          <div><dt className="font-bold text-stone-500">Address</dt><dd className="mt-0.5 text-forest-950">{org.address}</dd></div>
                          <div className="sm:col-span-2"><dt className="font-bold text-stone-500">Profile</dt><dd className="mt-0.5 leading-relaxed text-forest-950">{orgSummary(org)}</dd></div>
                          <div><dt className="font-bold text-stone-500">Registered</dt><dd className="mt-0.5 text-forest-950">{formatDateTime(org.created_at, false)}</dd></div>
                          <div><dt className="font-bold text-stone-500">Coordinates</dt><dd className="mt-0.5 text-forest-950">{org.latitude.toFixed(4)}, {org.longitude.toFixed(4)}</dd></div>
                        </dl>
                        {org.verification_note && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-600"><strong>Previous note:</strong> {org.verification_note}</p>}
                      </div>
                      <div className="flex flex-wrap gap-2 border-t border-forest-900/[0.07] bg-forest-50/50 px-5 py-3.5 sm:px-6">
                        <button onClick={() => { setActionError(''); setVerifyNote(''); setVerifyTarget({ org, status: 'verified' }) }} className="btn-primary btn-sm"><UserCheck className="h-3.5 w-3.5" /> Verify organization</button>
                        <button onClick={() => { setActionError(''); setVerifyNote(''); setVerifyTarget({ org, status: 'rejected' }) }} className="btn-secondary btn-sm"><X className="h-3.5 w-3.5" /> Reject</button>
                        <button onClick={() => { setActionError(''); setVerifyNote(''); setVerifyTarget({ org, status: 'suspended' }) }} className="btn-ghost btn-sm text-stone-600">Suspend</button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ORGANIZATIONS */}
      {tab === 'organizations' && !error && (
        <>
          <div className="card mb-5 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input value={orgSearch} onChange={(e) => setOrgSearch(e.target.value)} className="input pl-9" placeholder="Search name, area, email, or address…" aria-label="Search organizations" />
              </div>
              <select value={orgStatus} onChange={(e) => setOrgStatus(e.target.value)} className="select sm:w-56" aria-label="Filter organizations by status">
                <option value="all">All verification statuses</option>
                <option value="pending">Pending verification</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
          {loading && !orgs ? <SkeletonRows rows={4} /> : filteredOrgs.length === 0 ? (
            <div className="card"><EmptyState icon={Building2} title="No organizations match these filters" description="Try a different status or clear the search." action={<button onClick={() => { setOrgStatus('all'); setOrgSearch('') }} className="btn-secondary">Clear filters</button>} /></div>
          ) : (
            <div className="card overflow-hidden">
              <div className="table-wrap">
                <table className="table-base">
                  <thead><tr><th>Organization</th><th>Type & area</th><th>Profile</th><th>Verification</th><th className="text-right">Action</th></tr></thead>
                  <tbody>
                    {filteredOrgs.map((org) => (
                      <tr key={org.id}>
                        <td>
                          <p className="font-bold text-forest-950">{org.name}</p>
                          <p className="mt-0.5 text-xs text-stone-500">{org.contact_email}</p>
                          {org.is_demo && <span className="mt-1 inline-block rounded-full bg-stone-100 px-2 py-0.5 text-[9px] font-bold text-stone-500">DEMO</span>}
                        </td>
                        <td><p className="font-semibold text-forest-900">{org.org_type === 'ngo' ? 'Recipient NGO' : 'Food donor'}</p><p className="mt-0.5 text-xs text-stone-500">{org.area}, {org.city}</p></td>
                        <td className="max-w-[280px]"><p className="text-xs leading-relaxed text-stone-600">{orgSummary(org)}</p></td>
                        <td>
                          <OrgStatusBadge status={org.verification_status} />
                          {org.verification_note && <p className="mt-1 max-w-[200px] text-[11px] leading-snug text-stone-500">{org.verification_note}</p>}
                        </td>
                        <td className="text-right">
                          <button onClick={() => { setActionError(''); setVerifyNote(org.verification_note ?? ''); setVerifyTarget({ org, status: org.verification_status === 'verified' ? 'suspended' : 'verified' }) }} className="btn-secondary btn-sm">
                            {org.verification_status === 'verified' ? 'Change status' : 'Review'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* USERS */}
      {tab === 'users' && !error && (
        <>
          <div className="card mb-5 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} className="input pl-9" placeholder="Search name, email, or organization…" aria-label="Search users" />
              </div>
              <select value={userRole} onChange={(e) => setUserRole(e.target.value)} className="select sm:w-52" aria-label="Filter users by role">
                <option value="all">All roles</option>
                {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          {loading && !users ? <SkeletonRows rows={4} /> : filteredUsers.length === 0 ? (
            <div className="card"><EmptyState icon={Users} title="No users match these filters" action={<button onClick={() => { setUserRole('all'); setUserSearch('') }} className="btn-secondary">Clear filters</button>} /></div>
          ) : (
            <div className="card overflow-hidden">
              <div className="table-wrap">
                <table className="table-base">
                  <thead><tr><th>User</th><th>Role</th><th>Organization / vehicle</th><th>Status</th><th>Joined</th><th className="text-right">Action</th></tr></thead>
                  <tbody>
                    {filteredUsers.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar name={item.full_name} className="h-9 w-9 text-[11px]" />
                            <div><p className="font-bold text-forest-950">{item.full_name}{item.id === user?.id ? ' (you)' : ''}</p><p className="mt-0.5 text-xs text-stone-500">{item.email}{item.phone ? ` · ${item.phone}` : ''}</p></div>
                          </div>
                        </td>
                        <td><span className="badge border-forest-900/10 bg-forest-50 text-forest-700">{ROLE_LABELS[item.role]}</span></td>
                        <td className="max-w-[220px]"><p className="text-xs leading-relaxed text-stone-600">{item.organization?.name || (item.volunteer_profile ? `${titleCase(item.volunteer_profile.vehicle_type)} · ${kg(item.volunteer_profile.max_capacity_kg, 0)} capacity · ${item.volunteer_profile.is_available ? 'available' : 'unavailable'}` : '—')}</p></td>
                        <td><span className={clsx('badge', item.is_active ? 'border-forest-200 bg-forest-100 text-forest-800' : 'border-red-100 bg-red-50 text-red-700')}>{item.is_active ? 'Active' : 'Deactivated'}</span></td>
                        <td className="whitespace-nowrap text-xs text-stone-500">{formatDateTime(item.created_at, false)}</td>
                        <td className="text-right">
                          <button onClick={() => { setActionError(''); setUserTarget(item) }} disabled={item.id === user?.id} title={item.id === user?.id ? 'You cannot deactivate your own account' : undefined} className={clsx('btn-sm', item.is_active ? 'btn-secondary' : 'btn-primary')}>
                            {item.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />} {item.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* LISTINGS */}
      {tab === 'listings' && !error && (
        <>
          <div className="card mb-5 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input value={listingSearch} onChange={(e) => setListingSearch(e.target.value)} className="input pl-9" placeholder="Search title, donor, or pickup area…" aria-label="Search listings" />
              </div>
              <select value={listingStatus} onChange={(e) => setListingStatus(e.target.value)} className="select sm:w-56" aria-label="Filter listings by status">
                <option value="active">Active (available, reserved, assigned)</option>
                <option value="all">All statuses</option>
                {['available', 'reserved', 'assigned', 'collected', 'delivered', 'completed', 'expired', 'withdrawn', 'redirected'].map((status) => <option key={status} value={status}>{titleCase(status)}</option>)}
              </select>
            </div>
          </div>
          {loading && !listings ? <SkeletonRows rows={4} /> : filteredListings.length === 0 ? (
            <div className="card"><EmptyState icon={ClipboardList} title="No listings match these filters" action={<button onClick={() => { setListingStatus('all'); setListingSearch('') }} className="btn-secondary">Clear filters</button>} /></div>
          ) : (
            <div className="card overflow-hidden">
              <div className="table-wrap">
                <table className="table-base">
                  <thead><tr><th>Listing</th><th>Donor</th><th>Quantity</th><th>Status</th><th>Deadline</th><th className="text-right">Action</th></tr></thead>
                  <tbody>
                    {filteredListings.map((item) => {
                      const canWithdraw = ['available', 'reserved', 'assigned'].includes(item.status)
                      return (
                        <tr key={item.id}>
                          <td className="max-w-[300px]">
                            <div className="flex items-start gap-2.5">
                              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-700"><CategoryIcon category={item.category} className="h-4 w-4" /></span>
                              <div className="min-w-0">
                                <Link to={`/listings/${item.id}`} className="font-bold text-forest-950 hover:text-forest-700 hover:underline">{item.title}</Link>
                                <p className="mt-0.5 text-xs text-stone-500">#{item.id} · {CATEGORY_LABELS[item.category]} · {item.pickup_area}</p>
                                {Boolean(item.open_reports) && <span className="mt-1 inline-block rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">{item.open_reports} open {item.open_reports === 1 ? 'report' : 'reports'}</span>}
                              </div>
                            </div>
                          </td>
                          <td><p className="text-sm font-semibold text-forest-900">{item.organization.name}</p>{item.is_demo && <span className="mt-1 inline-block rounded-full bg-stone-100 px-2 py-0.5 text-[9px] font-bold text-stone-500">DEMO</span>}</td>
                          <td className="whitespace-nowrap font-bold text-forest-950">{kg(item.quantity_kg)}</td>
                          <td><Badge status={item.status} /></td>
                          <td className="whitespace-nowrap text-xs text-stone-500">{formatDateTime(item.safe_deadline, false)}</td>
                          <td className="text-right">
                            <div className="flex justify-end gap-2">
                              <Link to={`/listings/${item.id}`} className="btn-ghost btn-sm">View</Link>
                              {canWithdraw && <button onClick={() => { setActionError(''); setWithdrawTarget(item) }} className="btn-danger btn-sm"><Trash2 className="h-3.5 w-3.5" /> Withdraw</button>}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* REPORTS */}
      {tab === 'reports' && !error && (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <Tabs
              tabs={[
                { id: 'open', label: 'Open', count: openReportsCount },
                { id: 'resolved', label: 'Resolved' },
                { id: 'dismissed', label: 'Dismissed' },
                { id: 'all', label: 'All', count: reports?.length },
              ]}
              value={reportFilter}
              onChange={setReportFilter}
            />
            <p className="text-xs text-stone-500">{filteredReports.length} {filteredReports.length === 1 ? 'report' : 'reports'}</p>
          </div>
          {loading && !reports ? <SkeletonRows rows={3} /> : filteredReports.length === 0 ? (
            <div className="card"><EmptyState icon={Flag} title={reportFilter === 'open' ? 'No open reports' : 'No reports in this view'} description={reportFilter === 'open' ? 'Safety, accuracy, packaging, or misuse reports from users will appear here for moderation.' : 'Try another status tab.'} /></div>
          ) : (
            <div className="space-y-4">
              {filteredReports.map((report) => (
                <article key={report.id} className={clsx('card p-5 sm:p-6', report.status === 'open' && 'border-clay-500/30')}>
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge status={report.status} />
                        <span className="badge border-clay-100 bg-clay-50 text-clay-600"><Flag className="h-3 w-3" /> {report.reason}</span>
                        <span className="text-xs text-stone-500">Report #{report.id} · {relativeTime(report.created_at)}</span>
                      </div>
                      <h2 className="mt-2.5 text-lg font-bold text-forest-950">
                        {report.listing ? <Link to={`/listings/${report.listing_id}`} className="hover:text-forest-700 hover:underline">{report.listing.title}</Link> : `Listing #${report.listing_id}`}
                      </h2>
                      <p className="mt-1 text-xs text-stone-500">
                        {report.listing ? `${report.listing.organization?.name ?? 'Unknown donor'} · ${report.listing.pickup_area} · ${kg(report.listing.quantity_kg)} · ` : ''}
                        {report.listing && <Badge status={report.listing.status} className="align-middle" />}
                      </p>
                      {report.details && <p className="mt-3 rounded-xl bg-forest-50 px-4 py-3 text-sm leading-relaxed text-stone-700">“{report.details}”</p>}
                      <p className="mt-3 text-xs text-stone-500">Reported by <strong className="text-forest-900">{report.reporter_name || 'System / anonymous'}</strong> · {formatDateTime(report.created_at)}</p>
                      {report.status !== 'open' && (
                        <div className="mt-3 rounded-xl border border-forest-900/[0.08] bg-white px-4 py-3 text-xs leading-relaxed text-stone-600">
                          <strong className="text-forest-950">{report.status === 'resolved' ? 'Resolution' : 'Dismissal'}:</strong> {report.resolution_note || 'No note recorded.'}
                          <span className="mt-1 block text-stone-400">{report.resolved_by_name || 'Administrator'} · {formatDateTime(report.resolved_at)}</span>
                        </div>
                      )}
                    </div>
                    {report.status === 'open' && (
                      <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col">
                        <button onClick={() => { setActionError(''); setReportAction('resolve'); setReportNote(''); setReportWithdraw(false); setReportTarget(report) }} className="btn-primary btn-sm"><Check className="h-3.5 w-3.5" /> Resolve report</button>
                        <button onClick={() => { setActionError(''); setReportAction('dismiss'); setReportNote(''); setReportWithdraw(false); setReportTarget(report) }} className="btn-secondary btn-sm"><X className="h-3.5 w-3.5" /> Dismiss</button>
                        {report.listing && <Link to={`/listings/${report.listing_id}`} className="btn-ghost btn-sm">Open listing <ArrowRight className="h-3.5 w-3.5" /></Link>}
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* AUDIT */}
      {tab === 'audit' && !error && (
        <>
          <InlineAlert tone="info" className="mb-5">
            <div className="flex items-start gap-2.5">
              <History className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
              <p className="text-xs leading-relaxed">The audit log records verifications, listing lifecycle changes, request decisions, collection handovers, receipt confirmations, waste redirects, profile updates, and administrative actions. Timestamps are shown in Nepal Time.</p>
            </div>
          </InlineAlert>
          {loading && !audit ? <SkeletonRows rows={5} /> : !audit || audit.length === 0 ? (
            <div className="card"><EmptyState icon={History} title="No audit entries yet" /></div>
          ) : (
            <div className="card overflow-hidden">
              <div className="table-wrap">
                <table className="table-base">
                  <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
                  <tbody>
                    {audit.map((entry) => (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap text-xs text-stone-500">{formatDateTime(entry.created_at, false)}</td>
                        <td className="whitespace-nowrap text-xs font-semibold text-forest-950">{entry.actor_name || 'System'}</td>
                        <td><span className="badge border-forest-900/10 bg-forest-50 text-forest-800">{titleCase(entry.action)}</span></td>
                        <td className="whitespace-nowrap text-xs text-stone-600">{titleCase(entry.entity_type)} #{entry.entity_id ?? '—'}</td>
                        <td className="max-w-[380px]"><p className="break-words text-xs leading-relaxed text-stone-500">{detailPairs(entry.details) || '—'}</p></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Verify modal */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={closeModals}
        title={verifyTarget ? `${verifyTarget.status === 'verified' ? 'Verify' : verifyTarget.status === 'rejected' ? 'Reject' : 'Suspend'} organization` : 'Verification decision'}
        description={verifyTarget ? `${verifyTarget.org.name} · ${verifyTarget.org.org_type === 'ngo' ? 'Recipient NGO' : 'Food donor'} · ${verifyTarget.org.area}` : undefined}
        footer={
          <>
            <button onClick={closeModals} className="btn-secondary" disabled={busy}>Cancel</button>
            <button onClick={submitVerify} disabled={busy} className={verifyTarget?.status === 'verified' ? 'btn-primary' : 'btn-danger'}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : verifyTarget?.status === 'verified' ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
              {verifyTarget?.status === 'verified' ? 'Verify organization' : verifyTarget?.status === 'rejected' ? 'Reject organization' : 'Suspend organization'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {verifyTarget && (
            <div className="rounded-xl bg-forest-50 px-4 py-3 text-xs leading-relaxed text-stone-600">
              <p><strong className="text-forest-950">{verifyTarget.org.name}</strong> · {verifyTarget.org.contact_email}</p>
              <p className="mt-1">{orgSummary(verifyTarget.org)}</p>
            </div>
          )}
          <InlineAlert tone={verifyTarget?.status === 'verified' ? 'info' : 'warning'}>
            {verifyTarget?.status === 'verified'
              ? 'Verifying unlocks publishing for this donor or requesting for this NGO. Make sure you have confirmed the organization is legitimate and its contact details are plausible.'
              : verifyTarget?.status === 'rejected'
                ? 'Rejecting keeps publishing and requesting locked and tells the organization why. They can correct details and ask for review again.'
                : 'Suspending immediately blocks publishing and requesting. Existing listings remain visible to administrators and can be withdrawn separately.'}
          </InlineAlert>
          <Field label="Note to organization" htmlFor="verify-note" hint={verifyTarget?.status === 'verified' ? 'Optional. Appears in the organization’s notification and verification note.' : 'Strongly recommended — explain what needs to change or why access is suspended.'}>
            <textarea id="verify-note" className="textarea min-h-[90px]" value={verifyNote} onChange={(e) => setVerifyNote(e.target.value)} maxLength={500} placeholder={verifyTarget?.status === 'verified' ? 'e.g. Contact details confirmed by phone.' : 'e.g. Please provide a working phone number and a clearer address.'} />
          </Field>
          {actionError && <InlineAlert tone="danger">{actionError}</InlineAlert>}
        </div>
      </Modal>

      {/* Withdraw listing modal */}
      <Modal
        open={Boolean(withdrawTarget)}
        onClose={closeModals}
        title="Withdraw listing as administrator"
        size="sm"
        footer={
          <>
            <button onClick={closeModals} className="btn-secondary" disabled={busy}>Keep listing</button>
            <button onClick={submitWithdraw} disabled={busy} className="btn-danger">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Withdraw listing</button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-stone-600">
          “{withdrawTarget?.title}” ({withdrawTarget ? kg(withdrawTarget.quantity_kg) : ''}) by {withdrawTarget?.organization.name} will be removed from ShareShelf and recipient feeds. Pending or approved requests will be expired, any not-yet-collected assignment will be cancelled, and the donor and affected users notified. <strong className="text-forest-950">This cannot be undone.</strong>
        </p>
        {withdrawTarget && <p className="mt-3 rounded-xl bg-forest-50 px-4 py-3 text-xs leading-relaxed text-stone-600">If collection is already marked collected or delivered, withdrawal is blocked to protect the in-progress handover and receipt record.</p>}
        {actionError && <InlineAlert tone="danger" className="mt-4">{actionError}</InlineAlert>}
      </Modal>

      {/* Report modal */}
      <Modal
        open={Boolean(reportTarget)}
        onClose={closeModals}
        title={reportAction === 'resolve' ? 'Resolve report' : 'Dismiss report'}
        description={reportTarget ? `Report #${reportTarget.id} on “${reportTarget.listing?.title ?? `Listing #${reportTarget.listing_id}`}”` : undefined}
        footer={
          <>
            <button onClick={closeModals} className="btn-secondary" disabled={busy}>Cancel</button>
            <button onClick={submitReport} disabled={busy} className={reportAction === 'resolve' ? 'btn-primary' : 'btn-secondary'}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : reportAction === 'resolve' ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />} {reportAction === 'resolve' ? 'Resolve report' : 'Dismiss report'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-forest-50 px-4 py-3 text-xs leading-relaxed text-stone-600">
            <p><strong className="text-forest-950">{reportTarget?.reason}</strong> · reported by {reportTarget?.reporter_name || 'System'}</p>
            {reportTarget?.details && <p className="mt-1">“{reportTarget.details}”</p>}
          </div>
          {reportAction === 'resolve' && reportTarget?.listing && (
            <label className={clsx('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5', reportWithdraw ? 'border-clay-500/40 bg-clay-50' : 'border-forest-900/10')}>
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-clay-600" checked={reportWithdraw} onChange={(e) => setReportWithdraw(e.target.checked)} />
              <span>
                <span className="block text-sm font-bold text-forest-950">Also withdraw the listing</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">Use when the concern is confirmed and the food should not proceed through donation. Open requests and active assignments are closed. Not available once the listing is collected, delivered, completed, expired, withdrawn, or redirected.</span>
              </span>
            </label>
          )}
          {reportAction === 'dismiss' && (
            <InlineAlert tone="info">Dismissing closes the report without changing the listing. The reporter is notified with your note.</InlineAlert>
          )}
          <Field label="Resolution note" htmlFor="report-note" required={reportAction === 'resolve'} hint="Record what you checked and why. This is shared with the reporter and kept in the audit trail.">
            <textarea id="report-note" className="textarea min-h-[90px]" value={reportNote} onChange={(e) => setReportNote(e.target.value)} maxLength={800} placeholder={reportAction === 'resolve' ? 'e.g. Contacted the donor; packaging was damaged in storage and the listing has been withdrawn for composting.' : 'e.g. No safety or accuracy issue found; listing details match the food on inspection.'} />
          </Field>
          {actionError && <InlineAlert tone="danger">{actionError}</InlineAlert>}
        </div>
      </Modal>

      {/* User status modal */}
      <Modal
        open={Boolean(userTarget)}
        onClose={closeModals}
        title={userTarget?.is_active ? 'Deactivate this account?' : 'Reactivate this account?'}
        size="sm"
        footer={
          <>
            <button onClick={closeModals} className="btn-secondary" disabled={busy}>Cancel</button>
            <button onClick={toggleUser} disabled={busy} className={userTarget?.is_active ? 'btn-danger' : 'btn-primary'}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : userTarget?.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
              {userTarget?.is_active ? 'Deactivate account' : 'Reactivate account'}
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-stone-600">
          {userTarget?.is_active
            ? `${userTarget?.full_name} (${userTarget?.email}) will be signed out and blocked from signing in on their next request. Their organization, listings, requests, and audit history are preserved.`
            : `${userTarget?.full_name} (${userTarget?.email}) will be able to sign in and use FoodBridge again.`}
        </p>
        <p className="mt-3 rounded-xl bg-forest-50 px-4 py-3 text-xs leading-relaxed text-stone-600">The user receives a notification about this change. You cannot deactivate your own administrator account.</p>
        {actionError && <InlineAlert tone="danger" className="mt-4">{actionError}</InlineAlert>}
      </Modal>
    </div>
  )
}
