import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react'
import { Logo, LogoMark } from '../components/Logo'
import { useAuth, homeForRole } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, ROLE_LABELS } from '../lib/constants'
import { errorMessage } from '../lib/format'
import type { Role } from '../types'

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState<string | null>(null)

  if (user) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : homeForRole(user.role)} replace />
  }

  async function doLogin(loginEmail: string, loginPassword: string, label: string) {
    setError('')
    setLoading(label)
    try {
      const loggedIn = await login(loginEmail, loginPassword)
      const from = (location.state as { from?: string } | null)?.from
      toast.success(`Welcome back, ${loggedIn.full_name.split(' ')[0]}.`)
      navigate(from && from !== '/login' ? from : homeForRole(loggedIn.role), { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(null)
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    await doLogin(email.trim(), password, 'form')
  }

  async function quickLogin(role: Role, demoEmail: string) {
    setEmail(demoEmail)
    setPassword(DEMO_PASSWORD)
    await doLogin(demoEmail, DEMO_PASSWORD, role)
  }

  return (
    <div className="grid min-h-screen bg-cream lg:grid-cols-12">
      {/* Left brand panel */}
      <div className="relative hidden overflow-hidden bg-forest-950 p-10 text-cream lg:col-span-5 lg:flex lg:flex-col xl:p-14">
        <div className="pointer-events-none absolute inset-0 grain opacity-20" aria-hidden="true" />
        <svg className="pointer-events-none absolute -bottom-10 -left-10 w-[110%] text-forest-800/50" viewBox="0 0 600 260" fill="none" aria-hidden="true">
          <path d="M10 250C110 45 490 45 590 250" stroke="currentColor" strokeWidth="2" />
          <path d="M95 250C165 115 435 115 505 250" stroke="currentColor" strokeWidth="2" strokeDasharray="5 9" />
          <path d="M190 250C225 190 375 190 410 250" stroke="currentColor" strokeWidth="2" />
        </svg>
        <div className="relative flex items-center justify-between">
          <Logo dark />
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest-100/70 transition hover:text-cream">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to home
          </Link>
        </div>

        <div className="relative my-auto max-w-md py-12">
          <p className="text-[0.6875rem] font-bold uppercase tracking-[0.2em] text-forest-300">Sign in to FoodBridge</p>
          <h1 className="mt-4 text-balance font-display text-5xl font-semibold leading-[1.05] xl:text-[3.5rem]">
            Surplus has a next step. <span className="font-light italic text-forest-200">Let’s find it.</span>
          </h1>
          <p className="mt-6 text-base leading-relaxed text-forest-100/70">
            One workspace for donors, recipient NGOs, volunteers, and administrators — connected by a single, auditable rescue workflow.
          </p>
          <div className="mt-10 grid grid-cols-2 gap-3">
            {[
              ['Predict', 'WasteWise surplus forecasts'],
              ['Match', 'Explainable recipient ranking'],
              ['Route', 'Deadline-aware collections'],
              ['Prove', 'Confirmed impact only'],
            ].map(([title, text]) => (
              <div key={title} className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3.5">
                <p className="text-sm font-bold text-cream">{title}</p>
                <p className="mt-1 text-xs leading-snug text-forest-200/60">{text}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs leading-relaxed text-forest-200/45">
          Demo workspaces contain fictional Kathmandu organizations. Seeded records are labelled as demo throughout the platform.
        </p>
      </div>

      {/* Right form */}
      <div className="flex flex-col lg:col-span-7">
        <div className="flex items-center justify-between p-5 lg:hidden">
          <Logo />
          <Link to="/" className="btn-ghost btn-sm"><ArrowLeft className="h-4 w-4" /> Home</Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:px-12">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="w-full max-w-lg">
            <div className="mb-7">
              <p className="eyebrow mb-2">Welcome back</p>
              <h2 className="text-3xl font-semibold text-forest-950 sm:text-4xl">Sign in to your workspace</h2>
              <p className="mt-2 text-sm text-stone-600">
                New to FoodBridge? <Link to="/register" className="link">Create an account</Link>
              </p>
            </div>

            {error && (
              <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
                {error}
              </div>
            )}

            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-email" className="label">Email address</label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="input"
                  placeholder="you@organisation.org"
                  required
                />
              </div>
              <div>
                <label htmlFor="login-password" className="label">Password</label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="input pr-11"
                    placeholder="Enter your password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-stone-500 hover:bg-forest-50 hover:text-forest-900"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading !== null} className="btn-primary btn-lg w-full">
                {loading === 'form' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
                {loading === 'form' ? 'Signing in…' : 'Sign in'}
              </button>
            </form>

            <div className="my-7 flex items-center gap-3">
              <span className="h-px flex-1 bg-forest-900/10" />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-stone-400">Or explore with a demo role</span>
              <span className="h-px flex-1 bg-forest-900/10" />
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.role}
                  type="button"
                  onClick={() => quickLogin(account.role, account.email)}
                  disabled={loading !== null}
                  className="group flex items-start gap-3 rounded-xl border border-forest-900/10 bg-paper px-4 py-3.5 text-left transition hover:-translate-y-0.5 hover:border-forest-900/25 hover:shadow-card disabled:cursor-wait disabled:opacity-60"
                >
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-forest-900 text-cream">
                    {loading === account.role ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogoMark className="h-5 w-5 text-forest-900" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-forest-950">{ROLE_LABELS[account.role]}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-forest-800" />
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-stone-500">{account.blurb}</span>
                    <span className="mt-1.5 block truncate font-mono text-[10px] text-forest-700">{account.email}</span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-forest-50 px-3.5 py-3 text-xs leading-relaxed text-forest-800">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                All demo accounts use the password <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold">{DEMO_PASSWORD}</code>. Demo data is fictional and clearly labelled.
              </span>
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
