import Editor from './CodeEditor'
import Workbench from './Workbench'
import AIProviderNotice from './AIProviderNotice'
import { authenticatedFetch } from './authClient'
import { useRef, useState } from 'react'
import { usePersistentState } from './usePersistentState'
import type { AIWriterProps, Language } from './workspaceTypes'

type GeneratedCode = {
  code: string
  explanation: string
}

type GenerationResult = {
  language: Language
  prompt: string
  output: GeneratedCode
}

const languages: { value: Language; label: string }[] = [
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
]

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isLanguage(value: unknown): value is Language {
  return languages.some((item) => item.value === value)
}

function isPrompt(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 3000
}

function isGeneratedCode(value: unknown): value is GeneratedCode {
  return (
    isObject(value) &&
    typeof value.code === 'string' &&
    value.code.trim().length > 0 &&
    value.code.length <= 20000 &&
    typeof value.explanation === 'string' &&
    value.explanation.trim().length > 0 &&
    value.explanation.length <= 12000
  )
}

function isSavedResult(value: unknown): value is GenerationResult | null {
  return (
    value === null ||
    (isObject(value) &&
      isLanguage(value.language) &&
      isPrompt(value.prompt) &&
      isGeneratedCode(value.output))
  )
}

export default function AIWriter({
  onOpenCompiler,
}: Partial<AIWriterProps>) {
  const [language, setLanguage, languageStorageError] =
    usePersistentState<Language>(
      'localcodeai.writer.language.v1',
      'python',
      isLanguage,
    )

  const [prompt, setPrompt, promptStorageError] =
    usePersistentState<string>(
      'localcodeai.writer.prompt.v1',
      '',
      isPrompt,
    )

  const [result, setResult, resultStorageError] =
    usePersistentState<GenerationResult | null>(
      'localcodeai.writer.result.v1',
      null,
      isSavedResult,
    )

  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const requestInProgress = useRef(false)

  const storageErrors = Array.from(
    new Set(
      [
        languageStorageError,
        promptStorageError,
        resultStorageError,
      ].filter(Boolean),
    ),
  )

  const resultIsOutdated =
    result !== null &&
    (result.language !== language || result.prompt !== prompt.trim())

  async function generate() {
    if (requestInProgress.current) {
      return
    }

    const submittedPrompt = prompt.trim()
    const submittedLanguage = language

    if (!submittedPrompt) {
      setError('Describe the program you want to generate.')
      return
    }

    if (submittedPrompt.length > 3000) {
      setError('Keep your prompt within 3,000 characters.')
      return
    }

    requestInProgress.current = true
    setGenerating(true)
    setError('')
    setCopyMessage('')

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 210000)

    try {
      const response = await authenticatedFetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: submittedLanguage,
          prompt: submittedPrompt,
        }),
        signal: controller.signal,
      })

      const data: unknown = await response.json().catch(() => null)

      if (!response.ok) {
        let message = `Generation failed with status ${response.status}.`

        if (isObject(data) && 'detail' in data) {
          if (typeof data.detail === 'string') {
            message = data.detail
          } else if (response.status === 422) {
            message = 'The backend rejected the prompt or language.'
          }
        }

        throw new Error(message)
      }

      if (!isGeneratedCode(data)) {
        throw new Error('The backend returned an unexpected response.')
      }

      setResult({
        language: submittedLanguage,
        prompt: submittedPrompt,
        output: data,
      })
    } catch (caught: unknown) {
      if (controller.signal.aborted) {
        setError(
          'The request timed out. The AI service may still be processing it. Wait before retrying.',
        )
      } else if (caught instanceof TypeError) {
        setError(
          'Could not reach the backend. Check the backend and frontend terminals.',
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
      setGenerating(false)
    }
  }

  async function copyCode() {
    if (!result) {
      return
    }

    try {
      await navigator.clipboard.writeText(result.output.code)
      setCopyMessage('Code copied.')
    } catch {
      setCopyMessage(
        'Clipboard access failed. Select the code and copy it manually.',
      )
    }
  }

  return (
    <Workbench name="AI Writer">
    <section style={{ padding: '32px 0' }}>
      <span className="eyebrow">AI CODING ASSISTANT</span>
      <h1 style={{ marginBottom: 8 }}>AI Writer</h1>
    <AIProviderNotice />

      <p className="panel-description">
        Describe a program and generate code using the configured AI model.
        Your prompt and latest completed result are saved in this browser
        when storage is available.
      </p>

      {storageErrors.map((message) => (
        <p key={message} role="alert" style={{ color: 'var(--warning)' }}>
          {message}
        </p>
      ))}

      <section className="panel generated-editor"><h2>Generated code</h2>
        <Editor height="420px" language={result?.language ?? language} value={result?.output.code ?? ''} options={{ readOnly: true, ariaLabel: 'Generated source code', scrollBeyondLastLine: false }} />
        {!result && <p>Describe your program below to generate a draft.</p>}
      </section>
      <div className="io-grid writer-io">
      <section className="panel" style={{ marginTop: 24 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
            marginBottom: 20,
          }}
        >
          <label htmlFor="writer-language">Language</label>

          <select
            id="writer-language"
            value={language}
            disabled={generating}
            onChange={(event) => {
              setLanguage(event.target.value as Language)
              setError('')
              setCopyMessage('')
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
        </div>

        <label
          htmlFor="writer-prompt"
          style={{ display: 'block', marginBottom: 12 }}
        >
          What should the program do?
        </label>

        <textarea
          id="writer-prompt"
          value={prompt}
          disabled={generating}
          maxLength={3000}
          onChange={(event) => {
            setPrompt(event.target.value)
            setError('')
          }}
          placeholder="Example: Read two integers on separate lines and print their sum."
          style={{
            width: '100%',
            minHeight: 160,
            resize: 'vertical',
            padding: 14,
            borderRadius: 8,
            border: '1px solid var(--border-strong)',
            background: 'var(--page)',
            color: 'var(--foreground)',
            lineHeight: 1.7,
          }}
        />

        <p className="panel-description">
          {prompt.length}/3,000 characters. Single-file programs using
          standard libraries.
        </p>

        <button
          type="button"
          className="primary-button"
          disabled={generating || !prompt.trim()}
          onClick={() => void generate()}
          style={{
            opacity: generating || !prompt.trim() ? 0.55 : 1,
            cursor:
              generating || !prompt.trim() ? 'not-allowed' : 'pointer',
          }}
        >
          {generating ? 'Generating…' : 'Generate code'}
        </button>

        {generating && (
          <p role="status" className="panel-description">
            Your AI model is generating a response. The first request
            may take longer while the model loads.
            Any previous result remains visible until a new result succeeds.
          </p>
        )}


      </section>

      <div className="writer-response">
              {error && (
          <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.7 }}>
            {error}
          </p>
        )}
      {!result && <section className="panel"><h2>AI response</h2><p>Explanations and generated-code actions appear here.</p></section>}
      {result && (
        <section className="panel" style={{ marginTop: 24 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 16,
            }}
          >
            <h2>
              Generated{' '}
              {languages.find(
                (item) => item.value === result.language,
              )?.label}{' '}
              code
            </h2>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void copyCode()}
              >
                Copy code
              </button>

              <button
                type="button"
                className="primary-button"
                disabled={!onOpenCompiler || generating}
                onClick={() =>
                  onOpenCompiler?.(
                    result.language,
                    result.output.code,
                  )
                }
                style={{
                  opacity: !onOpenCompiler || generating ? 0.55 : 1,
                  cursor:
                    !onOpenCompiler || generating
                      ? 'not-allowed'
                      : 'pointer',
                }}
              >
                Open in Compiler
              </button>
            </div>
          </div>

          <p className="panel-description">
            AI-generated draft. This code has not been executed or tested
            by the AI Writer. Opening it in the compiler will not run it
            automatically.
          </p>

          {resultIsOutdated && (
            <p style={{ color: 'var(--warning)', fontSize: 13 }}>
              The prompt or language has changed. This is the previous
              result. Open in Compiler transfers the code shown below.
            </p>
          )}

          {copyMessage && (
            <p role="status" className="panel-description">
              {copyMessage}
            </p>
          )}



          <h3 style={{ fontSize: 16 }}>Explanation</h3>

          <p
            style={{
              color: 'var(--muted)',
              lineHeight: 1.8,
              whiteSpace: 'pre-wrap',
            }}
          >
            {result.output.explanation}
          </p>
        </section>
      )}

      </div>
      </div>
      <p className="panel-description">
        Browser storage is not a backup. Copy important generated code
        into a saved project file.
      </p>
    </section>
    </Workbench>
  )
}