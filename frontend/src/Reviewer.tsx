import Workbench from './Workbench'
import ExecutionProviderNotice from './ExecutionProviderNotice'
import AIProviderNotice from './AIProviderNotice'
import { authenticatedFetch } from './authClient'
import { useRef, useState } from 'react'
import Editor from './CodeEditor'
import { usePersistentState } from './usePersistentState'
import type { Language } from './workspaceTypes'
import { makeReviewReport, reviewReportText } from './reviewReport'
import type { ReviewExecution, ReviewResult, SavedReview, Severity } from './reviewReport'

function isExecution(value: unknown): value is ReviewExecution {
  return isObject(value) && ['completed', 'compile_error', 'runtime_error', 'timeout', 'output_limit', 'memory_limit'].includes(String(value.status)) &&
    ['compilation', 'execution', 'container'].includes(String(value.stage)) && (value.exit_code === null || (typeof value.exit_code === 'number' && Number.isInteger(value.exit_code))) &&
    typeof value.stdout === 'string' && typeof value.stderr === 'string' && typeof value.compiler_output === 'string' && typeof value.output_limited === 'boolean'
}

const languages: {
  value: Language
  label: string
  filename: string
}[] = [
  { value: 'python', label: 'Python', filename: 'review.py' },
  { value: 'c', label: 'C', filename: 'review.c' },
  { value: 'cpp', label: 'C++', filename: 'review.cpp' },
  { value: 'java', label: 'Java', filename: 'Review.java' },
]

const initialDrafts: Record<Language, string> = {
  python: 'print(missing_name)\n',
  c: '',
  cpp: '',
  java: '',
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isLanguage(value: unknown): value is Language {
  return languages.some((item) => item.value === value)
}

function isLanguageMap(
  value: unknown,
): value is Record<Language, string> {
  return (
    isObject(value) &&
    languages.every((item) => typeof value[item.value] === 'string')
  )
}

function isIntent(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 2000
}

function isSeverity(value: unknown): value is Severity {
  return value === 'high' || value === 'medium' || value === 'low'
}

function isLocation(value: unknown): boolean {
  return (
    value === null ||
    (typeof value === 'number' && Number.isInteger(value) && value > 0)
  )
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string')
  )
}

function isReviewResult(value: unknown): value is ReviewResult {
  return (
    isObject(value) &&
    isLanguage(value.language) &&
    typeof value.summary === 'string' &&
    isStringArray(value.program_flow) &&
    isStringArray(value.checks_performed) &&
    isStringArray(value.limitations) &&
    typeof value.executed === 'boolean' &&
    (value.run_requested === undefined || typeof value.run_requested === 'boolean') &&
    (value.execution === undefined || value.execution === null || isExecution(value.execution)) &&
    Array.isArray(value.tool_findings) &&
    value.tool_findings.every(
      (item) =>
        isObject(item) &&
        typeof item.source === 'string' &&
        typeof item.rule === 'string' &&
        isSeverity(item.severity) &&
        isLocation(item.line) &&
        isLocation(item.column) &&
        typeof item.message === 'string',
    ) &&
    Array.isArray(value.ai_suggestions) &&
    value.ai_suggestions.every(
      (item) =>
        isObject(item) &&
        typeof item.title === 'string' &&
        isSeverity(item.severity) &&
        isLocation(item.line) &&
        typeof item.explanation === 'string' &&
        typeof item.suggestion === 'string',
    )
  )
}

function isSavedReview(value: unknown): value is SavedReview | null {
  return (
    value === null ||
    (isObject(value) &&
      typeof value.code === 'string' &&
      value.code.length <= 12000 &&
      isIntent(value.intendedBehavior) &&
      (value.reviewedAt === undefined || (typeof value.reviewedAt === 'string' && Number.isFinite(Date.parse(value.reviewedAt)))) &&
      (value.stdin === undefined || (typeof value.stdin === 'string' && value.stdin.length <= 10000)) &&
      isReviewResult(value.result))
  )
}

const findingStyle = {
  marginTop: 16,
  padding: 18,
  border: '1px solid var(--border-strong)',
  borderRadius: 10,
  background: 'var(--page)',
}

