import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock3,
  Info,
  Leaf,
  MapPin,
  PackageCheck,
  Recycle,
  RefreshCw,
  Route as RouteIcon,
  ShieldAlert,
  TrendingUp,
  Truck,
  Utensils,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { CATEGORY_LABELS, CHART_COLORS, ROLE_LABELS } from '../lib/constants'
import { errorMessage, formatShortDay, kg, num, pct, titleCase } from '../lib/format'
import type { AnalyticsOverview } from '../types'
import { Badge, EmptyState, ErrorState, InlineAlert, PageHeader, SkeletonRows, StatCard } from '../components/ui'

const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '12 months' },
]

const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: '1px solid rgba(18,48,36,0.12)',
  boxShadow: '0 10px 30px rgba(18,48,36,0.12)',
  fontSize: 12,
  fontFamily: 'Manrope Variable, Manrope, sans-serif',
  padding: '10px 12px',
}

const COPY: Record<string, { eyebrow: string; title: string; description: string }> = {
  platform: {
    eyebrow: 'Platform analytics',
    title: 'Impact across FoodBridge',
    description: 'Live metrics computed from listing records, confirmed receipts, collection handovers, and documented waste diversions across the whole platform.',
  },
  donor: {
    eyebrow: 'Donor analytics',
    title: 'Your surplus, measured honestly',
    description: 'What your organization listed, what was actually collected and received, and what was redirected or expired. Only recipient-confirmed receipts count as distributed.',
  },
  recipient: {
    eyebrow: 'Recipient analytics',
    title: 'What your organization received',
    description: 'Approved requests, receipts your team confirmed, and the collection performance behind them. Requested food is never counted until you confirm receipt.',
  },
  volunteer: {
    eyebrow: 'Volunteer impact',
    title: 'Every handover you made possible',
    description: 'Confirmed deliveries, distance covered, and pickup-to-delivery timing from your own collection assignments.',
  },
}

