export class ApiError extends Error {
  status: number
  details: unknown

  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')

type TokenProvider = () => Promise<string | null> | string | null

let tokenProvider: TokenProvider | null = null

/** Registered by AuthProvider with Clerk's session token getter. */
export function setTokenProvider(provider: TokenProvider | null) {
  tokenProvider = provider
}

interface ApiOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  auth?: boolean
}

function messageFromDetail(detail: unknown): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail
      .map((item: any) => {
        const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : ''
        const msg = String(item?.msg || 'Invalid value').replace(/^Value error, /, '')
        return field ? `${String(field).replace(/_/g, ' ')}: ${msg}` : msg
      })
      .join('. ')
  }
  return ''
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { body, auth = true, headers: customHeaders, ...rest } = options
  const headers: Record<string, string> = { Accept: 'application/json', ...(customHeaders as Record<string, string> | undefined) }
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  if (auth && tokenProvider) {
    try {
      const token = await tokenProvider()
      if (token) headers.Authorization = `Bearer ${token}`
    } catch {
      // If Clerk cannot mint a token, call without one and let the API return 401.
    }
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Cannot reach the FoodBridge API. Check that the backend is running.', 0)
  }

  let payload: any = null
  const text = await response.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }

  if (!response.ok) {
    const message =
      messageFromDetail(payload?.detail) ||
      (typeof payload?.message === 'string' ? payload.message : '') ||
      (response.status >= 500 ? 'The server could not complete that request. Please try again.' : 'Something went wrong.')
    if (response.status === 401 && auth) {
      window.dispatchEvent(new CustomEvent('foodbridge:unauthorized'))
    }
    throw new ApiError(message, response.status, payload?.detail)
  }
  return payload as T
}