export default function Reviewer() {
  const [language, setLanguage, languageStorageError] =
    usePersistentState<Language>(
      'localcodeai.reviewer.language.v1',
      'python',
      isLanguage,
    )

  const [drafts, setDrafts, draftStorageError] =
    usePersistentState<Record<Language, string>>(
      'localcodeai.reviewer.drafts.v1',
      initialDrafts,
      isLanguageMap,
    )

  const [intendedBehavior, setIntendedBehavior, intentStorageError] =
    usePersistentState<string>(
      'localcodeai.reviewer.intent.v1',
      '',
      isIntent,
    )

  const [savedReview, setSavedReview, reviewStorageError] =
    usePersistentState<SavedReview | null>(
      'localcodeai.reviewer.result.v1',
      null,
      isSavedReview,
    )

  const [stdin, setStdin, stdinStorageError] = usePersistentState<string>('codecircuit.reviewer.stdin.v1', '', (value): value is string => typeof value === 'string' && value.length <= 10000)
  const [allowRun, setAllowRun] = useState(false)
  const [includeReportSource, setIncludeReportSource] = useState(false)
  const [exportNotice, setExportNotice] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [error, setError] = useState('')
  const requestInProgress = useRef(false)

  const selected = languages.find((item) => item.value === language)!
  const result = savedReview?.result

  const storageErrors = Array.from(
    new Set(
      [
        languageStorageError,
        draftStorageError,
        intentStorageError,
        reviewStorageError,
        stdinStorageError,
      ].filter(Boolean),
    ),
  )

  const outdated =
    savedReview !== null &&
    (savedReview.result.language !== language ||
      savedReview.code !== drafts[language] ||
      savedReview.intendedBehavior !== intendedBehavior.trim() ||
      (savedReview.stdin !== undefined && savedReview.stdin !== stdin))

  async function reviewCode(run = false) {
    if (requestInProgress.current || (run && !allowRun)) {
      return
    }

    const submittedCode = drafts[language]
    const submittedLanguage = language
    const submittedBehavior = intendedBehavior.trim()
    const submittedInput = stdin

    if (!submittedCode.trim()) {
      setError('Enter code to review.')
      return
    }

    if (submittedCode.length > 12000) {
      setError('Review supports up to 12,000 code characters.')
      return
    }

    requestInProgress.current = true
    setReviewing(true)
    setError('')

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 210000)

    try {
      const response = await authenticatedFetch(run ? '/api/review/run' : '/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: submittedLanguage,
          code: submittedCode,
          intended_behavior: submittedBehavior,
          stdin: run ? submittedInput : '',
        }),
        signal: controller.signal,
      })

      const data: unknown = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          isObject(data) && typeof data.detail === 'string'
            ? data.detail
            : `Review request failed with status ${response.status}.`,
        )
      }

      if (!isReviewResult(data) || data.language !== submittedLanguage) {
        throw new Error('The backend returned an unexpected review.')
      }

      setSavedReview({
        code: submittedCode,
        intendedBehavior: submittedBehavior,
        ...(run ? { stdin: submittedInput } : {}),
        result: data,
        reviewedAt: new Date().toISOString(),
      })
    } catch (caught: unknown) {
      setError(
        controller.signal.aborted
          ? 'The review request timed out. The AI service may still be working. Wait before retrying.'
          : caught instanceof Error
            ? caught.message
            : 'Could not complete the review.',
      )
    } finally {
      window.clearTimeout(timeout)
      requestInProgress.current = false
      setReviewing(false)
      if (run) setAllowRun(false)
    }
  }

  function exportReport(format: 'text' | 'json') {
    if (!savedReview) return
    try {
      const report = makeReviewReport(savedReview, includeReportSource, outdated, new Date().toISOString())
      const content = format === 'json' ? JSON.stringify(report, null, 2) : reviewReportText(report)
      const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `codecircuit-review-${report.language}.${format === 'json' ? 'json' : 'txt'}`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportNotice('Report download requested. Check browser downloads. This contains the saved submission, not current editor changes.')
    } catch {
      setExportNotice('The report could not be downloaded. You can still copy the findings below.')
    }
  }

  return (
    <Workbench name="Reviewer">
    <section style={{ padding: '32px 0' }}>
      <ExecutionProviderNotice />
      <span className="eyebrow">UNDERSTAND AND IMPROVE</span>
      <h1>Code Reviewer</h1>
    <AIProviderNotice />

      <p className="panel-description">
        Choose source-only analysis or explicitly run the program before reviewing it. Automated checks currently
        support Python; AI review supports all four languages.
      </p>

      <p className="panel-description">
        Drafts, intended behavior, and the latest completed review are saved
        in this browser when storage is available.
      </p>

      {storageErrors.map((message) => (
        <p key={message} role="alert" style={{ color: 'var(--warning)' }}>
          {message}
        </p>
      ))}

      <div
        style={{
          display: 'flex',
          gap: 16,
          alignItems: 'center',
          margin: '24px 0',
        }}
      >
        <label htmlFor="review-language">Language</label>
        <select
          id="review-language"
          value={language}
          disabled={reviewing}
          onChange={(event) => {
            setLanguage(event.target.value as Language)
            setError('')
          }}
          style={{
            padding: 10,
            background: 'var(--panel-alt)',
            color: 'var(--foreground)',
            border: '1px solid var(--border-strong)',
            borderRadius: 8,
          }}
        >
          {languages.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div
        style={{
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
          borderRadius: 12,
        }}
      >
        <Editor
          height="360px"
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
          options={{
            automaticLayout: true,
            minimap: { enabled: false },
            fontSize: 14,
            wordWrap: 'on',
            readOnly: reviewing,
            scrollBeyondLastLine: false,
            ariaLabel: `${selected.label} code to review`,
          }}
        />
      </div>

      <div className="io-grid review-io">
      <section className="panel" style={{ marginTop: 24 }}>
        <label htmlFor="review-intent">Intended behavior — optional</label>
        <textarea
          id="review-intent"
          value={intendedBehavior}
          disabled={reviewing}
          maxLength={2000}
          onChange={(event) => setIntendedBehavior(event.target.value)}
          placeholder="Describe what this program should do."
          style={{
            display: 'block',
            width: '100%',
            minHeight: 100,
            margin: '14px 0',
            padding: 14,
            background: 'var(--page)',
            color: 'var(--foreground)',
            border: '1px solid var(--border-strong)',
            borderRadius: 8,
            resize: 'vertical',
          }}
        />

        <button
          type="button"
          className="primary-button"
          disabled={reviewing || !drafts[language].trim()}
          onClick={() => void reviewCode()}
        >
          {reviewing ? 'Reviewing…' : 'Review code'}
        </button>

        <section className="review-run-options">
          <h2>Optional run before review</h2>
          <label htmlFor="review-stdin">Standard input for this run</label>
          <textarea id="review-stdin" value={stdin} disabled={reviewing} maxLength={10000} rows={4}
            onChange={(event) => setStdin(event.target.value)} placeholder="Provide all input before running." />
          <label className="attachment-consent"><input type="checkbox" checked={allowRun} disabled={reviewing}
            onChange={(event) => setAllowRun(event.target.checked)} />Allow this program to run in the execution provider shown above when I click Run and review.</label>
          <p className="panel-description">One run, five-second execution limit, compilation limit 15 seconds. Program networking is disabled. Results describe only this input; this is not a breakpoint debugger.</p>
          <button type="button" className="secondary-button" disabled={reviewing || !allowRun || !drafts[language].trim()} onClick={() => void reviewCode(true)}>Run and review</button>
        </section>

        {reviewing && (
          <p role="status" className="panel-description">
            Running checks and requesting AI analysis.
            Any previous review remains below until a new review succeeds.
          </p>
        )}


      </section>

      <section className="review-output" aria-label="Review output">
        {error && (
          <p role="alert" style={{ color: 'var(--error)' }}>
            {error}
          </p>
        )}
      {!result && <div className="panel"><h2>Review output</h2><p>Your analysis and execution results will appear here.</p></div>}
      {result && (
        <div style={{ display: 'grid', gap: 24, marginTop: 24 }}>
          <p className="panel-description">
            Latest completed review ·{' '}
            {languages.find((item) => item.value === result.language)?.label}.
            This is a stored result, not a live assessment.
          </p>

          {outdated && (
            <p role="status" style={{ color: 'var(--warning)' }}>
              Code, language, intended behavior, or run input has changed. These results
              belong to the previous submission.
            </p>
          )}

          <section className="panel review-export" aria-label="Download review report">
            <h2>Download review report</h2>
            <p className="panel-description">Exports the saved review, findings, execution observations, and limitations. Current editor edits are not included. Diagnostics and AI findings may contain code or input data even when the source option is off; review before sharing.</p>
            <label className="attachment-consent"><input type="checkbox" checked={includeReportSource}
              onChange={(event) => setIncludeReportSource(event.target.checked)} />Include the reviewed source code and recorded standard input</label>
            <button type="button" className="secondary-button" onClick={() => exportReport('text')}>Download text report</button>
            <button type="button" className="secondary-button" onClick={() => exportReport('json')}>Download JSON report</button>
            {exportNotice && <p role="status">{exportNotice}</p>}
          </section>
          {result.run_requested && <section className="panel">
            <h2>Observed execution result</h2>
            {result.execution ? <>
              <p>Status: {result.execution.status} · Stage: {result.execution.stage} · Exit code: {result.execution.exit_code ?? 'unavailable'}</p>
              <h3>Standard output</h3><pre className="attachment-preview">{result.execution.stdout || '(empty)'}</pre>
              <h3>Standard error</h3><pre className="attachment-preview">{result.execution.stderr || '(empty)'}</pre>
              {result.execution.compiler_output && <><h3>Compiler diagnostics</h3><pre className="attachment-preview">{result.execution.compiler_output}</pre></>}
              {result.execution.output_limited && <p>Output reached the runner limit.</p>}
            </> : <p>Execution was unavailable. See limitations below. Source checks may still have completed.</p>}
            <p className="panel-description">Runner observations are shown separately from AI suggestions. Passing this run does not establish correctness for other inputs.</p>
          </section>}
          <section className="panel">
            <h2>AI summary</h2>
            <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>
              {result.summary}
            </p>

            <h3>Program flow — AI explanation</h3>
            {result.program_flow.length > 0 ? (
              <ol style={{ paddingLeft: 22, lineHeight: 1.9 }}>
                {result.program_flow.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
            ) : (
              <p className="panel-description">
                AI program-flow explanation is unavailable.
              </p>
            )}
          </section>

          <section className="panel">
            <h2>Automated tool findings</h2>
            <p className="panel-description">
              Reported by analysis tools. These findings are not a complete
              assessment of correctness.
            </p>

            {result.tool_findings.length === 0 && (
              <p>
                No tool findings returned. See Checks performed below
                to confirm which checks ran.
              </p>
            )}

            {result.tool_findings.map((finding, index) => (
              <article key={index} style={findingStyle}>
                <strong>{finding.source} · {finding.rule}</strong>
                <p className="panel-description">
                  Severity: {finding.severity}
                  {finding.line !== null && ` · Line ${finding.line}`}
                  {finding.column !== null && ` · Column ${finding.column}`}
                </p>
                <p>{finding.message}</p>
              </article>
            ))}
          </section>

          <section className="panel">
            <h2>AI suggestions — verify before applying</h2>

            {result.ai_suggestions.length === 0 && (
              <p>
                No AI suggestions returned. This does not establish
                that the program is correct.
              </p>
            )}

            {result.ai_suggestions.map((finding, index) => (
              <article key={index} style={findingStyle}>
                <h3 style={{ marginTop: 0 }}>{finding.title}</h3>
                <p className="panel-description">
                  Estimated severity: {finding.severity}
                  {finding.line !== null &&
                    ` · Suggested line ${finding.line}`}
                </p>
                <p style={{ lineHeight: 1.8 }}>{finding.explanation}</p>
                <p style={{ color: 'var(--accent)', lineHeight: 1.8 }}>
                  Suggestion: {finding.suggestion}
                </p>
              </article>
            ))}
          </section>

          <section className="panel">
            <h2>Checks performed</h2>
            {result.checks_performed.length > 0 ? (
              <ul style={{ lineHeight: 1.9 }}>
                {result.checks_performed.map((check, index) => (
                  <li key={index}>{check}</li>
                ))}
              </ul>
            ) : (
              <p>No analysis checks completed.</p>
            )}

            <h3>Limitations</h3>
            <ul style={{ lineHeight: 1.9 }}>
              {result.limitations.map((limitation, index) => (
                <li key={index}>{limitation}</li>
              ))}
            </ul>

            <p>Confirmed program execution: {result.executed ? 'Yes' : 'Not confirmed'}</p>
          </section>
        </div>
      )}

      <p className="panel-description">
        Browser storage is not a backup. Keep separate copies of important code.
      </p>
      </section>
      </div>
    </section>
    </Workbench>
  )
}