import { useRef, useState } from 'react'
import Editor from '@monaco-editor/react'

type Language = 'python' | 'c' | 'cpp' | 'java'

type ExecutionResult = {
  status:
    | 'completed'
    | 'runtime_error'
    | 'timeout'
    | 'output_limit'
    | 'memory_limit'
  exit_code: number | null
  stdout: string
  stderr: string
  output_limited: boolean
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
  python: 'print("Hello from LocalCodeAI!")\n',
  c: `#include <stdio.h>

int main(void) {
    printf("Hello from LocalCodeAI!\\n");
    return 0;
}
`,
  cpp: `#include <iostream>

int main() {
    std::cout << "Hello from LocalCodeAI!" << std::endl;
    return 0;
}
`,
  java: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from LocalCodeAI!");
    }
}
`,
}

const statusLabels: Record<ExecutionResult['status'], string> = {
  completed: 'Completed',
  runtime_error: 'Program error',
  timeout: 'Time limit exceeded',
  output_limit: 'Output limit reached',
  memory_limit: 'Memory limit exceeded',
}

function isExecutionResult(value: unknown): value is ExecutionResult {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const result = value as Record<string, unknown>

  return (
    typeof result.status === 'string' &&
    Object.prototype.hasOwnProperty.call(statusLabels, result.status) &&
    (result.exit_code === null ||
      (typeof result.exit_code === 'number' &&
        Number.isInteger(result.exit_code))) &&
    typeof result.stdout === 'string' &&
    typeof result.stderr === 'string' &&
    typeof result.output_limited === 'boolean'
  )
}

export default function Compiler() {
  const [language, setLanguage] = useState<Language>('python')
  const [drafts, setDrafts] = useState<Record<Language, string>>({
    ...starterCode,
  })
  const [inputs, setInputs] = useState<Record<Language, string>>({
    python: '',
    c: '',
    cpp: '',
    java: '',
  })
  const [running, setRunning] = useState(false)
  const [savedResult, setSavedResult] = useState<SavedResult | null>(null)
  const [error, setError] = useState('')
  const requestInProgress = useRef(false)

  const selected = languages.find((item) => item.value === language)!
  const executionSupported = language === 'python'

  const resultIsOutdated =
    savedResult !== null &&
    (savedResult.code !== drafts.python ||
      savedResult.stdin !== inputs.python)

  async function runCode() {
    if (!executionSupported || requestInProgress.current) {
      return
    }

    const submittedCode = drafts.python
    const submittedInput = inputs.python

    if (!submittedCode.trim()) {
      setError('Enter some Python code before running.')
      return
    }

    requestInProgress.current = true
    setRunning(true)
    setError('')
    setSavedResult(null)

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 30000)

    try {
      const response = await fetch('/api/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          language: 'python',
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
              'Check your code and input lengths. Maximum: 20,000 code characters and 10,000 input characters.'
          }
        }

        throw new Error(message)
      }

      if (!isExecutionResult(data)) {
        throw new Error('The backend returned an unexpected response.')
      }

      setSavedResult({
        result: data,
        code: submittedCode,
        stdin: submittedInput,
      })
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
    <section style={{ padding: '32px 0' }}>
      <span className="eyebrow">CODE WORKSPACE</span>
      <h1 style={{ marginBottom: 8 }}>Compiler</h1>

      <p style={{ color: '#acb7cd', lineHeight: 1.7 }}>
        Python execution is connected. C, C++, and Java execution will
        be added next.
      </p>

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
          disabled={running}
          onChange={(event) => {
            setLanguage(event.target.value as Language)
            setError('')
          }}
          style={{
            padding: '10px 14px',
            borderRadius: 8,
            border: '1px solid #40506b',
            background: '#172135',
            color: '#eef2fc',
          }}
        >
          {languages.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>

        <span style={{ color: '#acb7cd', fontSize: 13 }}>
          {selected.filename}
        </span>

        <button
          type="button"
          className="primary-button"
          disabled={running || !executionSupported}
          onClick={() => void runCode()}
          style={{
            opacity: running || !executionSupported ? 0.55 : 1,
            cursor:
              running || !executionSupported ? 'not-allowed' : 'pointer',
          }}
        >
          {running
            ? 'Running…'
            : executionSupported
              ? 'Run Python'
              : 'Execution coming next'}
        </button>
      </div>

      <div
        style={{
          overflow: 'hidden',
          border: '1px solid #344362',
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
            readOnly: running,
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
            disabled={running}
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
              border: '1px solid #40506b',
              background: '#0d1119',
              color: '#eef2fc',
              fontFamily: 'monospace',
            }}
          />
        </section>

        <section className="panel" aria-busy={running}>
          <h2>Execution result</h2>

          {running && (
            <p role="status" className="panel-description">
              Starting the container and running your program…
            </p>
          )}

          {error && (
            <p role="alert" style={{ color: '#ffb4b4', lineHeight: 1.7 }}>
              {error}
            </p>
          )}

          {!executionSupported && (
            <p className="panel-description">
              Execution is not connected for {selected.label} yet.
            </p>
          )}

          {executionSupported && !running && savedResult && (
            <>
              <p role="status" style={{ color: '#c5d4ff' }}>
                {statusLabels[savedResult.result.status]}
                {savedResult.result.exit_code !== null &&
                  ` · Exit code ${savedResult.result.exit_code}`}
              </p>

              {resultIsOutdated && (
                <p style={{ color: '#f2cc8f', fontSize: 13 }}>
                  Code or input has changed. Run again to update this result.
                </p>
              )}

              <h3 style={{ fontSize: 13 }}>Standard output</h3>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                  maxHeight: 240,
                  overflow: 'auto',
                  color: '#dce6ff',
                }}
              >
                {savedResult.result.stdout || '(No output)'}
              </pre>

              {savedResult.result.stderr && (
                <>
                  <h3 style={{ fontSize: 13 }}>Error output</h3>
                  <pre
                    style={{
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'anywhere',
                      maxHeight: 240,
                      overflow: 'auto',
                      color: '#ffb4b4',
                    }}
                  >
                    {savedResult.result.stderr}
                  </pre>
                </>
              )}
            </>
          )}

          {executionSupported && !running && !savedResult && !error && (
            <p className="panel-description">
              Click Run Python to execute your code.
            </p>
          )}
        </section>
      </div>

      <p className="panel-description">
        Programs have a five-second execution limit. Drafts remain
        available during navigation but are not saved across page reloads.
      </p>
    </section>
  )
}