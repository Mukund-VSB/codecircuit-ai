import { formatDateTime } from './dateFormat.ts'
import { useEffect, useRef, useState } from 'react'
import { getProject, listProjects } from './projectApi'
import type { ProjectSummary } from './projectApi'
import { exportProject } from './projectFiles'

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
  const [exportingId, setExportingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [exportError, setExportError] = useState('')
  const [notice, setNotice] = useState('')
  const [checkedAt, setCheckedAt] = useState<string | null>(null)

  const requestNumber = useRef(0)
  const exportInProgress = useRef(false)
  const mounted = useRef(false)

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

  async function downloadProject(id: string) {
    if (exportInProgress.current) {
      return
    }

    exportInProgress.current = true
    setExportingId(id)
    setExportError('')
    setNotice('')

    try {
      const project = await getProject(id)

      if (!mounted.current) {
        return
      }

      exportProject(project)
      setNotice(
        `Download requested for "${project.name}", version ${project.version}. Check your browser downloads.`,
      )
    } catch (caught: unknown) {
      if (mounted.current) {
        setExportError(
          caught instanceof Error
            ? caught.message
            : 'Could not export the project.',
        )
      }
    } finally {
      exportInProgress.current = false

      if (mounted.current) {
        setExportingId(null)
      }
    }
  }

  useEffect(() => {
    mounted.current = true
    // Begin the external API subscription and expose its pending state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()

    return () => {
      mounted.current = false
      requestNumber.current += 1
    }
  }, [])

  return (
    <section
      className="panel"
      aria-labelledby="recent-heading"
      aria-busy={loading || exportingId !== null}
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
          disabled={loading || exportingId !== null}
          onClick={() => void refresh()}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      <p className="panel-description">
        Named projects saved in your local backend database.
        Export downloads the latest database version, not unsaved editor changes.
      </p>

      {loading && (
        <p role="status" className="panel-description">
          Loading saved projects…
        </p>
      )}

      {error && (
        <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.8 }}>
          {error}
          {projects.length > 0 &&
            ' The list below is from the previous successful check.'}
        </p>
      )}

      {exportError && (
        <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.8 }}>
          {exportError}
        </p>
      )}

      {notice && (
        <p role="status" className="panel-description">
          {notice}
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
              border: '1px solid var(--border-strong)',
              borderRadius: 10,
              background: 'var(--page)',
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
              Updated: {formatDateTime(project.updated_at)}
            </p>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <button
                type="button"
                className="secondary-button"
                disabled={
                  !onOpenProject || loading || exportingId !== null
                }
                onClick={() => onOpenProject?.(project.id)}
              >
                Open in Compiler
              </button>

              <button
                type="button"
                className="secondary-button"
                disabled={loading || exportingId !== null}
                onClick={() => void downloadProject(project.id)}
              >
                {exportingId === project.id ? 'Exporting…' : 'Export'}
              </button>
            </div>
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