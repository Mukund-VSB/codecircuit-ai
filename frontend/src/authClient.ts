let csrf = ''
export function setCsrf(value: string) { csrf = value }
export function authHeaders(): Record<string, string> {
  return { 'X-CodeCircuit-Client': '1', ...(csrf ? {'X-CSRF-Token': csrf} : {}) }
}
export async function accountRequest(path: string, body?: unknown) {
  const response = await fetch('/api/auth/' + path, {
    method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: {...authHeaders(), 'Content-Type': 'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.detail || 'Account service is unavailable.')
  return data
}