export default function Analytics() {
  const { user } = useAuth()
  const [days, setDays] = useState(30)
  const [data, setData] = useState<AnalyticsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (range: number) => {
    setLoading(true)
    setError('')
    try {
      setData(await api<AnalyticsOverview>(`/analytics/overview?days=${range}`))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(days)
  }, [days, load])

  const role = data?.perspective ?? (user?.role === 'admin' ? 'platform' : user?.role ?? 'donor')
  const copy = COPY[role] ?? COPY.platform
  const m = data?.metrics
  const perf = data?.collection_performance

  const trendData = useMemo(
    () =>
      (data?.trends ?? []).map((point) => ({
        ...point,
        label: formatShortDay(`${point.date}T00:00:00Z`),
      })),
    [data],
  )

  const categoryData = useMemo(
    () =>
      (data?.category_distribution ?? [])
        .filter((row) => row.listed_kg > 0 || row.distributed_kg > 0 || row.redirected_kg > 0)
        .map((row) => ({
          ...row,
          label: CATEGORY_LABELS[row.category] ?? titleCase(row.category),
        })),
    [data],
  )

  const statusData = useMemo(
    () => (data?.status_breakdown ?? []).filter((row) => row.count > 0),
    [data],
  )

  const volumeTitle = role === 'recipient' ? 'Requested and received over time' : role === 'volunteer' ? 'Collected and confirmed-delivered over time' : 'Listed, distributed, and redirected over time'
  const volumeSeries = role === 'recipient'
    ? [
        { key: 'listed_kg', name: 'Requested (approved)', color: CHART_COLORS[1] },
        { key: 'distributed_kg', name: 'Received (confirmed)', color: CHART_COLORS[0] },
      ]
    : role === 'volunteer'
      ? [
          { key: 'listed_kg', name: 'Collected by you', color: CHART_COLORS[1] },
          { key: 'distributed_kg', name: 'Confirmed delivered', color: CHART_COLORS[0] },
        ]
      : role === 'donor'
        ? [
            { key: 'listed_kg', name: 'Listed', color: CHART_COLORS[1] },
            { key: 'distributed_kg', name: 'Distributed (confirmed)', color: CHART_COLORS[0] },
            { key: 'redirected_kg', name: 'Redirected to processing', color: CHART_COLORS[2] },
          ]
        : [
            { key: 'listed_kg', name: 'Listed', color: CHART_COLORS[1] },
            { key: 'distributed_kg', name: 'Distributed (confirmed)', color: CHART_COLORS[0] },
            { key: 'redirected_kg', name: 'Redirected to processing', color: CHART_COLORS[2] },
          ]

  const hasTrend = trendData.some((point) => point.listed_kg > 0 || point.distributed_kg > 0 || point.redirected_kg > 0)

  function exportCsv() {
    if (!data) return
    const rows: string[][] = [
      ['FoodBridge analytics export'],
      ['Perspective', data.perspective],
      ['Range (days)', String(data.range_days)],
      ['Generated at (UTC)', data.generated_at],
      ['Includes demo data', String(data.includes_demo_data)],
      [],
      ['Metric', 'Value'],
      ...Object.entries(data.metrics).map(([key, value]) => [key, value === null ? '' : String(value)]),
      [],
      ['Date', 'Listed/Collected kg', 'Distributed kg', 'Redirected kg'],
      ...data.trends.map((row) => [row.date, String(row.listed_kg), String(row.distributed_kg), String(row.redirected_kg)]),
      [],
      ['Category', 'Listed kg', 'Distributed kg', 'Redirected kg'],
      ...data.category_distribution.map((row) => [row.category, String(row.listed_kg), String(row.distributed_kg), String(row.redirected_kg)]),
    ]
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `foodbridge-analytics-${data.perspective}-${data.range_days}d.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        actions={
          <>
            <div className="flex rounded-xl border border-forest-900/10 bg-paper p-1" role="group" aria-label="Analytics date range">
              {RANGES.map((range) => (
                <button
                  key={range.days}
                  onClick={() => setDays(range.days)}
                  aria-pressed={days === range.days}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${days === range.days ? 'bg-forest-900 text-cream' : 'text-stone-600 hover:bg-forest-50 hover:text-forest-900'}`}
                >
                  {range.label}
                </button>
              ))}
            </div>
            <button onClick={() => load(days)} disabled={loading} className="btn-secondary btn-sm">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button onClick={exportCsv} disabled={!data} className="btn-secondary btn-sm">Export CSV</button>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={() => load(days)} className="card mb-6" />}
      {!error && !data && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => <div key={item} className="card p-5"><div className="skeleton h-4 w-24" /><div className="skeleton mt-4 h-9 w-32" /><div className="skeleton mt-4 h-3 w-full" /></div>)}
          </div>
          <div className="card p-6"><div className="skeleton h-72 w-full" /></div>
        </div>
      )}

      {data && m && perf && (
        <>
          {data.includes_demo_data && (
            <InlineAlert tone="info" className="mb-6">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
                <p className="text-xs leading-relaxed">
                  This view includes <strong>seeded demo records</strong> alongside any real account activity. Demo listings, completed donations, and waste records are fictional illustrations for Kathmandu Valley; they are not real partnerships or real-world impact.
                </p>
              </div>
            </InlineAlert>
          )}

          {/* Role-specific stat cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {role !== 'recipient' && role !== 'volunteer' && (
              <>
                <StatCard label="Actually distributed" icon={PackageCheck} tone="forest" loading={loading} value={kg(m.distributed_kg)} helper="Only completed rescues with recipient-confirmed receipts. Listed food is never included." />
                <StatCard label="Listed surplus" icon={Utensils} tone="plain" loading={loading} value={kg(m.listed_kg)} helper={`${m.total_listings} listings recorded · ${m.active_listings} still active`} />
                <StatCard label="Success rate" icon={TrendingUp} tone="amber" loading={loading} value={pct(m.success_rate)} helper={`${m.completed_donations} completed vs ${m.expired_donations} expired and ${m.redirected_donations} redirected`} />
                <StatCard label="Redirected to processing" icon={Recycle} tone="clay" loading={loading} value={kg(m.redirected_kg)} helper="Separate from rescued food; tracked by processing pathway" />
              </>
            )}
            {role === 'recipient' && (
              <>
                <StatCard label="Food received" icon={PackageCheck} tone="forest" loading={loading} value={kg(m.distributed_kg)} helper="Only requests where your organization confirmed receipt." />
                <StatCard label="Requested (approved)" icon={Activity} tone="plain" loading={loading} value={kg(m.requested_kg)} helper={`${m.requests_total} requests submitted in this range`} />
                <StatCard label="Completed donations" icon={CheckCircle2} tone="amber" loading={loading} value={m.completed_donations} helper={`${m.expired_donations} requests expired before completion`} />
                <StatCard label="Average donor decision" icon={Clock3} tone="plain" loading={loading} value={m.avg_match_hours != null ? `${num(m.avg_match_hours, 1)} h` : '—'} helper="Mean time from request submission to donor approval" />
              </>
            )}
            {role === 'volunteer' && (
              <>
                <StatCard label="Confirmed deliveries" icon={PackageCheck} tone="forest" loading={loading} value={m.successful_deliveries} helper="Assignments completed with recipient-confirmed receipt." />
                <StatCard label="Collected by you" icon={Truck} tone="plain" loading={loading} value={kg(m.collected_kg)} helper={`${kg(m.distributed_kg)} confirmed delivered in this range`} />
                <StatCard label="Distance collected" icon={RouteIcon} tone="amber" loading={loading} value={`${num(m.collection_distance_km, 1)} km`} helper="Route distance on your completed assignments" />
                <StatCard label="On-time rate" icon={Clock3} tone="plain" loading={loading} value={pct(perf.on_time_rate)} helper={`${perf.on_time_deliveries} of ${perf.deliveries_in_window} deliveries before the safe deadline`} />
              </>
            )}
          </div>

          {/* Volume trend + collection performance */}
          <div className="mt-6 grid gap-6 xl:grid-cols-12">
            <section className="card overflow-hidden xl:col-span-8">
              <div className="flex flex-col justify-between gap-2 border-b border-forest-900/[0.07] px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <div>
                  <p className="eyebrow">Trend</p>
                  <h2 className="mt-0.5 text-xl font-semibold text-forest-950">{volumeTitle}</h2>
                  <p className="mt-0.5 text-xs text-stone-500">Daily totals in kilograms over the last {data.range_days} days · hover for exact values</p>
                </div>
                <BarChart3 className="hidden h-5 w-5 text-forest-600 sm:block" />
              </div>
              {hasTrend ? (
                <div className="h-[320px] px-2 pb-4 pt-5 sm:px-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendData} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
                      <defs>
                        {volumeSeries.map((series) => (
                          <linearGradient key={series.key} id={`grad-${series.key}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={series.color} stopOpacity={0.28} />
                            <stop offset="100%" stopColor={series.color} stopOpacity={0.02} />
                          </linearGradient>
                        ))}
                      </defs>
                      <CartesianGrid strokeDasharray="3 5" stroke="rgba(18,48,36,0.08)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78716c' }} axisLine={false} tickLine={false} minTickGap={26} />
                      <YAxis tick={{ fontSize: 11, fill: '#78716c' }} axisLine={false} tickLine={false} width={54} tickFormatter={(value) => `${value} kg`} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value: number, name: string) => [kg(Number(value)), name]} labelStyle={{ fontWeight: 700, color: '#123024', marginBottom: 4 }} />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                      {volumeSeries.map((series) => (
                        <Area
                          key={series.key}
                          type="monotone"
                          dataKey={series.key}
                          name={series.name}
                          stroke={series.color}
                          strokeWidth={2.2}
                          fill={`url(#grad-${series.key})`}
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
                        />
                      ))}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={BarChart3}
                  title="No activity recorded in this period"
                  description={role === 'recipient' ? 'Approved requests and confirmed receipts in the selected range will be charted here.' : 'Completed donations, listings, and redirected food in the selected range will be charted here.'}
                />
              )}
            </section>

            <section className="card p-5 sm:p-6 xl:col-span-4">
              <p className="eyebrow">RouteRescue performance</p>
              <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Collection & handover</h2>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-forest-50 p-4">
                  <p className="font-display text-3xl font-semibold leading-none text-forest-950">{num(perf.avg_pickup_to_delivery_min, 0)}</p>
                  <p className="mt-1.5 text-xs font-semibold text-stone-600">avg pickup-to-delivery{perf.avg_pickup_to_delivery_min != null ? ' min' : ''}</p>
                </div>
                <div className="rounded-xl bg-forest-50 p-4">
                  <p className="font-display text-3xl font-semibold leading-none text-forest-950">{pct(perf.on_time_rate)}</p>
                  <p className="mt-1.5 text-xs font-semibold text-stone-600">on time ({perf.on_time_deliveries}/{perf.deliveries_in_window})</p>
                </div>
                <div className="rounded-xl border border-forest-900/[0.08] p-4">
                  <p className="font-display text-3xl font-semibold leading-none text-forest-950">{perf.active_routes}</p>
                  <p className="mt-1.5 text-xs font-semibold text-stone-600">active routes</p>
                </div>
                <div className="rounded-xl border border-forest-900/[0.08] p-4">
                  <p className="font-display text-3xl font-semibold leading-none text-forest-950">{perf.urgent_pending}</p>
                  <p className="mt-1.5 text-xs font-semibold text-stone-600">urgent pending (&lt; 4 h)</p>
                </div>
              </div>
              <div className="mt-5 border-t border-forest-900/[0.07] pt-4">
                <div className="flex items-center justify-between text-sm"><span className="text-stone-500">Runs active in range</span><span className="font-bold text-forest-950">{perf.runs_in_window}</span></div>
                <div className="mt-2 flex items-center justify-between text-sm"><span className="text-stone-500">Deliveries in range</span><span className="font-bold text-forest-950">{perf.deliveries_in_window}</span></div>
                <div className="mt-2 flex items-center justify-between text-sm"><span className="text-stone-500">Completed distance</span><span className="font-bold text-forest-950">{num(m.collection_distance_km, 1)} km</span></div>
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-stone-500">
                On-time means delivered before the listing’s safe deadline. Durations are pickup-to-delivery timestamps confirmed by volunteers, not live traffic predictions. Single-vehicle routes only.
              </p>
            </section>
          </div>

          {/* Category + status */}
          <div className="mt-6 grid gap-6 xl:grid-cols-12">
            <section className="card overflow-hidden xl:col-span-7">
              <div className="border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                <p className="eyebrow">By food category</p>
                <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Where the kilograms went</h2>
                <p className="mt-0.5 text-xs text-stone-500">{role === 'recipient' ? 'Received kilograms by category' : role === 'volunteer' ? 'Confirmed delivered kilograms by category' : 'Listed, confirmed-distributed, and waste-redirected kilograms'}</p>
              </div>
              {categoryData.length > 0 ? (
                <div className="h-[300px] px-2 pb-4 pt-5 sm:px-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={categoryData} margin={{ top: 4, right: 12, left: -12, bottom: 0 }} barCategoryGap="28%">
                      <CartesianGrid strokeDasharray="3 5" stroke="rgba(18,48,36,0.08)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78716c' }} axisLine={false} tickLine={false} interval={0} tickFormatter={(value: string) => (value.length > 10 ? `${value.slice(0, 9)}…` : value)} />
                      <YAxis tick={{ fontSize: 11, fill: '#78716c' }} axisLine={false} tickLine={false} width={54} tickFormatter={(value) => `${value} kg`} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value: number, name: string) => [kg(Number(value)), name]} cursor={{ fill: 'rgba(18,48,36,0.04)' }} />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                      {role !== 'recipient' && role !== 'volunteer' && <Bar dataKey="listed_kg" name="Listed" fill={CHART_COLORS[1]} radius={[5, 5, 0, 0]} maxBarSize={26} />}
                      <Bar dataKey="distributed_kg" name={role === 'volunteer' ? 'Confirmed delivered' : 'Distributed (confirmed)'} fill={CHART_COLORS[0]} radius={[5, 5, 0, 0]} maxBarSize={26} />
                      {role !== 'recipient' && role !== 'volunteer' && <Bar dataKey="redirected_kg" name="Redirected to processing" fill={CHART_COLORS[2]} radius={[5, 5, 0, 0]} maxBarSize={26} />}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState icon={Utensils} title="No category data in this period" description="Completed, listed, or redirected donations in the selected range will be broken down by food category here." />
              )}
            </section>

            <section className="card overflow-hidden xl:col-span-5">
              <div className="border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                <p className="eyebrow">Record status</p>
                <h2 className="mt-0.5 text-xl font-semibold text-forest-950">{role === 'recipient' || role === 'volunteer' ? 'Request / assignment status' : 'Listing status mix'}</h2>
                <p className="mt-0.5 text-xs text-stone-500">All records in scope, regardless of date range</p>
              </div>
              {statusData.length > 0 ? (
                <div className="grid items-center gap-2 p-4 sm:grid-cols-2">
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={statusData} dataKey="count" nameKey="status" cx="50%" cy="50%" innerRadius={58} outerRadius={92} paddingAngle={2} strokeWidth={2} stroke="#FBF9F4">
                          {statusData.map((entry, index) => <Cell key={entry.status} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value: number, name: string) => [`${value} record${value === 1 ? '' : 's'} · ${kg(statusData.find((row) => row.status === name)?.quantity_kg ?? 0)}`, titleCase(String(name))]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2 pr-2">
                    {statusData.map((row, index) => (
                      <div key={row.status} className="flex items-center justify-between gap-3 text-xs">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />
                          <Badge status={row.status} />
                        </span>
                        <span className="shrink-0 font-bold text-forest-950">{row.count} · {kg(row.quantity_kg)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <EmptyState icon={Leaf} title="No records to summarise" />
              )}
            </section>
          </div>

          {/* Top recipients & definitions */}
          <div className="mt-6 grid gap-6 xl:grid-cols-12">
            {(role === 'platform' || role === 'donor') && (
              <section className="card overflow-hidden xl:col-span-5">
                <div className="border-b border-forest-900/[0.07] px-5 py-4 sm:px-6">
                  <p className="eyebrow">Receiving organizations</p>
                  <h2 className="mt-0.5 text-xl font-semibold text-forest-950">Top recipients by confirmed food</h2>
                  <p className="mt-0.5 text-xs text-stone-500">Ranked by actually distributed kilograms in the selected range</p>
                </div>
                {data.top_recipients.length === 0 ? (
                  <EmptyState icon={MapPin} title="No confirmed deliveries to recipients yet" description="Recipient organizations appear here once they confirm receipt of a delivered donation in this period." />
                ) : (
                  <div className="divide-y divide-forest-900/[0.06]">
                    {data.top_recipients.map((recipient, index) => (
                      <div key={recipient.name} className="flex items-center gap-3.5 px-5 py-3.5 sm:px-6">
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${index === 0 ? 'bg-forest-900 text-cream' : 'bg-forest-50 text-forest-800'}`}>{index + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-forest-950">{recipient.name}</p>
                          <p className="text-xs text-stone-500">{recipient.deliveries} confirmed {recipient.deliveries === 1 ? 'delivery' : 'deliveries'}</p>
                        </div>
                        <span className="shrink-0 font-display text-lg font-semibold text-forest-950">{kg(recipient.quantity_kg)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className={`card p-5 sm:p-6 ${role === 'platform' || role === 'donor' ? 'xl:col-span-7' : 'xl:col-span-12'}`}>
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-forest-700" />
                <div>
                  <p className="eyebrow">How these numbers are calculated</p>
                  <h2 className="mt-1 text-xl font-semibold text-forest-950">Definitions & honest limits</h2>
                </div>
              </div>
              <dl className="mt-4 grid gap-x-6 gap-y-3.5 sm:grid-cols-2">
                {Object.entries(data.formulas).map(([key, text]) => (
                  <div key={key} className="border-l-2 border-forest-600/25 pl-3.5">
                    <dt className="text-xs font-bold uppercase tracking-[0.08em] text-forest-900">{titleCase(key)}</dt>
                    <dd className="mt-1 text-xs leading-relaxed text-stone-600">{text}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-5 grid gap-2.5 rounded-xl bg-forest-50 p-4 text-xs leading-relaxed text-stone-600 sm:grid-cols-2">
                <p><strong className="text-forest-950">Not counted as rescued:</strong> available or reserved listings, approved-but-undelivered requests, and food marked delivered before the recipient confirms receipt.</p>
                <p><strong className="text-forest-950">Waste diversions:</strong> redirected and expired quantities are reported separately and never added to distributed kilograms or meals equivalent.</p>
                <p><strong className="text-forest-950">Demo data:</strong> seeded records are fictional. {data.includes_demo_data ? 'They are included in this view and flagged.' : 'None are included in the current view.'}</p>
                <p><strong className="text-forest-950">Time zone:</strong> days are grouped by UTC date from stored timestamps; the UI displays Nepal Time. Metrics refresh on load and are not streamed live.</p>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
