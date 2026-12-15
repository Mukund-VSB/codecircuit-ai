import Workbench from './Workbench'
import ExecutionProviderNotice from './ExecutionProviderNotice'
import { authenticatedFetch } from './authClient'
import { useRef, useState } from 'react'
import Editor from './CodeEditor'
import ProjectSavePanel from './ProjectSavePanel'
import { usePersistentState } from './usePersistentState'
import type { ProjectDetail } from './projectApi'
import type {
  CompilerProps,
  Language,
  ProjectReference,
} from './workspaceTypes'

type ExecutionResult = {
  status:
    | 'completed'
    | 'compile_error'
    | 'runtime_error'
    | 'timeout'
    | 'output_limit'
    | 'memory_limit'
  stage: 'compilation' | 'execution' | 'container'
  exit_code: number | null
  stdout: string
  stderr: string
  output_limited: boolean
  compiler_output: string
}

type SavedResult = {
  result: ExecutionResult
  code: string
  stdin: string
}

const languages: {
  value: Language
  label: string
  filename: string
}[] = [
  { value: 'python', label: 'Python', filename: 'main.py' },
  { value: 'c', label: 'C', filename: 'main.c' },
  { value: 'cpp', label: 'C++', filename: 'main.cpp' },
  { value: 'java', label: 'Java', filename: 'Main.java' },
]

