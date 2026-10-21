import { useEffect, useRef, useState } from 'react'
import { listProjects } from './projectApi'
import type { ProjectSummary } from './projectApi'

type RecentProjectsProps = {
  onOpenProject?: (id: string) => void
}

const languageLabels = {
  python: 'Python',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
}

export default function RecentProjects({
  onOpenProject,
}: RecentProjectsProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  const requestNumber = useRef(0)

  async function refresh() {
    const currentRequest = ++requestNumber.current

    setLoading(true)
    setError('')

    try {
      const result = await listProjects()

      if (currentRequest === requestNumber.current) {
        setProjects(result)
        setCheckedAt(new Date().toLocaleTimeString())
      }
    } catch (caught: unknown) {
      if (currentRequest === requestNumber.current) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'Could not load saved projects.',
        )
      }
    } finally {
      if (currentRequest === requestNumber.current) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    void refresh()

    return () => {
      requestNumber.current += 1
    }
  }, [])

  return (
    <section
      className="panel"
      aria-labelledby="recent-heading"
      aria-busy={loading}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <h2 id="recent-heading">Recent projects</h2>

        <button
          type="button"
          className="secondary-button"
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      <p className="panel-description">
        Named projects saved in your local backend database.
      </p>

      {loading && (
        <p role="status" className="panel-description">
          Loading saved projects…
        </p>
      )}

      {error && (
        <p role="alert" style={{ color: '#ffb4b4', lineHeight: 1.8 }}>
          {error}
          {projects.length > 0 &&
            ' The list below is from the previous successful check.'}
        </p>
      )}

      {!loading && !error && projects.length === 0 && (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            ⌘
          </span>
          <h3>No saved projects yet</h3>
          <p>
            Named projects will appear here after you save them.
            Browser drafts are stored separately.
          </p>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gap: 14,
          maxHeight: 480,
          overflowY: 'auto',
        }}
      >
        {projects.map((project) => (
          <article
            key={project.id}
            style={{
              padding: 16,
              border: '1px solid #344362',
              borderRadius: 10,
              background: '#0d1119',
            }}
          >
            <h3
              style={{
                margin: '0 0 8px',
                fontSize: 15,
                overflowWrap: 'anywhere',
              }}
            >
              {project.name}
            </h3>

            <p className="panel-description">
              {languageLabels[project.language]} · Version {project.version}
              <br />
              Updated: {new Date(project.updated_at).toLocaleString()}
            </p>

            <button
              type="button"
              className="secondary-button"
              disabled={!onOpenProject || loading}
              onClick={() => onOpenProject?.(project.id)}
            >
              Open in Compiler
            </button>
          </article>
        ))}
      </div>

      {checkedAt && (
        <p className="panel-description">
          List checked at {checkedAt}. Up to 100 most recently updated
          projects are shown.
        </p>
      )}
    </section>
  )
}