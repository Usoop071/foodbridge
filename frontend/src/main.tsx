import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClerkProvider } from '@clerk/react'
import '@fontsource-variable/nunito'
import '@fontsource-variable/nunito/wght-italic.css'
import '@fontsource-variable/lora'
import '@fontsource-variable/lora/wght-italic.css'
import 'leaflet/dist/leaflet.css'
import './index.css'
import App from './App'
import { LogoMark } from './components/Logo'
import { appPath } from './lib/paths'

const publishableKey = String(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '').trim()

function MissingClerkConfig() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-cream px-5 py-16">
      <div className="w-full max-w-lg rounded-3xl border border-forest-900/10 bg-paper p-8 text-center shadow-card">
        <LogoMark className="mx-auto h-12 w-12 text-forest-900" />
        <p className="eyebrow mt-6">Authentication setup</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-forest-950">Connect Clerk to FoodBridge</h1>
        <p className="mt-3 text-sm leading-relaxed text-stone-600">
          Add your Clerk publishable key to <code className="rounded bg-forest-50 px-1.5 py-0.5 font-mono text-xs">frontend/.env</code> as{' '}
          <code className="rounded bg-forest-50 px-1.5 py-0.5 font-mono text-xs">VITE_CLERK_PUBLISHABLE_KEY</code>, then restart the frontend.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-stone-500">
          Copy the key from the Clerk Dashboard under <strong>API keys</strong>. The backend also needs{' '}
          <code className="font-mono">CLERK_SECRET_KEY</code>.
        </p>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {publishableKey ? (
      <ClerkProvider
        publishableKey={publishableKey}
        afterSignOutUrl={appPath('/')}
        signInUrl={appPath('/sign-in')}
        signUpUrl={appPath('/sign-up')}
        signInFallbackRedirectUrl={appPath('/dashboard')}
        signUpFallbackRedirectUrl={appPath('/onboarding')}
      >
        <App />
      </ClerkProvider>
    ) : (
      <MissingClerkConfig />
    )}
  </StrictMode>,
)
