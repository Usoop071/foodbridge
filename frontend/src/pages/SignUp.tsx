import { Link, Navigate } from 'react-router-dom'
import { SignUp } from '@clerk/react'
import { AuthLayout } from '../components/AuthLayout'
import { LoadingBlock } from '../components/ui'
import { homeForRole, useAuth } from '../context/AuthContext'
import { appPath } from '../lib/paths'

export default function SignUpPage() {
  const { user, loading, isSignedIn, needsOnboarding } = useAuth()

  if (!loading && user) return <Navigate to={homeForRole(user.role)} replace />
  if (!loading && isSignedIn && needsOnboarding) return <Navigate to="/onboarding" replace />

  return (
    <AuthLayout mode="sign-up">
      <div className="mb-6">
        <p className="eyebrow mb-2">Join FoodBridge</p>
        <h2 className="text-3xl font-semibold text-forest-950 sm:text-4xl">Create your account</h2>
        <p className="mt-2 text-sm text-stone-600">
          Already have an account? <Link to="/sign-in" className="link">Sign in</Link>
        </p>
      </div>
      {loading ? (
        <LoadingBlock label="Checking your session…" />
      ) : (
        <div className="flex justify-center sm:justify-start">
          <SignUp
            routing="path"
            path={appPath('/sign-up')}
            signInUrl={appPath('/sign-in')}
            fallbackRedirectUrl={appPath('/onboarding')}
          />
        </div>
      )}
    </AuthLayout>
  )
}
