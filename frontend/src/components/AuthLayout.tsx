import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Logo } from './Logo'

export function AuthLayout({
  mode,
  children,
}: {
  mode: 'sign-in' | 'sign-up'
  children: ReactNode
}) {
  const isSignUp = mode === 'sign-up'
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
          <p className="text-[0.6875rem] font-bold uppercase tracking-[0.2em] text-forest-300">
            {isSignUp ? 'Join FoodBridge' : 'Sign in to FoodBridge'}
          </p>
          <h1 className="mt-4 text-balance font-display text-5xl font-semibold leading-[1.05] xl:text-[3.5rem]">
            Surplus has a next step. <span className="font-light italic text-forest-200">Let’s find it.</span>
          </h1>
          <p className="mt-6 text-base leading-relaxed text-forest-100/70">
            One shared rescue workflow for donors, NGOs, volunteers, and admins.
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
          Demo workspaces use fictional Kathmandu organizations.
        </p>
      </div>

      {/* Right panel */}
      <div className="flex flex-col lg:col-span-7">
        <div className="flex items-center justify-between p-5 lg:hidden">
          <Logo />
          <Link to="/" className="btn-ghost btn-sm"><ArrowLeft className="h-4 w-4" /> Home</Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:px-12">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="w-full max-w-lg"
          >
            {children}
            <p className="mt-6 flex items-start gap-2 rounded-xl bg-forest-50 px-3.5 py-3 text-xs leading-relaxed text-forest-800">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Authentication, email verification, and sessions are securely managed by Clerk. Demo data is fictional.</span>
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
