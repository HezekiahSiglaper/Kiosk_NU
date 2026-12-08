/**
 * Client helper for calling `/api/portal`, which runs SQL queries against
 * the Neon Postgres database (`DATABASE_URL` in `.env`) over HTTPS (port 443).
 */
export function isNeonConfigured(): boolean {
  return (
    import.meta.env.VITE_NEON_CONFIGURED === true ||
    import.meta.env.VITE_NEON_CONFIGURED === 'true'
  )
}

export async function callPortalApi<T>(
  body: Record<string, unknown>,
): Promise<T | null> {
  if (!isNeonConfigured()) return null
  try {
    const res = await fetch('/api/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText)
      console.warn(`Portal API (${body.action}) failed:`, errText)
      return null
    }
    return (await res.json()) as T
  } catch (err) {
    console.warn(`Portal API (${body.action}) error:`, err)
    return null
  }
}

export async function callPortalApiWithError<T>(
  body: Record<string, unknown>,
): Promise<{ data: T | null; error: string | null; status: number }> {
  if (!isNeonConfigured()) {
    return { data: null, error: null, status: 0 }
  }
  try {
    const res = await fetch('/api/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = (await res.json().catch(() => null)) as
      | (T & { error?: string })
      | null
    if (!res.ok) {
      return {
        data: null,
        error: payload?.error || res.statusText || 'Request failed',
        status: res.status,
      }
    }
    return { data: payload as T, error: null, status: res.status }
  } catch (err) {
    console.warn(`Portal API (${body.action}) error:`, err)
    return { data: null, error: null, status: 0 }
  }
}
