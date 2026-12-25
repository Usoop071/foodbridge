import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Building2,
  CheckCircle2,
  Compass,
  HeartHandshake,
  Leaf,
  MapPinned,
  PackageCheck,
  Recycle,
  Route,
  ShieldCheck,
  Truck,
  Utensils,
} from 'lucide-react'
import { Logo } from '../components/Logo'
import { api } from '../lib/api'
import { formatDateTime, kg } from '../lib/format'
import type { PublicImpact } from '../types'

const MODULES = [
  {
    number: '01',
    name: 'WasteWise',
    kicker: 'Surplus prediction',
    icon: BrainCircuit,
    description: 'Forecasts each business’s likely unsold surplus for the day ahead.',
  },
  {
    number: '02',
    name: 'Matching',
    kicker: 'Recipient ranking',
    icon: HeartHandshake,
    description: 'Ranks nearby NGOs by category, distance, capacity, deadline, and storage.',
  },
  {
    number: '03',
    name: 'ShareShelf',
    kicker: 'Community food map',
    icon: MapPinned,
    description: 'Shows available surplus and verified organizations across the valley.',
  },
  {
    number: '04',
    name: 'RouteRescue',
    kicker: 'Collection routing',
    icon: Route,
    description: 'Sequences one volunteer’s approved pickups by safe deadline.',
  },
  {
    number: '05',
    name: 'FoodCycle',
    kicker: 'Waste decision engine',
    icon: Recycle,
    description: 'Screens food for donation review, inspection, or a responsible waste pathway.',
  },
]

const WORKFLOW = [
  { title: 'Publish surplus', text: 'A bakery lists 30 bread packets with a safe collection deadline.', icon: Utensils },
  { title: 'Flag urgency', text: 'WasteWise marks the listing as time-sensitive.', icon: BrainCircuit },
  { title: 'Match nearby NGOs', text: 'Verified recipients are ranked by fit and distance.', icon: HeartHandshake },
  { title: 'Request and approve', text: 'An NGO requests; the donor approves one recipient.', icon: PackageCheck },
  { title: 'Plan the rescue', text: 'RouteRescue assigns a volunteer and a pickup route.', icon: Route },
  { title: 'Confirm receipt', text: 'Recipient confirmation records the food as rescued.', icon: CheckCircle2 },
]

const ROLES = [
  { role: 'Food donors', icon: Building2, text: 'Publish surplus, approve requests, and track impact.', accent: 'bg-amber-50 text-amber-600' },
  { role: 'NGOs & recipients', icon: Compass, text: 'Find suitable food nearby, request it, and confirm receipt.', accent: 'bg-forest-50 text-forest-700' },
  { role: 'Volunteers', icon: Truck, text: 'Accept runs, follow the route, and confirm each handover.', accent: 'bg-clay-50 text-clay-600' },
  { role: 'Administrators', icon: ShieldCheck, text: 'Verify organizations, moderate listings, and review reports.', accent: 'bg-stone-100 text-stone-700' },
]

