let csrf = ''
let accountId = ''
export function setCsrf(value: string, id = '') { csrf = value; accountId = id }
export function authHeaders(): Record<string, string> {
  return { 'X-CodeCircuit-Client': '1', ...(csrf ? {'X-CSRF-Token': csrf} : {}), ...(accountId ? {'X-CodeCircuit-Account': accountId} : {}) }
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

export async function authenticatedFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const requestedAccount = accountId
  const headers = new Headers(options.headers)
  for (const [key, value] of Object.entries(authHeaders())) headers.set(key, value)
  const response = await fetch(path, {...options, headers, credentials: 'same-origin', cache: 'no-store'})
  if (requestedAccount !== accountId) throw new Error('Your account changed while the request was running. Retry in your current account.')
  if (response.status === 401) window.dispatchEvent(new Event('codecircuit-session-expired'))
  return response
}