const starterCode: Record<Language, string> = {
  python: 'print("Hello from CodeCircuit.AI!")\n',
  c: `#include <stdio.h>

int main(void) {
    printf("Hello from CodeCircuit.AI!\\n");
    return 0;
}
`,
  cpp: `#include <iostream>

int main() {
    std::cout << "Hello from CodeCircuit.AI!" << std::endl;
    return 0;
}
`,
  java: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from CodeCircuit.AI!");
    }
}
`,
}

const emptyInputs: Record<Language, string> = {
  python: '',
  c: '',
  cpp: '',
  java: '',
}

const statusLabels: Record<ExecutionResult['status'], string> = {
  completed: 'Completed',
  compile_error: 'Compilation failed',
  runtime_error: 'Program error',
  timeout: 'Time limit exceeded',
  output_limit: 'Output limit reached',
  memory_limit: 'Memory limit exceeded',
}

function isLanguage(value: unknown): value is Language {
  return languages.some((item) => item.value === value)
}

function isLanguageMap(
  value: unknown,
): value is Record<Language, string> {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const record = value as Record<string, unknown>

  return languages.every(
    (item) => typeof record[item.value] === 'string',
  )
}

function isExecutionResult(value: unknown): value is ExecutionResult {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const result = value as Record<string, unknown>

  return (
    typeof result.status === 'string' &&
    Object.prototype.hasOwnProperty.call(statusLabels, result.status) &&
    (result.stage === 'compilation' ||
      result.stage === 'execution' ||
      result.stage === 'container') &&
    (result.exit_code === null ||
      (typeof result.exit_code === 'number' &&
        Number.isInteger(result.exit_code))) &&
    typeof result.stdout === 'string' &&
    typeof result.stderr === 'string' &&
    typeof result.output_limited === 'boolean' &&
    typeof result.compiler_output === 'string'
  )
}

const outputStyle = {
  whiteSpace: 'pre',
  overflowWrap: 'normal',
  maxHeight: 240,
  overflow: 'auto',
} as const

export default function Compiler({
  transfer = null,
  onTransferHandled,
}: Partial<CompilerProps>) {
  const [language, setLanguage, languageStorageError] =
    usePersistentState<Language>(
      'localcodeai.compiler.language.v1',
      'python',
      isLanguage,
    )

  const [drafts, setDrafts, draftStorageError] =
    usePersistentState<Record<Language, string>>(
      'localcodeai.compiler.drafts.v1',
      starterCode,
      isLanguageMap,
    )

  const [inputs, setInputs, inputStorageError] =
    usePersistentState<Record<Language, string>>(
      'localcodeai.compiler.inputs.v1',
      emptyInputs,
      isLanguageMap,
    )

  const [projects, setProjects] = useState<
    Partial<Record<Language, ProjectReference>>
  >({})

  const [results, setResults] = useState<
    Partial<Record<Language, SavedResult>>
  >({})

  const [running, setRunning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const requestInProgress = useRef(false)
  const saveInProgress = useRef(false)

  const busy = running || saving
  const selected = languages.find((item) => item.value === language)!
  const savedResult = results[language]
  const activeProject = projects[language]

  const incomingLanguage = languages.find(
    (item) => item.value === transfer?.language,
  )

  const storageErrors = Array.from(
    new Set(
      [languageStorageError, draftStorageError, inputStorageError].filter(
        Boolean,
      ),
    ),
  )

  const resultIsOutdated =
    savedResult !== undefined &&
    (savedResult.code !== drafts[language] ||
      savedResult.stdin !== inputs[language])

  function handleSavingChange(value: boolean) {
    saveInProgress.current = value
    setSaving(value)
  }

  function handleProjectSaved(project: ProjectDetail) {
    setProjects((previous) => ({
      ...previous,
      [project.language]: {
        id: project.id,
        name: project.name,
        version: project.version,
      },
    }))

    setNotice(
      `Saved "${project.name}" to the database as version ${project.version}.`,
    )
  }

  function acceptTransfer() {
    if (
      !transfer ||
      requestInProgress.current ||
      saveInProgress.current
    ) {
      return
    }

    const target = transfer.language
    const incomingProject = transfer.project

    setDrafts((previous) => ({
      ...previous,
      [target]: transfer.code,
    }))

    setInputs((previous) => ({
      ...previous,
      [target]: transfer.stdin ?? '',
    }))

    setProjects((previous) => {
      const next = { ...previous }

      if (incomingProject) {
        next[target] = { ...incomingProject }
      } else {
        delete next[target]
      }

      return next
    })

    setResults((previous) => {
      const next = { ...previous }
      delete next[target]
      return next
    })

    setLanguage(target)
    setError('')

    setNotice(
      incomingProject
        ? `Opened "${incomingProject.name}", version ${incomingProject.version}. Nothing has been executed.`
        : 'Generated code loaded. Add any required input, then click Run. Nothing has been executed.',
    )

    onTransferHandled?.()
  }

  function cancelTransfer() {
    setNotice('Transfer cancelled. Your existing drafts were preserved.')
    onTransferHandled?.()
  }

  async function runCode() {
    if (
      requestInProgress.current ||
      saveInProgress.current ||
      transfer
    ) {
      return
    }

    const submittedLanguage = language
    const submittedCode = drafts[submittedLanguage]
    const submittedInput = inputs[submittedLanguage]

    if (!submittedCode.trim()) {
      setError('Enter some code before running.')
      return
    }

    if (submittedCode.length > 20000 || submittedInput.length > 10000) {
      setError(
        'Maximum size: 20,000 code characters and 10,000 input characters.',
      )
      return
    }

    requestInProgress.current = true
    setRunning(true)
    setError('')
    setNotice('')

    setResults((previous) => {
      const next = { ...previous }
      delete next[submittedLanguage]
      return next
    })

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 60000)

    try {
      const response = await authenticatedFetch('/api/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: submittedLanguage,
          code: submittedCode,
          stdin: submittedInput,
        }),
        signal: controller.signal,
      })

      const data: unknown = await response.json().catch(() => null)

      if (!response.ok) {
        let message = `Request failed with status ${response.status}.`

        if (typeof data === 'object' && data !== null && 'detail' in data) {
          if (typeof data.detail === 'string') {
            message = data.detail
          } else if (response.status === 422) {
            message =
              'The backend rejected the code or input. Check their sizes.'
          }
        }

        throw new Error(message)
      }

      if (!isExecutionResult(data)) {
        throw new Error('The backend returned an unexpected response.')
      }

      setResults((previous) => ({
        ...previous,
        [submittedLanguage]: {
          result: data,
          code: submittedCode,
          stdin: submittedInput,
        },
      }))
    } catch (caught: unknown) {
      if (controller.signal.aborted) {
        setError(
          'The request timed out. The backend may still be finishing cleanup. Wait briefly before retrying.',
        )
      } else if (caught instanceof TypeError) {
        setError(
          'Could not reach the backend. Check that Uvicorn is running on port 8000.',
        )
      } else {
        setError(
          caught instanceof Error
            ? caught.message
            : 'An unexpected error occurred.',
        )
      }
    } finally {
      window.clearTimeout(timeout)
      requestInProgress.current = false
      setRunning(false)
    }
  }

  return (
    <Workbench name="Compiler">
    <section style={{ padding: '32px 0' }}>
      <ExecutionProviderNotice />
      <span className="eyebrow">CODE WORKSPACE</span>
      <h1 style={{ marginBottom: 8 }}>Compiler</h1>

      <p className="panel-description">
        Write and run Python, C, C++, and Java.
        Drafts and inputs are saved in this browser when storage is available.
      </p>

      {storageErrors.map((message) => (
        <p key={message} role="alert" style={{ color: 'var(--warning)' }}>
          {message}
        </p>
      ))}

      {transfer && (
        <section className="notice" aria-labelledby="transfer-heading">
          <h2 id="transfer-heading">
            {transfer.project
              ? `Open "${transfer.project.name}"?`
              : `Load generated ${incomingLanguage?.label} code?`}
          </h2>

          <p>
            This replaces your current {incomingLanguage?.label} draft
            and clears its execution result. Other language drafts
            remain unchanged.
            {transfer.project
              ? ' The saved project input will also be loaded.'
              : ' Input for this language will be cleared.'}
            {' '}The code will not run automatically.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              marginTop: 18,
            }}
          >
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={acceptTransfer}
            >
              Replace draft and load
            </button>

            <button
              type="button"
              className="secondary-button"
              onClick={cancelTransfer}
            >
              Cancel — keep my draft
            </button>
          </div>

          {busy && (
            <p className="panel-description">
              Wait for the current operation to finish before loading code.
            </p>
          )}
        </section>
      )}

      {notice && (
        <p role="status" className="panel-description">
          {notice}
        </p>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          margin: '24px 0 16px',
        }}
      >
        <label htmlFor="compiler-language">Language</label>

        <select
          id="compiler-language"
          value={language}
          disabled={busy}
          onChange={(event) => {
            setLanguage(event.target.value as Language)
            setError('')
            setNotice('')
          }}
          style={{
            padding: '10px 14px',
            borderRadius: 8,
            border: '1px solid var(--border-strong)',
            background: 'var(--panel-alt)',
            color: 'var(--foreground)',
          }}
        >
          {languages.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>

        <span style={{ color: 'var(--muted)', fontSize: 13 }}>
          {selected.filename}
        </span>

        <button
          type="button"
          className="primary-button"
          disabled={busy || transfer !== null}
          onClick={() => void runCode()}
          style={{
            opacity: busy || transfer !== null ? 0.55 : 1,
            cursor:
              busy || transfer !== null ? 'not-allowed' : 'pointer',
          }}
        >
          {running ? 'Running…' : `Run ${selected.label}`}
        </button>
      </div>

      {language === 'java' && (
        <p className="panel-description">
          Java programs must use public class Main without a package declaration.
        </p>
      )}

      <div
        style={{
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
          borderRadius: 12,
        }}
      >
        <Editor
          height="420px"
          theme="vs-dark"
          language={language}
          path={selected.filename}
          value={drafts[language]}
          onChange={(value) =>
            setDrafts((previous) => ({
              ...previous,
              [language]: value ?? '',
            }))
          }
          loading={<p style={{ padding: 20 }}>Loading local editor…</p>}
          options={{
            automaticLayout: true,
            minimap: { enabled: false },
            fontSize: 14,
            tabSize: 4,
            insertSpaces: true,
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            readOnly: busy,
            padding: { top: 16, bottom: 16 },
            ariaLabel: `${selected.label} source code`,
          }}
        />
      </div>

      <div className="bottom-grid">
        <section className="panel">
          <h2>
            <label htmlFor="standard-input">Standard input</label>
          </h2>
          <p className="panel-description">
            Supply all input before running. Interactive prompts are
            not supported yet.
          </p>

          <textarea
            id="standard-input"
            value={inputs[language]}
            disabled={busy}
            onChange={(event) =>
              setInputs((previous) => ({
                ...previous,
                [language]: event.target.value,
              }))
            }
            placeholder="Program input goes here"
            spellCheck={false}
            style={{
              width: '100%',
              minHeight: 150,
              resize: 'vertical',
              padding: 12,
              borderRadius: 8,
              border: '1px solid var(--border-strong)',
              background: 'var(--page)',
              color: 'var(--foreground)',
              fontFamily: 'monospace',
            }}
          />
        </section>

        <section className="panel" aria-busy={running}>
          <h2>Execution result</h2>

          {running && (
            <p role="status" className="panel-description">
              Compiling if needed and running your program…
            </p>
          )}

          {error && (
            <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.7 }}>
              {error}
            </p>
          )}

          {!running && savedResult && (
            <>
              <p role="status" style={{ color: 'var(--foreground)' }}>
                {statusLabels[savedResult.result.status]}
                {savedResult.result.exit_code !== null &&
                  ` · Exit code ${savedResult.result.exit_code}`}
              </p>

              <p className="panel-description">
                Stage: {savedResult.result.stage}
              </p>

              {resultIsOutdated && (
                <p style={{ color: 'var(--warning)', fontSize: 13 }}>
                  Code or input has changed. Run again to update this result.
                </p>
              )}

              <h3 style={{ fontSize: 13 }}>Standard output</h3>
              <pre style={{ ...outputStyle, color: 'var(--foreground)' }}>
                {savedResult.result.stdout || '(No output)'}
              </pre>

              {savedResult.result.compiler_output && (
                <>
                  <h3 style={{ fontSize: 13 }}>Compiler messages</h3>
                  <pre style={{ ...outputStyle, color: 'var(--warning)' }}>
                    {savedResult.result.compiler_output}
                  </pre>
                </>
              )}

              {savedResult.result.stderr &&
                (savedResult.result.stage !== 'compilation' ||
                  !savedResult.result.compiler_output) && (
                  <>
                    <h3 style={{ fontSize: 13 }}>Error output</h3>
                    <pre style={{ ...outputStyle, color: 'var(--error)' }}>
                      {savedResult.result.stderr}
                    </pre>
                  </>
                )}
            </>
          )}

          {!running && !savedResult && !error && (
            <p className="panel-description">
              Click Run {selected.label} to execute your code.
              Previous execution results are not restored after a reload.
            </p>
          )}
        </section>
      </div>

      <ProjectSavePanel
        key={`${language}:${activeProject?.id ?? 'new'}`}
        language={language}
        code={drafts[language]}
        stdin={inputs[language]}
        project={activeProject}
        disabled={running || transfer !== null}
        onSaved={handleProjectSaved}
        onSavingChange={handleSavingChange}
      />

      <p className="panel-description">
        Execution and compilation limits depend on the provider shown above.
        Drafts survive refreshes, but reopen a database project from Home
        to attach it again before updating.
      </p>
    </section>
    </Workbench>
  )
}