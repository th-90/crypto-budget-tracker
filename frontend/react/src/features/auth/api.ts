import axios, { type AxiosError } from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  withCredentials: false,
})

/* ------------------------------------------------------------------ *
 * Error envelope
 *
 * Contract: audits/2026-09-27-api-designer-contract.md:118-196
 *   { success: false, error: { code, message, details, request_id } }
 *
 * `details` is the field-level validation map (contract:139, :182) and is
 * what the forms use to paint inline field errors — the toast alone is not
 * an accessible error channel.
 * ------------------------------------------------------------------ */

export type ErrorFieldMap = Record<string, string[]>

export interface ErrorEnvelope {
  code: string | null
  message: string
  /** Field name → messages. `{}` when the body carried no field map. */
  details: ErrorFieldMap
  requestId: string | null
}

/** A server message is shown in a toast; cap it so a bad payload cannot flood the UI. */
const MAX_MESSAGE_LENGTH = 300

/** Laravel's default 422 sentence, e.g. "The address field is required. (and 1 more error)". */
const LARAVEL_MULTI_ERROR_SUFFIX = /\s*\(and \d+ more errors?\)\s*$/i

/**
 * Status fallbacks. Used only when the body carries no usable message, so a
 * 5xx with no body still produces a sentence a human can act on.
 * 401/403/404/405/409/422/429/500/503 wording follows the contract table
 * (contract:174-189).
 */
const STATUS_FALLBACK: Record<number, string> = {
  400: 'The request could not be understood.',
  401: 'Your session has expired. Please sign in again.',
  403: 'You do not have permission to do that.',
  404: 'The requested resource was not found.',
  405: 'That action is not supported on this resource.',
  409: 'That request conflicts with something that already exists.',
  422: 'The given data was invalid.',
  429: 'Too many requests. Please try again shortly.',
  500: 'Something went wrong on our end. Please try again.',
  503: 'The service is temporarily unavailable. Please try again shortly.',
}

const NETWORK_FALLBACK = 'Could not reach the server. Check your connection and try again.'
const TIMEOUT_FALLBACK = 'The request timed out. Please try again.'
const UNKNOWN_FALLBACK = 'Something went wrong. Please try again.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  return trimmed.slice(0, MAX_MESSAGE_LENGTH)
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => readString(entry)).filter((entry): entry is string => entry !== null)
  }
  const single = readString(value)
  return single === null ? [] : [single]
}

/** Contract `error.details` (object, `{}` when empty) merged with Laravel's `errors` map. */
function collectDetails(data: unknown): ErrorFieldMap {
  type DetailAccumulator = Record<string, string[]>
  if (!isRecord(data)) return {}
  const out: DetailAccumulator = {}

  const envelopeDetails = isRecord(data.error) ? data.error.details : undefined
  if (isRecord(envelopeDetails)) {
    for (const [field, value] of Object.entries(envelopeDetails)) {
      const messages = asStringArray(value)
      if (messages.length > 0) out[field] = messages
    }
  }

  // Laravel's pre-envelope 422 shape. Read as a fallback so inline field
  // errors still work while the backend is being migrated onto the envelope.
  if (isRecord(data.errors)) {
    for (const [field, value] of Object.entries(data.errors)) {
      if (out[field]) continue
      const messages = asStringArray(value)
      if (messages.length > 0) out[field] = messages
    }
  }

  return out
}

/**
 * Read the error envelope off an axios rejection. Returns `null` only when
 * there is nothing readable at all (network failure, no body).
 */
export function parseErrorEnvelope(error: unknown): ErrorEnvelope | null {
  const axiosError = error as AxiosError<unknown> | null
  const response = axiosError?.response
  const data = response?.data
  const status = response?.status ?? null

  if (!isRecord(data) && status === null) return null

  // 1. Contract envelope: { error: { message } }
  const envelopeMessage = isRecord(data) && isRecord(data.error) ? readString(data.error.message) : null

  // 2. Pre-envelope Laravel body: { message }. Laravel assembles it from the
  //    rule list (contract:225), so the machine tail is stripped and only the
  //    first clause survives.
  const flatMessage = isRecord(data)
    ? (() => {
        const raw = readString(data.message)
        return raw === null ? null : readString(raw.replace(LARAVEL_MULTI_ERROR_SUFFIX, ''))
      })()
    : null

  const message =
    envelopeMessage ??
    flatMessage ??
    (status !== null ? STATUS_FALLBACK[status] : undefined) ??
    (axiosError?.code === 'ECONNABORTED' ? TIMEOUT_FALLBACK : NETWORK_FALLBACK)

  const code = isRecord(data) && isRecord(data.error) ? readString(data.error.code) : null
  const requestId = isRecord(data) && isRecord(data.error) ? readString(data.error.request_id) : null

  return {
    code,
    message,
    details: collectDetails(data),
    requestId,
  }
}

/** The message to show a human. Safe to render as text. */
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return TIMEOUT_FALLBACK
    if (!error.response) return NETWORK_FALLBACK
    return parseErrorEnvelope(error)?.message ?? UNKNOWN_FALLBACK
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.slice(0, MAX_MESSAGE_LENGTH)
  }
  return UNKNOWN_FALLBACK
}

/** Per-field messages for inline form errors. `{}` when the body had no field map. */
export function getErrorFieldMessages(error: unknown): ErrorFieldMap {
  return parseErrorEnvelope(error)?.details ?? {}
}

/** Correlation id, safe to show in a support report (contract:140). */
export function getErrorRequestId(error: unknown): string | null {
  return parseErrorEnvelope(error)?.requestId ?? null
}

/** True when a failure is worth retrying: server faults and rate limits, not 4xx. */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false
  const status = axios.isAxiosError(error) ? (error.response?.status ?? 0) : 0
  if (status === 0) return failureCount < 1
  return status === 429 || status >= 500
}

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor for 401 handling and error normalisation
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const { response } = error
    if (response?.status === 401 || (response?.status === 403 && response?.data?.error?.code === 'UNAUTHENTICATED')) {
      // Clear auth state
      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')
      delete api.defaults.headers.common['Authorization']

      // Redirect to login if not already on auth pages
      const publicPaths = ['/login', '/register', '/verify-email', '/reset-password', '/forgot-password']
      const isPublicPath = publicPaths.some(path => window.location.pathname.startsWith(path))

      if (!isPublicPath) {
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`
      }
    }

    // Normalise in ONE place so no call site has to change.
    //
    // Before: `error.message` was axios's own string, e.g.
    //          "Request failed with status code 422", so every
    //          `toast.error(error.message)` (WalletsPage.tsx:106,117,128,
    //          DashboardPage.tsx:73) showed the user an HTTP status instead of
    //          the server's curated sentence.
    // After:  `error.message` is `error.message` from the contract envelope
    //          (contract:126-131), falling back to Laravel's `message` with the
    //          "(and N more errors)" tail stripped, then to a per-status
    //          sentence, then to a network/timeout sentence. `response` is left
    //          untouched, so the existing reads at LoginPage.tsx:49,66 and
    //          RegisterPage.tsx:48 keep working unchanged.
    if (axios.isAxiosError(error)) {
      error.message = getErrorMessage(error)
    }

    return Promise.reject(error)
  }
)

export default api
