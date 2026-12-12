import { useRef, useState } from 'react'
import { createProject } from './projectApi'
import type { ProjectContent, ProjectDetail } from './projectApi'
import { readProjectFile } from './projectFiles'

type ProjectImportPanelProps = {
  onImported?: (project: ProjectDetail) => void
}

const languageLabels = {
  python: 'Python',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
}

const previewStyle = {
  padding: 14,
  border: '1px solid var(--border-strong)',
  borderRadius: 8,
  background: 'var(--page)',
  color: 'var(--foreground)',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  maxHeight: 240,
  overflow: 'auto',
} as const

export default function ProjectImportPanel({
  onImported,
}: ProjectImportPanelProps) {
  const [preview, setPreview] = useState<ProjectContent | null>(null)
  const [filename, setFilename] = useState('')
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const fileInput = useRef<HTMLInputElement | null>(null)
  const operationInProgress = useRef(false)

  async function selectFile(file: File) {
    if (operationInProgress.current) {
      return
    }

    operationInProgress.current = true
    setReading(true)
    setPreview(null)
    setFilename('')
    setError('')
    setNotice('')

    try {
      const content = await readProjectFile(file)
      setPreview(content)
      setFilename(file.name)
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not read the project file.',
      )
    } finally {
      operationInProgress.current = false
      setReading(false)

      if (fileInput.current) {
        fileInput.current.value = ''
      }
    }
  }

  function cancelPreview() {
    if (operationInProgress.current) {
      return
    }

    setPreview(null)
    setFilename('')
    setError('')
    setNotice('Import cancelled. No project was created.')
  }

  async function confirmImport() {
    if (!preview || operationInProgress.current) {
      return
    }

    const content = { ...preview }

    operationInProgress.current = true
    setSaving(true)
    setError('')
    setNotice('')

    try {
      const project = await createProject(content)

      setPreview(null)
      setFilename('')
      setNotice(
        `Imported "${project.name}" as a new project, version ${project.version}. No code was executed.`,
      )

      onImported?.(project)
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not import the project.',
      )
    } finally {
      operationInProgress.current = false
      setSaving(false)
    }
  }

  return (
    <section
      className="panel"
      style={{ marginTop: 24 }}
      aria-labelledby="import-heading"
      aria-busy={reading || saving}
    >
      <h2 id="import-heading">Import a project</h2>

      <p className="panel-description">
        Choose a CodeCircuit.AI project export. Review its contents before
        creating a new database project. Existing projects will not be replaced.
      </p>

      <label htmlFor="project-import-file">
        Project file — maximum 1 MB
      </label>

      <input
        ref={fileInput}
        id="project-import-file"
        type="file"
        accept=".json,application/json"
        disabled={reading || saving}
        onChange={(event) => {
          const file = event.target.files?.[0]

          if (file) {
            void selectFile(file)
          }
        }}
        style={{
          display: 'block',
          maxWidth: '100%',
          marginTop: 12,
          marginBottom: 16,
          color: 'var(--foreground)',
        }}
      />

      {reading && (
        <p role="status" className="panel-description">
          Reading and validating the selected file…
        </p>
      )}

      {error && (
        <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.8 }}>
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="panel-description">
          {notice}
        </p>
      )}

      {preview && (
        <div style={{ marginTop: 20 }}>
          <h3 style={{ overflowWrap: 'anywhere' }}>
            {preview.name}
          </h3>

          <p className="panel-description">
            File: {filename}
            <br />
            Language: {languageLabels[preview.language]}
          </p>

          <h3 style={{ fontSize: 14 }}>Code preview</h3>
          <pre style={previewStyle}>
            <code>{preview.code || '(Empty code)'}</code>
          </pre>

          <h3 style={{ fontSize: 14 }}>Standard input</h3>
          <pre style={previewStyle}>
            {preview.stdin || '(No input)'}
          </pre>

          <p className="panel-description">
            Importing saves source text only. It does not run the program
            or prove the code is safe or correct.
          </p>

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
              disabled={reading || saving}
              onClick={() => void confirmImport()}
            >
              {saving ? 'Importing…' : 'Import as New Project'}
            </button>

            <button
              type="button"
              className="secondary-button"
              disabled={reading || saving}
              onClick={cancelPreview}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  )
}