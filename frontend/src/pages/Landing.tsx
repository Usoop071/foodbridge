import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  Building2,
  Check,
  CheckCircle2,
  Clock3,
  Compass,
  Database,
  HeartHandshake,
  Leaf,
  MapPinned,
  PackageCheck,
  Recycle,
  Route,
  ShieldCheck,
  Truck,
  Users,
  Utensils,
} from 'lucide-react'
import { Logo } from '../components/Logo'
import { api } from '../lib/api'
import { CATEGORY_LABELS } from '../lib/constants'
import { formatDateTime, kg } from '../lib/format'
import type { PublicImpact } from '../types'

const MODULES = [
  {
    number: '01',
    name: 'WasteWise',
    kicker: 'Surplus prediction',
    icon: BrainCircuit,
    description: 'Learns each business’s recurring unsold patterns from historical inventory and forecasts likely surplus for the day ahead.',
    points: ['Random Forest with chronological holdout', 'Confidence falls when history is short', 'Recommends what and when to publish'],
  },
  {
    number: '02',
    name: 'FoodBridge Matching',
    kicker: 'Recipient matching',
    icon: HeartHandshake,
    description: 'Ranks nearby verified recipients with a transparent 100-point score and a plain-language reason for every recommendation.',
    points: ['Category compatibility, 30 points', 'Distance, capacity, deadline & cold storage', 'Explains eligibility and blockers'],
  },
  {
    number: '03',
    name: 'ShareShelf',
    kicker: 'Community food map',
    icon: MapPinned,
    description: 'An OpenStreetMap view of available surplus, verified donors, and recipient organizations across the Kathmandu Valley.',
    points: ['Filter by category, distance and availability', 'Open live listing details from the map', 'Only verified organizations appear'],
  },
  {
    number: '04',
    name: 'RouteRescue',
    kicker: 'Collection routing',
    icon: Route,
    description: 'Groups a volunteer’s nearby approved pickups into one run, sequences them against safe deadlines, and shows the route on a map.',
    points: ['Single-vehicle, deadline-aware sequencing', 'OSRM routing with a documented fallback', 'No claims of multi-vehicle or live-traffic optimization'],
  },
  {
    number: '05',
    name: 'FoodCycle',
    kicker: 'Waste decision engine',
    icon: Recycle,
    description: 'Screens condition, storage history, handling, and package integrity to recommend donation review, inspection, or a responsible waste pathway.',
    points: ['Never clears food from an expiry date alone', 'Explains every red flag and required action', 'Records composting, biogas or residual routing'],
  },
]

const WORKFLOW = [
  { title: 'Publish surplus', text: 'A bakery lists 30 bread packets with preparation time, storage, and a safe collection deadline.', icon: Utensils },
  { title: 'Flag time sensitivity', text: 'WasteWise marks the listing time-sensitive and recommends the collection window.', icon: BrainCircuit },
  { title: 'Rank recipients', text: 'The matching engine scores verified nearby NGOs on category, capacity, distance, deadline, and cold storage.', icon: HeartHandshake },
  { title: 'Request and approve', text: 'An NGO requests the donation. The donor approves and closes competing requests.', icon: PackageCheck },
  { title: 'Plan the rescue', text: 'RouteRescue assigns a volunteer and calculates a deadline-aware collection route.', icon: Route },
  { title: 'Confirm every handover', text: 'Volunteer confirms pickup and delivery. The recipient confirms receipt — only then does analytics count it as rescued.', icon: CheckCircle2 },
]

