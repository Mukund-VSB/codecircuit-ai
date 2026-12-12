import { useRef, useState } from 'react'
import {
  createProject,
  ProjectApiError,
  updateProject,
} from './projectApi'
import type { ProjectDetail } from './projectApi'
import type { Language, ProjectReference } from './workspaceTypes'

type ProjectSavePanelProps = {
  language: Language
  code: string
  stdin: string
  project?: ProjectReference
  disabled: boolean
  onSaved: (project: ProjectDetail) => void
  onSavingChange: (saving: boolean) => void
}

export default function ProjectSavePanel({
  language,
  code,
  stdin,
  project,
  disabled,
  onSaved,
  onSavingChange,
}: ProjectSavePanelProps) {
  const [name, setName] = useState(project?.name ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const requestInProgress = useRef(false)

  async function save(mode: 'create' | 'update') {
    if (disabled || requestInProgress.current) {
      return
    }

    const trimmedName = name.trim()

    if (!trimmedName || trimmedName.length > 100) {
      setError('Enter a project name between 1 and 100 characters.')
      return
    }

    if (code.length > 20000 || stdin.length > 10000) {
      setError(
        'Projects support up to 20,000 code characters and 10,000 input characters.',
      )
      return
    }

    if (mode === 'update' && (!project || conflict)) {
      setError('Reopen the saved project before updating it.')
      return
    }

    const content = {
      name: trimmedName,
      language,
      code,
      stdin,
    }

    requestInProgress.current = true
    setSaving(true)
    setError('')
    onSavingChange(true)

    try {
      const saved =
        mode === 'update' && project
          ? await updateProject(
              project.id,
              content,
              project.version,
            )
          : await createProject(content)

      setName(saved.name)
      setConflict(false)
      onSaved(saved)
    } catch (caught: unknown) {
      if (caught instanceof ProjectApiError && caught.status === 409) {
        setConflict(true)
      }

      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not save the project.',
      )
    } finally {
      requestInProgress.current = false
      setSaving(false)
      onSavingChange(false)
    }
  }

  return (
    <section className="panel" style={{ marginTop: 24 }} aria-busy={saving}>
      <h2>Project storage</h2>

      <p className="panel-description">
        {project
          ? `Opened project: ${project.name} · Version ${project.version}.`
          : 'This draft is not attached to a saved database project.'}
        {' '}Browser draft saving does not update the database.
      </p>

      <label
        htmlFor="compiler-project-name"
        style={{ display: 'block', marginBottom: 10 }}
      >
        Project name
      </label>

      <input
        id="compiler-project-name"
        type="text"
        value={name}
        maxLength={100}
        disabled={disabled || saving}
        onChange={(event) => {
          setName(event.target.value)
          setError('')
        }}
        placeholder="For example: My Python Calculator"
        style={{
          width: '100%',
          maxWidth: 520,
          padding: 12,
          border: '1px solid var(--border-strong)',
          borderRadius: 8,
          background: 'var(--page)',
          color: 'var(--foreground)',
        }}
      />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 16,
        }}
      >
        <button
          type="button"
          className="primary-button"
          disabled={disabled || saving || !name.trim()}
          onClick={() => void save('create')}
        >
          {saving ? 'Saving…' : 'Save as New Project'}
        </button>

        {project && (
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || saving || conflict || !name.trim()}
            onClick={() => void save('update')}
          >
            Update Project
          </button>
        )}
      </div>

      {saving && (
        <p role="status" className="panel-description">
          Saving this code and input to the local database…
        </p>
      )}

      {error && (
        <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.8 }}>
          {error}
        </p>
      )}

      {conflict && (
        <p style={{ color: 'var(--warning)', lineHeight: 1.8 }}>
          Your browser draft is preserved. Copy any important edits before
          reopening the latest database version, or use Save as New Project.
        </p>
      )}

      <p className="panel-description">
        Save as New Project creates a separate project.
        Update Project changes the opened project and increases its version.
        Neither action executes code.
      </p>
    </section>
  )
}