const PRINCIPLES = ['Human inspection required', 'Confirmed receipts only', 'Role-scoped access', 'Honest routing limits']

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
            <a href="#workflow" className="transition hover:text-forest-950">How it works</a>
            <a href="#platform" className="transition hover:text-forest-950">Platform</a>
            <a href="#roles" className="transition hover:text-forest-950">For teams</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/sign-in" className="btn-ghost btn-sm sm:px-4 sm:py-2.5 sm:text-sm">Sign in</Link>
            <Link to="/sign-up" className="btn-primary btn-sm sm:px-4 sm:py-2.5 sm:text-sm">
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
              Food rescue for Kathmandu Valley
            </div>
            <h1 className="text-balance font-display text-[2.65rem] font-semibold leading-[1.03] tracking-[-0.03em] text-forest-950 sm:text-6xl lg:text-[4.35rem]">
              Good food shouldn’t
              <br />
              end up as <span className="font-light italic text-forest-600">waste.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[1.0625rem] leading-relaxed text-stone-600 sm:text-lg">
              Predict surplus, match nearby recipients, and route every rescue to a confirmed handover.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/sign-in" className="btn-primary btn-lg">
                Explore the platform <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#workflow" className="btn-secondary btn-lg">
                See how it works
              </a>
            </div>
            <p className="mt-6 text-xs font-semibold text-stone-500">Four role workspaces · Confirmed handovers only · Demo data labelled</p>
          </div>

          <div className="lg:col-span-5">
            <div className="relative">
              <div className="absolute -right-8 -top-8 hidden h-40 w-40 rounded-full border border-forest-900/10 lg:block" aria-hidden="true" />
              <div className="absolute -bottom-6 -left-6 hidden h-24 w-24 rounded-2xl bg-clay-500/10 lg:block" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-[1.75rem] bg-forest-950 p-6 text-cream shadow-lift sm:p-7">
                <div className="pointer-events-none absolute inset-0 grain opacity-20" aria-hidden="true" />
                <div className="relative flex items-center justify-between gap-3">
                  <p className="font-display text-xl font-semibold">Live rescue ledger</p>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-forest-100">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" /> Live
                  </span>
                </div>

                {impactError && (
                  <div className="relative mt-6 rounded-xl border border-white/10 bg-white/[0.06] p-4 text-sm text-forest-100">
                    Live impact is unavailable right now.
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
                    <div className="relative mt-5 rounded-2xl border border-white/10 bg-white/[0.06] p-5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-200/60">Confirmed distributed</p>
                      <div className="mt-1 flex items-end gap-2.5">
                        <span className="font-display text-5xl font-semibold leading-none tracking-tight">{kg(impact.distributed_kg, 0)}</span>
                        <span className="pb-1 text-xs text-forest-200/70">recipient-confirmed</span>
                      </div>
                      <p className="mt-3 text-xs text-forest-100/70">
                        ≈ {impact.meals_equivalent.toLocaleString('en-IN')} meals · {impact.completed_donations} confirmed {impact.completed_donations === 1 ? 'donation' : 'donations'}
                      </p>
                    </div>
                    <div className="relative mt-3 grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                        <p className="font-display text-2xl font-semibold">{impact.active_listings}</p>
                        <p className="mt-1 text-[11px] leading-snug text-forest-200/65">available now</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                        <p className="font-display text-2xl font-semibold">{impact.verified_ngos}</p>
                        <p className="mt-1 text-[11px] leading-snug text-forest-200/65">verified NGOs</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                        <p className="font-display text-2xl font-semibold">{kg(impact.redirected_kg, 0).replace(' kg', '')}<span className="ml-0.5 text-sm font-normal text-forest-200/70">kg</span></p>
                        <p className="mt-1 text-[11px] leading-snug text-forest-200/65">redirected</p>
                      </div>
                    </div>

                    <div className="relative mt-5">
                      <div className="mb-2.5 flex items-center justify-between">
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-forest-200/55">Available now</p>
                        <Link to="/sign-in" className="inline-flex items-center gap-1 text-[11px] font-bold text-cream/85 hover:text-cream">
                          Open map <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                      {impact.active_listing_preview.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-white/15 px-4 py-4 text-xs text-forest-100/70">
                          No surplus is listed right now.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {impact.active_listing_preview.slice(0, 2).map((item) => (
                            <div key={item.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cream/10 text-amber-100">
                                <Utensils className="h-4 w-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[0.8125rem] font-bold text-cream">{item.title}</p>
                                <p className="truncate text-[11px] text-forest-200/65">{item.area}</p>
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
                    <p className="relative mt-4 text-[10px] leading-relaxed text-forest-200/45">
                      Includes {kg(impact.demo_completed_kg, 0)} demo and {kg(impact.real_completed_kg, 0)} other confirmed. Listed food is never counted as rescued.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow */}
      <section id="workflow" className="border-y border-forest-900/[0.07] bg-forest-950 py-20 text-cream sm:py-24">
        <div className="container-page">
          <Reveal className="max-w-3xl">
            <p className="mb-3 text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-forest-300">The rescue loop</p>
            <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] sm:text-5xl">From bakery surplus to a confirmed meal.</h2>
            <p className="mt-4 text-base leading-relaxed text-forest-100/70">Nothing counts as rescued until the recipient confirms receipt.</p>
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
                    <p className="mt-1.5 text-sm leading-relaxed text-forest-100/65">{step.text}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-10">
            <p className="flex items-start gap-2.5 rounded-xl border border-clay-500/25 bg-clay-500/10 px-4 py-3 text-sm text-forest-100/80">
              <Recycle className="mt-0.5 h-4 w-4 shrink-0 text-clay-100" />
              Unsuitable food is screened by FoodCycle and redirected to a documented processing pathway.
            </p>
          </Reveal>
        </div>
      </section>

      {/* Platform */}
      <section id="platform" className="py-20 sm:py-24">
        <div className="container-page">
          <Reveal className="max-w-3xl">
            <p className="eyebrow mb-3">One connected system</p>
            <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] text-forest-950 sm:text-5xl">Five tools. One rescue loop.</h2>
          </Reveal>

          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-6">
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
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">{module.description}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="border-y border-forest-900/[0.07] bg-paper py-20 sm:py-24">
        <div className="container-page">
          <Reveal className="max-w-3xl">
            <p className="eyebrow mb-3">Built for every hand in the chain</p>
            <h2 className="text-balance font-display text-4xl font-semibold leading-[1.08] text-forest-950 sm:text-5xl">Four roles. One shared workflow.</h2>
          </Reveal>
          <div className="mt-11 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ROLES.map((role, index) => (
              <Reveal key={role.role} delay={index * 0.06}>
                <div className="card-flat flex h-full flex-col p-6">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${role.accent}`}>
                    <role.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-xl font-semibold text-forest-950">{role.role}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600">{role.text}</p>
                  <Link to="/sign-in" className="link mt-5 inline-flex items-center gap-1.5 text-sm">
                    Open workspace <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-10">
            <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-2xl border border-forest-900/10 bg-cream/60 px-5 py-4 text-sm font-semibold text-forest-900">
              {PRINCIPLES.map((item) => (
                <span key={item} className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-forest-600" /> {item}
                </span>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 sm:py-20">
        <div className="container-page">
          <div className="relative overflow-hidden rounded-[2rem] bg-forest-900 px-6 py-12 text-cream sm:px-12 sm:py-16">
            <div className="pointer-events-none absolute inset-0 grain opacity-20" aria-hidden="true" />
            <div className="relative max-w-2xl">
              <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-forest-300">Try it live</p>
              <h2 className="mt-3 text-balance font-display text-4xl font-semibold leading-[1.06] sm:text-5xl">
                See the rescue loop in action.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-cream/75">
                Sign in to your workspace, or create a FoodBridge profile for your organization.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/sign-in" className="btn bg-cream text-forest-950 hover:bg-white btn-lg">
                  Sign in to FoodBridge <ArrowRight className="h-4 w-4" />
                </Link>
                <Link to="/sign-up" className="btn border border-white/20 bg-transparent text-cream hover:bg-white/10 btn-lg">
                  Create an account
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-forest-900/[0.07] bg-paper py-8">
        <div className="container-page flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <Logo />
          <p className="text-xs text-stone-500">
            Demo organizations and listings are fictional. © {new Date().getFullYear()} FoodBridge.
          </p>
        </div>
      </footer>
    </div>
  )
}
