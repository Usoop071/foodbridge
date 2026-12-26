import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth, homeForRole } from '../context/AuthContext'
import { appPath } from '../lib/paths'
import type { Role } from '../types'
import { ErrorState, LoadingBlock } from './ui'

export function ProtectedRoute({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading, isSignedIn, needsOnboarding, accountError, refreshUser, logout } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream">
        <LoadingBlock label="Checking your session…" />
      </div>
    )
  }
  if (!user) {
    if (accountError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-cream px-5">
          <div className="card w-full max-w-lg p-5">
            <ErrorState message={accountError} onRetry={() => void refreshUser()} />
            <div className="flex justify-center pb-4">
              <button type="button" onClick={() => void logout()} className="btn-secondary btn-sm">
                Sign out
              </button>
            </div>
          </div>
        </div>
      )
    }
    if (isSignedIn && needsOnboarding) {
      return <Navigate to="/onboarding" replace />
    }
    const from = `${location.pathname}${location.search}`
    const signInUrl = from && from !== '/dashboard' ? `/sign-in?redirect_url=${encodeURIComponent(appPath(from))}` : '/sign-in'
    return <Navigate to={signInUrl} replace />
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={homeForRole(user.role)} replace />
  }
  return <>{children}</>
}
