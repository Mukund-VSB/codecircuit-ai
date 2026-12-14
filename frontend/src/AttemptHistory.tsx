import { formatDateTime } from './dateFormat.ts'
import { authenticatedFetch } from './authClient'
import { useEffect, useState } from 'react'
type Attempt = {id: string; created_at: string; result: {question_id: string; language: string; mode: string; verdict: string; passed_tests: number; total_tests: number}}
export default function AttemptHistory() {
  const [items, setItems] = useState<Attempt[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  async function load() {
    setLoading(true); setError('')
    try {
      const response = await authenticatedFetch('/api/practice/attempts', {cache: 'no-store', signal: AbortSignal.timeout(15000)})
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in again to view your attempts.' : 'Attempt history could not be loaded.')
      const data = await response.json()
      if (!Array.isArray(data)) throw new Error('Invalid attempt history.')
      setItems(data)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load attempts.') }
    finally { setLoading(false) }
  }
  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(), 0)
    const refresh = () => { void load() }
    window.addEventListener('codecircuit-attempt-saved', refresh)
    return () => { window.clearTimeout(initialLoad); window.removeEventListener('codecircuit-attempt-saved', refresh) }
  }, [])
  return <section className="panel"><h2>Your practice history</h2><p>Latest 100 evaluated attempts, including sample runs. Source code and hidden test inputs are not stored in history.</p><button disabled={loading} onClick={() => void load()}>{loading ? 'Loading...' : 'Refresh history'}</button>{error && <p role="alert">{error}</p>}{!loading && !error && items.length === 0 && <p>No saved attempts yet.</p>}<ul>{items.map(item => <li key={item.id}>{formatDateTime(item.created_at)} · {item.result.question_id} · {item.result.language} · {item.result.mode} · {item.result.verdict.replaceAll('_', ' ')} · {item.result.passed_tests}/{item.result.total_tests}</li>)}</ul></section>
}
