import { Link } from 'react-router-dom'
import { ArrowLeft, Compass, MapPin } from 'lucide-react'
import { useAuth, homeForRole } from '../context/AuthContext'
import { LogoMark } from '../components/Logo'

export default function NotFound() {
  const { user } = useAuth()
  return (
    <div className="flex min-h-screen items-center justify-center bg-cream px-5 py-16">
      <div className="w-full max-w-lg text-center">
        <LogoMark className="mx-auto h-12 w-12 text-forest-900" />
        <p className="eyebrow mt-6">Error 404</p>
        <h1 className="mt-2 text-balance font-display text-4xl font-semibold leading-tight text-forest-950 sm:text-5xl">This shelf is empty.</h1>
        <p className="mx-auto mt-3 max-w-md text-[0.9375rem] leading-relaxed text-stone-600">
          The page you were looking for doesn’t exist, has moved, or belongs to another account. Nothing was rescued or lost in the process.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <Link to={user ? homeForRole(user.role) : '/'} className="btn-primary">
            {user ? <ArrowLeft className="h-4 w-4" /> : <Compass className="h-4 w-4" />}
            {user ? 'Back to your workspace' : 'Back to FoodBridge home'}
          </Link>
          <Link to="/map" className="btn-secondary"><MapPin className="h-4 w-4" /> Open ShareShelf map</Link>
        </div>
      </div>
    </div>
  )
}
