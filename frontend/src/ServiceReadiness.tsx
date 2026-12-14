import { authenticatedFetch } from './authClient'
import { useEffect, useRef, useState } from 'react'

type ServiceCheck = {
  id: string
  label: string
  status: 'ready' | 'unavailable' | 'missing'
  detail: string
}

function isServiceCheck(value: unknown): value is ServiceCheck {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const check = value as Record<string, unknown>

  return (
    typeof check.id === 'string' &&
    typeof check.label === 'string' &&
    (check.status === 'ready' ||
      check.status === 'unavailable' ||
      check.status === 'missing') &&
    typeof check.detail === 'string'
  )
}

const statusLabels = {
  ready: 'Ready',
  unavailable: 'Unavailable',
  missing: 'Missing',
}

const statusColors = {
  ready: 'var(--success)',
  unavailable: 'var(--error)',
  missing: 'var(--warning)',
}

export default function ServiceReadiness() {
  const [checks, setChecks] = useState<ServiceCheck[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const requestNumber = useRef(0)

  async function refresh() {
    activeRequest.current?.abort()

    const controller = new AbortController()
    activeRequest.current = controller
    const currentRequest = ++requestNumber.current

    setLoading(true)
    setError('')

    const timeout = window.setTimeout(() => controller.abort(), 20000)

    try {
      const response = await authenticatedFetch('/api/readiness', {
        signal: controller.signal,
        cache: 'no-store',
      })

      if (!response.ok) {
        throw new Error(`Readiness check failed (${response.status}).`)
      }

      const data: unknown = await response.json()

      if (
        typeof data !== 'object' ||
        data === null ||
        !('checks' in data) ||
        !Array.isArray(data.checks) ||
        data.checks.length === 0 ||
        !data.checks.every(isServiceCheck)
      ) {
        throw new Error('The backend returned an invalid readiness response.')
      }

      if (currentRequest === requestNumber.current) {
        setChecks(data.checks)
        setCheckedAt(new Date().toLocaleTimeString())
      }
    } catch (caught: unknown) {
      if (currentRequest === requestNumber.current) {
        setError(
          controller.signal.aborted
            ? 'The check timed out. Confirm the backend is running, then retry.'
            : caught instanceof Error
              ? caught.message
              : 'Could not check service readiness.',
        )
      }
    } finally {
      window.clearTimeout(timeout)

      if (currentRequest === requestNumber.current) {
        setLoading(false)
        activeRequest.current = null
      }
    }
  }

  useEffect(() => {
    // Begin the external API subscription and expose its pending state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()

    return () => {
      requestNumber.current += 1
      activeRequest.current?.abort()
    }
  }, [])

  return (
    <section
      className="panel"
      aria-labelledby="status-heading"
      aria-busy={loading}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <h2 id="status-heading">Service readiness</h2>

        <button
          type="button"
          className="secondary-button"
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? 'Checking…' : 'Refresh'}
        </button>
      </div>

      <p className="panel-description">
        Availability checks only. Status does not guarantee successful
        generation or execution.
      </p>

      {loading && (
        <p role="status" className="panel-description">
          Checking local services…
        </p>
      )}

      {error && (
        <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.7 }}>
          {error}
        </p>
      )}

      {checks.map((check) => (
        <div key={check.id} style={{ borderTop: '1px solid var(--border)' }}>
          <div className="status-row" style={{ borderTop: 0 }}>
            <span>{check.label}</span>

            <span
              className="status-badge"
              style={{
                color: statusColors[check.status],
                opacity: loading || error ? 0.6 : 1,
              }}
            >
              {statusLabels[check.status]}
              {(loading || error) && ' · Previous'}
            </span>
          </div>

          <p
            className="panel-description"
            style={{ marginTop: 0, overflowWrap: 'anywhere' }}
          >
            {check.detail}
          </p>
        </div>
      ))}

      {checkedAt && (
        <p className="panel-description">
          Last successful check: {checkedAt}. Refresh to update.
        </p>
      )}
    </section>
  )
}