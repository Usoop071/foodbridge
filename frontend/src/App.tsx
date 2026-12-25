import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './components/Toast'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AppShell } from './layouts/AppShell'
import Landing from './pages/Landing'
import Login from './pages/Login'
import SignUp from './pages/SignUp'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Listings from './pages/Listings'
import ListingForm from './pages/ListingForm'
import ListingDetail from './pages/ListingDetail'
import Discover from './pages/Discover'
import Requests from './pages/Requests'
import RoutesPage from './pages/Routes'
import MapPage from './pages/Map'
import FoodCycle from './pages/FoodCycle'
import Analytics from './pages/Analytics'
import Admin from './pages/Admin'
import Settings from './pages/Settings'
import NotFound from './pages/NotFound'

const ROUTER_BASE = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

export default function App() {
  return (
    <BrowserRouter basename={ROUTER_BASE}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Public pages */}
            <Route path="/" element={<Landing />} />
            <Route path="/sign-in/*" element={<Login />} />
            <Route path="/sign-up/*" element={<SignUp />} />
            <Route path="/login" element={<Navigate to="/sign-in" replace />} />

            {/* Clerk-authenticated onboarding for new users without a FoodBridge profile */}
            <Route path="/onboarding" element={<Register />} />
            <Route path="/register" element={<Register />} />

            {/* Authenticated workspace */}
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/settings" element={<Settings />} />

              {/* Donor */}
              <Route path="/listings" element={<ProtectedRoute roles={['donor']}><Listings /></ProtectedRoute>} />
              <Route path="/listings/new" element={<ProtectedRoute roles={['donor']}><ListingForm /></ProtectedRoute>} />
              <Route path="/listings/:id/edit" element={<ProtectedRoute roles={['donor']}><ListingForm /></ProtectedRoute>} />

              {/* Shared listing detail: donor owner, recipient, volunteer, admin */}
              <Route path="/listings/:id" element={<ListingDetail />} />

              {/* Recipient */}
              <Route path="/discover" element={<ProtectedRoute roles={['recipient']}><Discover /></ProtectedRoute>} />

              {/* Donor, recipient, admin */}
              <Route path="/requests" element={<ProtectedRoute roles={['donor', 'recipient', 'admin']}><Requests /></ProtectedRoute>} />

              {/* RouteRescue */}
              <Route path="/routes" element={<ProtectedRoute roles={['donor', 'volunteer', 'admin']}><RoutesPage /></ProtectedRoute>} />

              {/* Shared intelligence */}
              <Route path="/map" element={<MapPage />} />
              <Route path="/foodcycle" element={<FoodCycle />} />
              <Route path="/analytics" element={<Analytics />} />

              {/* Admin */}
              <Route path="/admin" element={<ProtectedRoute roles={['admin']}><Admin /></ProtectedRoute>} />
            </Route>

            {/* Legacy or mistyped paths */}
            <Route path="/home" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
