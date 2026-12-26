import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth as useClerkAuth, useClerk } from '@clerk/react'
import { ApiError, api, setTokenProvider } from '../lib/api'
import { appPath } from '../lib/paths'
import type { Role, User } from '../types'

interface AuthContextValue {
  user: User | null
  loading: boolean
  isSignedIn: boolean
  needsOnboarding: boolean
  accountError: string
  register: (payload: Record<string, unknown>) => Promise<User>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function homeForRole(role: Role): string {
  return role === 'admin' ? '/admin' : '/dashboard'
}

function profileMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { getToken, isLoaded, isSignedIn, userId } = useClerkAuth()
  const { signOut } = useClerk()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [needsOnboarding, setNeedsOnboarding] = useState(false)
  const [accountError, setAccountError] = useState('')

  // Let the API client ask Clerk for the current session token.
  useEffect(() => {
    setTokenProvider(async () => (await getToken()) ?? null)
    return () => setTokenProvider(null)
  }, [getToken])

  const refreshUser = useCallback(async () => {
    if (!isSignedIn) {
      setUser(null)
      setNeedsOnboarding(false)
      return
    }
    setAccountError('')
    try {
      const me = await api<User>('/auth/me')
      setUser(me)
      setNeedsOnboarding(false)
    } catch (error) {
      if (profileMissing(error)) {
        setUser(null)
        setNeedsOnboarding(true)
      } else {
        throw error
      }
    }
  }, [isSignedIn])

  useEffect(() => {
    let active = true
    if (!isLoaded) {
      setLoading(true)
      return
    }
    if (!isSignedIn) {
      setUser(null)
      setNeedsOnboarding(false)
      setAccountError('')
      setLoading(false)
      return
    }

    setLoading(true)
    ;(async () => {
      try {
        const me = await api<User>('/auth/me')
        if (!active) return
        setUser(me)
        setNeedsOnboarding(false)
        setAccountError('')
      } catch (error) {
        if (!active) return
        if (profileMissing(error)) {
          setUser(null)
          setNeedsOnboarding(true)
          setAccountError('')
        } else {
          setUser(null)
          setNeedsOnboarding(false)
          setAccountError(error instanceof Error ? error.message : 'Could not load your FoodBridge profile.')
        }
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [isLoaded, isSignedIn, userId])

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null)
      setNeedsOnboarding(false)
      void signOut({ redirectUrl: appPath('/sign-in') })
    }
    window.addEventListener('foodbridge:unauthorized', onUnauthorized)
    return () => window.removeEventListener('foodbridge:unauthorized', onUnauthorized)
  }, [signOut])

  const register = useCallback(async (payload: Record<string, unknown>) => {
    const created = await api<User>('/auth/register', { method: 'POST', body: payload })
    setUser(created)
    setNeedsOnboarding(false)
    setAccountError('')
    return created
  }, [])

  const logout = useCallback(async () => {
    try {
      await signOut({ redirectUrl: appPath('/') })
    } finally {
      setUser(null)
      setNeedsOnboarding(false)
      setAccountError('')
    }
  }, [signOut])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isSignedIn: Boolean(isLoaded && isSignedIn),
      needsOnboarding,
      accountError,
      register,
      logout,
      refreshUser,
    }),
    [user, loading, isLoaded, isSignedIn, needsOnboarding, accountError, register, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