const ROLES = [
  { role: 'Food donors', icon: Building2, text: 'Publish surplus in minutes, compare ranked recipients, approve requests, dispatch volunteers, and see verified waste-reduction totals.', accent: 'bg-amber-50 text-amber-600' },
  { role: 'NGOs & recipients', icon: Compass, text: 'Discover compatible food nearby, request what your storage can accept, follow collections, and confirm receipt.', accent: 'bg-forest-50 text-forest-700' },
  { role: 'Volunteers', icon: Truck, text: 'See grouped collection runs with pickup deadlines, accept assignments, follow the route, and confirm each handover.', accent: 'bg-clay-50 text-clay-600' },
  { role: 'Administrators', icon: ShieldCheck, text: 'Verify businesses and NGOs, manage users and listings, resolve reports, and monitor platform activity through an audit trail.', accent: 'bg-stone-100 text-stone-700' },
]

function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? undefined : { opacity: 0, y: 18 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

export default function Landing() {
  const [impact, setImpact] = useState<PublicImpact | null>(null)
  const [impactError, setImpactError] = useState(false)

  useEffect(() => {
    let active = true
    api<PublicImpact>('/public/impact', { auth: false })
      .then((data) => {
        if (active) setImpact(data)
      })
      .catch(() => {
        if (active) setImpactError(true)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="min-h-screen overflow-x-hidden bg-cream">
      <header className="sticky top-0 z-50 border-b border-forest-900/[0.07] bg-cream/90 backdrop-blur-md">
        <div className="container-page flex h-[74px] items-center justify-between gap-6">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-semibold text-stone-600 lg:flex" aria-label="Landing navigation">
            <a href="#problem" className="transition hover:text-forest-950">The problem</a>
            <a href="#platform" className="transition hover:text-forest-950">Platform</a>
            <a href="#workflow" className="transition hover:text-forest-950">How it works</a>
            <a href="#roles" className="transition hover:text-forest-950">For your team</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" className="btn-ghost btn-sm sm:px-4 sm:py-2.5 sm:text-sm">Sign in</Link>
            <Link to="/register" className="btn-primary btn-sm sm:px-4 sm:py-2.5 sm:text-sm">
              Get started <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative">
        <div className="pointer-events-none absolute inset-0 grain opacity-60" aria-hidden="true" />
        <div className="container-page relative grid items-center gap-12 py-12 lg:grid-cols-12 lg:gap-10 lg:py-20">
          <div className="lg:col-span-7">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-forest-900/10 bg-paper px-3 py-1.5 text-xs font-semibold text-forest-800 shadow-sm">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-forest-900 text-cream">
                <Leaf className="h-3 w-3" />
              </span>
              Food rescue intelligence for Kathmandu Valley
            </div>
            <h1 className="text-balance font-display text-[2.65rem] font-semibold leading-[1.03] tracking-[-0.03em] text-forest-950 sm:text-6xl lg:text-[4.35rem]">
              Good food shouldn’t
              <br />
              end up as <span className="font-light italic text-forest-600">waste.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[1.0625rem] leading-relaxed text-stone-600 sm:text-lg">
              FoodBridge predicts surplus before it becomes waste, matches it with the right nearby recipient, routes a volunteer to collect it, and sends anything unsafe to a responsible processing pathway.
            </p>
            <p className="mt-3 max-w-xl text-sm font-semibold text-forest-800">Turning surplus into shared resources.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/login" className="btn-primary btn-lg">
                Explore the live platform <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#workflow" className="btn-secondary btn-lg">
                See the rescue workflow
              </a>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-stone-500">
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-forest-600" /> Four role-based workspaces</span>
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-forest-600" /> Working end-to-end workflow</span>
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-forest-600" /> Demo data clearly labelled</span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative">
              <div className="absolute -right-8 -top-8 hidden h-40 w-40 rounded-full border border-forest-900/10 lg:block" aria-hidden="true" />
              <div className="absolute -bottom-6 -left-6 hidden h-24 w-24 rounded-2xl bg-clay-500/10 lg:block" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-[1.75rem] bg-forest-950 p-6 text-cream shadow-lift sm:p-7">
                <div className="pointer-events-none absolute inset-0 grain opacity-20" aria-hidden="true" />
                <svg className="pointer-events-none absolute -right-8 top-20 w-64 text-forest-700/35" viewBox="0 0 300 120" fill="none" aria-hidden="true">
                  <path d="M4 110C55 18 245 18 296 110" stroke="currentColor" strokeWidth="2" />
                  <path d="M42 110C82 48 218 48 258 110" stroke="currentColor" strokeWidth="2" strokeDasharray="4 7" />
                  <path d="M92 110C112 76 188 76 208 110" stroke="currentColor" strokeWidth="2" />
                </svg>
                <div className="relative flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-forest-200/60">Measured on FoodBridge</p>
                    <p className="mt-1 font-display text-xl font-semibold">Live rescue ledger</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-forest-100">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" /> From database
                  </span>
                </div>

                {impactError && (
                  <div className="relative mt-6 rounded-xl border border-white/10 bg-white/[0.06] p-4 text-sm text-forest-100">
                    Live impact is unavailable right now. Start the API to load measured platform totals.
                  </div>
                )}
                {!impact && !impactError && (
                  <div className="relative mt-6 space-y-3">
                    <div className="skeleton h-24 bg-white/10" />
                    <div className="grid grid-cols-2 gap-3">
                      <div className="skeleton h-20 bg-white/10" />
                      <div className="skeleton h-20 bg-white/10" />
                    </div>
                  </div>
                )}
                {impact && (
                  <>
                    <div className="relative mt-6 rounded-2xl border border-white/10 bg-white/[0.06] p-5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-200/60">Confirmed received by recipients</p>
                      <div className="mt-1 flex items-end gap-2.5">
                        <span className="font-display text-5xl font-semibold leading-none tracking-tight">{kg(impact.distributed_kg, 0)}</span>
                        <span className="pb-1 text-xs text-forest-200/70">successfully distributed</span>
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-forest-100/70">
                        ≈ {impact.meals_equivalent.toLocaleString('en-IN')} meals at 0.5 kg per meal · {impact.completed_donations} confirmed {impact.completed_donations === 1 ? 'donation' : 'donations'}
                      </p>
                    </div>
                    <div className="relative mt-3 grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                        <p className="font-display text-2xl font-semibold">{impact.active_listings}</p>
                        <p className="mt-1 text-[11px] leading-snug text-forest-200/65">available now</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                        <p className="font-display text-2xl font-semibold">{impact.verified_ngos}</p>
                        <p className="mt-1 text-[11px] leading-snug text-forest-200/65">verified recipient NGOs</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                        <p className="font-display text-2xl font-semibold">{kg(impact.redirected_kg, 0).replace(' kg', '')}<span className="ml-0.5 text-sm font-normal text-forest-200/70">kg</span></p>
                        <p className="mt-1 text-[11px] leading-snug text-forest-200/65">routed to processing</p>
                      </div>
                    </div>

                    <div className="relative mt-6">
                      <div className="mb-2.5 flex items-center justify-between">
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-forest-200/55">Available on ShareShelf</p>
                        <Link to="/login" className="inline-flex items-center gap-1 text-[11px] font-bold text-cream/85 hover:text-cream">
                          Open map <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                      {impact.active_listing_preview.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-white/15 px-4 py-4 text-xs leading-relaxed text-forest-100/70">
                          No surplus is listed right now. Sign in as a demo donor to publish the first listing.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {impact.active_listing_preview.map((item) => (
                            <div key={item.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cream/10 text-amber-100">
                                <Utensils className="h-4 w-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[0.8125rem] font-bold text-cream">{item.title}</p>
                                <p className="truncate text-[11px] text-forest-200/65">{item.donor_name} · {item.area}</p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="text-[0.8125rem] font-bold text-cream">{kg(item.quantity_kg, 0)}</p>
                                <p className="text-[10px] text-forest-200/60">{formatDateTime(item.safe_deadline, false)}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <p className="relative mt-5 text-[10px] leading-relaxed text-forest-200/45">
                      Includes {kg(impact.demo_completed_kg, 0)} from clearly labelled demo donations and {kg(impact.real_completed_kg, 0)} from other records. Listed food is never counted as rescued.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem */}
      <section id="problem" className="border-y border-forest-900/[0.07] bg-paper py-20 sm:py-24">
        <div className="container-page">
          <Reveal className="max-w-3xl">
            <p className="eyebrow mb-3">The problem is not a lack of food</p>
            <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] text-forest-950 sm:text-5xl">
              Every day, edible surplus and empty plates sit a few kilometres apart.
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-stone-600">
              Bakeries, kitchens, and groceries rarely know what they will have left over, who can actually accept it, or how to get it there before the safe window closes. FoodBridge closes that gap as one connected system.
            </p>
          </Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[
              { icon: Clock3, title: 'Surplus is discovered too late', text: 'By the time a business thinks to donate, the safe collection window is often hours or minutes from closing — and recipients have already planned their meals.' },
              { icon: HandHeartIcon, title: 'The right recipient is hard to find', text: 'A nearby shelter may not accept chilled food. A food bank may be full. Matching needs to account for category, storage, capacity, distance, and deadline together.' },
              { icon: Recycle, title: 'Unsuitable food has nowhere clear to go', text: 'Not every item can be donated. Without a structured safety screen, edible food is thrown away and genuinely unsuitable food risks entering the wrong channel.' },
            ].map((item, index) => (
              <Reveal key={item.title} delay={index * 0.08}>
                <div className="card-flat h-full p-6 sm:p-7">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-900 text-cream">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-xl font-semibold text-forest-950">{item.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-stone-600">{item.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Platform */}
      <section id="platform" className="py-20 sm:py-24">
        <div className="container-page">
          <Reveal className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <p className="eyebrow mb-3">One platform, five connected systems</p>
              <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] text-forest-950 sm:text-5xl">
                Not five disconnected tools. One continuous rescue loop.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-stone-600">
              A listing created by a donor flows through prediction and matching into requests, routing, delivery, receipt confirmation, and verified impact.
            </p>
          </Reveal>

          <div className="mt-10 overflow-hidden rounded-2xl border border-forest-900/10 bg-forest-950 p-5 text-cream sm:p-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.8125rem] font-semibold">
              {['WasteWise predicts', 'Matching ranks NGOs', 'ShareShelf shows supply', 'RouteRescue moves it', 'Recipient confirms receipt', 'Analytics counts it'].map((step, index) => (
                <span key={step} className="inline-flex items-center gap-3">
                  <span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5">{step}</span>
                  {index < 5 && <ArrowRight className="h-3.5 w-3.5 text-forest-300" />}
                </span>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/10 pt-4 text-[0.8125rem] text-forest-100/75">
              <span className="inline-flex items-center gap-2 rounded-full bg-clay-500/20 px-3 py-1.5 font-semibold text-clay-100">
                <Recycle className="h-3.5 w-3.5" /> FoodCycle fallback
              </span>
              <span>If food cannot be donated, it is screened and redirected to composting, biogas, or another documented pathway — never silently discarded.</span>
            </div>
          </div>

          <div className="mt-5 grid gap-5 md:grid-cols-2 lg:grid-cols-6">
            {MODULES.map((module, index) => (
              <Reveal key={module.name} delay={index * 0.05} className={index < 2 ? 'lg:col-span-3' : 'lg:col-span-2'}>
                <div className="card group flex h-full flex-col p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift sm:p-7">
                  <div className="flex items-start justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-50 text-forest-800 transition group-hover:bg-forest-900 group-hover:text-cream">
                      <module.icon className="h-[22px] w-[22px]" />
                    </span>
                    <span className="font-display text-2xl font-light text-forest-900/20">{module.number}</span>
                  </div>
                  <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.18em] text-forest-600">{module.kicker}</p>
                  <h3 className="mt-1 text-2xl font-semibold text-forest-950">{module.name}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-stone-600">{module.description}</p>
                  <ul className="mt-5 space-y-2 border-t border-forest-900/[0.07] pt-4">
                    {module.points.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-[0.8125rem] leading-snug text-stone-600">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-600" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Workflow */}
      <section id="workflow" className="border-y border-forest-900/[0.07] bg-forest-950 py-20 text-cream sm:py-24">
        <div className="container-page">
          <Reveal className="max-w-3xl">
            <p className="mb-3 text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-forest-300">The end-to-end rescue</p>
            <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] sm:text-5xl">From a bakery’s surplus to a confirmed meal.</h2>
            <p className="mt-5 text-base leading-relaxed text-forest-100/70">
              Every step is stored as a real status in the database. Nothing is marked rescued until the recipient confirms receipt.
            </p>
          </Reveal>
          <div className="mt-12 grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
            {WORKFLOW.map((step, index) => (
              <Reveal key={step.title} delay={index * 0.06}>
                <div className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-cream">
                      <step.icon className="h-5 w-5" />
                    </span>
                    {index < WORKFLOW.length - 1 && <span className="mt-2 hidden h-full w-px bg-white/10 lg:block" aria-hidden="true" />}
                  </div>
                  <div className="pb-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-forest-300">Step {String(index + 1).padStart(2, '0')}</p>
                    <h3 className="mt-1.5 text-xl font-semibold">{step.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-forest-100/65">{step.text}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-12">
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-clay-500/25 bg-clay-500/10 p-5 sm:flex-row sm:items-center sm:p-6">
              <div className="flex items-start gap-3">
                <Recycle className="mt-0.5 h-5 w-5 shrink-0 text-clay-100" />
                <div>
                  <p className="font-bold text-cream">When donation isn’t the right answer</p>
                  <p className="mt-1 text-sm leading-relaxed text-forest-100/70">FoodCycle recommends an approved composting, biogas, or residual pathway and records the quantity separately from rescued food.</p>
                </div>
              </div>
              <Link to="/login" className="btn bg-cream text-forest-950 hover:bg-white">
                Try the demo <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="py-20 sm:py-24">
        <div className="container-page">
          <Reveal className="max-w-3xl">
            <p className="eyebrow mb-3">Built for every hand in the chain</p>
            <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] text-forest-950 sm:text-5xl">Four roles. One shared source of truth.</h2>
            <p className="mt-5 text-base leading-relaxed text-stone-600">
              Each workspace shows only what that role needs — and only what it is authorised to change.
            </p>
          </Reveal>
          <div className="mt-11 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ROLES.map((role, index) => (
              <Reveal key={role.role} delay={index * 0.06}>
                <div className="card-flat flex h-full flex-col p-6">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${role.accent}`}>
                    <role.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-xl font-semibold text-forest-950">{role.role}</h3>
                  <p className="mt-2.5 flex-1 text-sm leading-relaxed text-stone-600">{role.text}</p>
                  <Link to="/login" className="link mt-5 inline-flex items-center gap-1.5 text-sm">
                    Open demo workspace <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Responsible by design */}
      <section className="border-y border-forest-900/[0.07] bg-paper py-20 sm:py-24">
        <div className="container-page grid gap-12 lg:grid-cols-12">
          <Reveal className="lg:col-span-5">
            <p className="eyebrow mb-3">Responsible by design</p>
            <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] text-forest-950 sm:text-[2.75rem]">
              Real software, honest claims.
            </h2>
            <p className="mt-5 text-base leading-relaxed text-stone-600">
              FoodBridge is built as a working platform, not a slideshow. Where a capability has limits, the interface and documentation say so plainly.
            </p>
            <Link to="/register" className="btn-primary mt-7">
              Create an organization account <ArrowRight className="h-4 w-4" />
            </Link>
          </Reveal>
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {[
              { icon: ShieldCheck, title: 'Human safety comes first', text: 'FoodCycle is decision support, never a safety certificate. A trained person inspects every donation and local food-safety rules always take priority.' },
              { icon: Database, title: 'No invented impact', text: 'Every metric is derived from database records. Listed food is never counted as rescued; only recipient-confirmed receipts are.' },
              { icon: Route, title: 'Honest routing limits', text: 'RouteRescue sequences one vehicle at a time. When OSRM is unreachable it falls back to a clearly labelled distance and time estimate — no live-traffic claims.' },
              { icon: Users, title: 'Access is role-scoped', text: 'A donor cannot edit another donor’s listing. Recipients only confirm their own receipts. Administrators act through audited moderation tools.' },
            ].map((item, index) => (
              <Reveal key={item.title} delay={index * 0.05}>
                <div className="h-full rounded-2xl border border-forest-900/10 bg-cream/60 p-5">
                  <item.icon className="h-5 w-5 text-forest-700" />
                  <h3 className="mt-4 text-lg font-semibold text-forest-950">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">{item.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 sm:py-20">
        <div className="container-page">
          <div className="relative overflow-hidden rounded-[2rem] bg-forest-900 px-6 py-12 text-cream sm:px-12 sm:py-16">
            <div className="pointer-events-none absolute inset-0 grain opacity-20" aria-hidden="true" />
            <svg className="pointer-events-none absolute -bottom-8 right-0 w-[520px] text-forest-700/50" viewBox="0 0 520 160" fill="none" aria-hidden="true">
              <path d="M10 150C90 30 430 30 510 150" stroke="currentColor" strokeWidth="2" />
              <path d="M80 150C140 70 380 70 440 150" stroke="currentColor" strokeWidth="2" strokeDasharray="5 8" />
              <path d="M160 150C190 105 330 105 360 150" stroke="currentColor" strokeWidth="2" />
            </svg>
            <div className="relative max-w-2xl">
              <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-forest-300">See it working today</p>
              <h2 className="mt-3 text-balance font-display text-4xl font-semibold leading-[1.06] sm:text-5xl">
                Ready to turn surplus into shared resources?
              </h2>
              <p className="mt-5 text-base leading-relaxed text-cream/75">
                Sign in to a seeded demo role and follow a bakery’s surplus from listing to confirmed delivery — or create a new account and build your own workflow.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/login" className="btn bg-cream text-forest-950 hover:bg-white btn-lg">
                  Sign in to the demo <ArrowRight className="h-4 w-4" />
                </Link>
                <Link to="/register" className="btn border border-white/20 bg-transparent text-cream hover:bg-white/10 btn-lg">
                  Create an account
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-forest-900/[0.07] bg-paper py-10">
        <div className="container-page flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
          <div className="max-w-md">
            <Logo />
            <p className="mt-3 text-sm leading-relaxed text-stone-500">Turning surplus into shared resources. An intelligent food rescue and waste management platform for the Kathmandu Valley.</p>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm font-semibold text-stone-600">
            <a href="#platform" className="hover:text-forest-950">Platform</a>
            <a href="#workflow" className="hover:text-forest-950">Workflow</a>
            <Link to="/login" className="hover:text-forest-950">Sign in</Link>
            <Link to="/register" className="hover:text-forest-950">Register</Link>
          </div>
        </div>
        <div className="container-page mt-8 flex flex-col justify-between gap-2 border-t border-forest-900/[0.07] pt-6 text-xs text-stone-500 sm:flex-row">
          <p>© {new Date().getFullYear()} FoodBridge · Built for Arbiter Hacks V1 — Rethinking Waste track.</p>
          <p>Demo organizations and listings are fictional and clearly labelled. No real-world partnerships are implied.</p>
        </div>
      </footer>
    </div>
  )
}

function HandHeartIcon({ className }: { className?: string }) {
  return <HeartHandshake className={className} />
}
