import { Link, Navigate } from 'react-router-dom'
import { SignIn } from '@clerk/react'
import { AuthLayout } from '../components/AuthLayout'
import { LoadingBlock } from '../components/ui'
import { homeForRole, useAuth } from '../context/AuthContext'
import { appPath } from '../lib/paths'

export default function Login() {
  const { user, loading, isSignedIn, needsOnboarding } = useAuth()

  if (!loading && user) return <Navigate to={homeForRole(user.role)} replace />
  if (!loading && isSignedIn && needsOnboarding) return <Navigate to="/onboarding" replace />

  return (
    <AuthLayout mode="sign-in">
      <div className="mb-6">
        <p className="eyebrow mb-2">Welcome back</p>
        <h2 className="text-3xl font-semibold text-forest-950 sm:text-4xl">Sign in to your workspace</h2>
        <p className="mt-2 text-sm text-stone-600">
          New to FoodBridge? <Link to="/sign-up" className="link">Create an account</Link>
        </p>
      </div>
      {loading ? (
        <LoadingBlock label="Checking your session…" />
      ) : (
        <div className="flex justify-center sm:justify-start">
          <SignIn
            routing="path"
            path={appPath('/sign-in')}
            signInUrl={appPath('/sign-in')}
            signUpUrl={appPath('/sign-up')}
            fallbackRedirectUrl={appPath('/dashboard')}
          />
        </div>
      )}
    </AuthLayout>
  )
}
