import Workbench from './Workbench'
import ExecutionProviderNotice from './ExecutionProviderNotice'
import AttemptHistory from './AttemptHistory'
import { authHeaders, authenticatedFetch } from './authClient'
import { useEffect, useRef, useState } from 'react'
import Editor from './CodeEditor'
import { usePersistentState } from './usePersistentState'
import type { Language } from './workspaceTypes'

type QuestionSummary = {
  id: string
  title: string
  difficulty: string
  topic: string
}

type Question = QuestionSummary & {
  statement: string
  input_format: string
  output_format: string
  constraints: string[]
  examples: {
    stdin: string
    expected_output: string
    explanation: string
  }[]
  supported_languages: Language[]
}

type Mode = 'samples' | 'submit'

const verdicts = [
  'accepted',
  'wrong_answer',
  'compile_error',
  'runtime_error',
  'timeout',
  'output_limit',
  'memory_limit',
] as const

type Verdict = (typeof verdicts)[number]

type PracticeResult = {
  question_id: string
  language: Language
  mode: Mode
  verdict: Verdict
  passed_tests: number
  total_tests: number
  passed_percentage: number
  tests: {
    number: number
    verdict: Verdict
    sample: boolean
  }[]
  feedback: string
}

type SavedResult = {
  code: string
  result: PracticeResult
}

const languages: { value: Language; label: string }[] = [
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
]

const starters: Record<Language, string> = {
  python: '# Write your solution here.\n',
  c: `#include <stdio.h>

int main(void) {
    /* Write your solution here. */
    return 0;
}
`,
  cpp: `#include <iostream>

int main() {
    // Write your solution here.
    return 0;
}
`,
  java: `public class Main {
    public static void main(String[] args) {
        // Write your solution here.
    }
}
`,
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isLanguage(value: unknown): value is Language {
  return languages.some((item) => item.value === value)
}

function isQuestionId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 100
}

function isDrafts(value: unknown): value is Record<string, string> {
  return (
    isObject(value) &&
    Object.values(value).every((item) => typeof item === 'string')
  )
}

function isSummary(value: unknown): value is QuestionSummary {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.difficulty === 'string' &&
    typeof value.topic === 'string'
  )
}

function isQuestion(value: unknown): value is Question {
  if (!isSummary(value)) {
    return false
  }

  const item = value as unknown as Record<string, unknown>

  return (
    typeof item.statement === 'string' &&
    typeof item.input_format === 'string' &&
    typeof item.output_format === 'string' &&
    Array.isArray(item.constraints) &&
    item.constraints.every((entry) => typeof entry === 'string') &&
    Array.isArray(item.examples) &&
    item.examples.every(
      (entry) =>
        isObject(entry) &&
        typeof entry.stdin === 'string' &&
        typeof entry.expected_output === 'string' &&
        typeof entry.explanation === 'string',
    ) &&
    Array.isArray(item.supported_languages) &&
    item.supported_languages.length > 0 &&
    item.supported_languages.every(isLanguage)
  )
}

function isVerdict(value: unknown): value is Verdict {
  return verdicts.some((verdict) => verdict === value)
}

function isResult(value: unknown): value is PracticeResult {
  if (!isObject(value)) {
    return false
  }

  return (
    isQuestionId(value.question_id) &&
    isLanguage(value.language) &&
    (value.mode === 'samples' || value.mode === 'submit') &&
    isVerdict(value.verdict) &&
    typeof value.passed_tests === 'number' &&
    Number.isInteger(value.passed_tests) &&
    value.passed_tests >= 0 &&
    typeof value.total_tests === 'number' &&
    Number.isInteger(value.total_tests) &&
    value.total_tests > 0 &&
    value.passed_tests <= value.total_tests &&
    typeof value.passed_percentage === 'number' &&
    Number.isFinite(value.passed_percentage) &&
    value.passed_percentage >= 0 &&
    value.passed_percentage <= 100 &&
    typeof value.feedback === 'string' &&
    Array.isArray(value.tests) &&
    value.tests.length === value.total_tests &&
    value.tests.every(
      (test) =>
        isObject(test) &&
        typeof test.number === 'number' &&
        Number.isInteger(test.number) &&
        test.number > 0 &&
        isVerdict(test.verdict) &&
        typeof test.sample === 'boolean',
    )
  )
}

function isSavedResult(value: unknown): value is SavedResult | null {
  return (
    value === null ||
    (isObject(value) &&
      typeof value.code === 'string' &&
      value.code.length <= 20000 &&
      isResult(value.result))
  )
}

async function readResponse(response: Response): Promise<unknown> {
  const data: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(
      isObject(data) && typeof data.detail === 'string'
        ? data.detail
        : `Request failed with status ${response.status}.`,
    )
  }

  return data
}

function labelVerdict(verdict: Verdict) {
  return verdict.replaceAll('_', ' ')
}

const selectStyle = {
  padding: 10,
  borderRadius: 8,
  border: '1px solid var(--border-strong)',
  background: 'var(--panel-alt)',
  color: 'var(--foreground)',
}

export default function Practice({ libraryVersion = 0 }: { libraryVersion?: number }) {
  const [questions, setQuestions] = useState<QuestionSummary[]>([])
  const [question, setQuestion] = useState<Question | null>(null)

  const [questionId, setQuestionId, questionStorageError] =
    usePersistentState<string>(
      'localcodeai.practice.question.v1',
      '',
      isQuestionId,
    )

  const [language, setLanguage, languageStorageError] =
    usePersistentState<Language>(
      'localcodeai.practice.language.v1',
      'python',
      isLanguage,
    )

  const [drafts, setDrafts, draftStorageError] =
    usePersistentState<Record<string, string>>(
      'localcodeai.practice.drafts.v1',
      {},
      isDrafts,
    )

  const [savedResult, setSavedResult, resultStorageError] =
    usePersistentState<SavedResult | null>(
      'localcodeai.practice.result.v1',
      null,
      isSavedResult,
    )

  const [listLoading, setListLoading] = useState(true)
  const [questionLoading, setQuestionLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [listError, setListError] = useState('')
  const [questionError, setQuestionError] = useState('')
  const [submissionError, setSubmissionError] = useState('')
  const [reload, setReload] = useState(0)
  const requestInProgress = useRef(false)

  const loading = listLoading || questionLoading

  const storageErrors = Array.from(
    new Set(
      [
        questionStorageError,
        languageStorageError,
        draftStorageError,
        resultStorageError,
      ].filter(Boolean),
    ),
  )

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    let active = true

    async function loadQuestions() {
      setListLoading(true)
      setListError('')

      try {
        const response = await authenticatedFetch('/api/practice/questions', {
          signal: controller.signal,
        })
        const data = await readResponse(response)

        if (!Array.isArray(data) || !data.every(isSummary)) {
          throw new Error('The backend returned an invalid question list.')
        }

        if (active) {
          setQuestions(data)

          setQuestionId((previous) =>
            data.some((item) => item.id === previous)
              ? previous
              : data[0]?.id ?? '',
          )

          if (data.length === 0) {
            setQuestion(null)
            setListError('No practice questions are available.')
          }
        }
      } catch (caught: unknown) {
        if (active) {
          setListError(
            controller.signal.aborted
              ? 'Loading questions timed out. Check the backend and retry.'
              : caught instanceof Error
                ? caught.message
                : 'Could not load questions.',
          )
        }
      } finally {
        window.clearTimeout(timeout)

        if (active) {
          setListLoading(false)
        }
      }
    }

    void loadQuestions()

    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [reload, setQuestionId, libraryVersion])

  useEffect(() => {
    if (!questionId || !questions.some((item) => item.id === questionId)) {
      return
    }

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    let active = true

    async function loadQuestion() {
      setQuestionLoading(true)
      setQuestion(null)
      setQuestionError('')

      try {
        const response = await authenticatedFetch(
          `/api/practice/questions/${encodeURIComponent(questionId)}`,
          { signal: controller.signal },
        )
        const data = await readResponse(response)

        if (!isQuestion(data) || data.id !== questionId) {
          throw new Error('The backend returned an invalid question.')
        }

        if (active) {
          setQuestion(data)
          setLanguage((current) =>
            data.supported_languages.includes(current)
              ? current
              : data.supported_languages[0],
          )
        }
      } catch (caught: unknown) {
        if (active) {
          setQuestionError(
            controller.signal.aborted
              ? 'Loading the question timed out. Retry using Reload questions.'
              : caught instanceof Error
                ? caught.message
                : 'Could not load the question.',
          )
        }
      } finally {
        window.clearTimeout(timeout)

        if (active) {
          setQuestionLoading(false)
        }
      }
    }

    void loadQuestion()

    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [questionId, questions, setLanguage])

  const draftKey = `${questionId}:${language}`
  const code = drafts[draftKey] ?? starters[language]

  const currentResult =
    savedResult?.result.question_id === questionId &&
    savedResult.result.language === language
      ? savedResult
      : null

  async function submit(mode: Mode) {
    if (
      !question ||
      question.id !== questionId ||
      loading ||
      requestInProgress.current
    ) {
      return
    }

    if (!code.trim() || code.length > 20000) {
      setSubmissionError('Enter a solution of up to 20,000 characters.')
      return
    }

    const submittedCode = code
    const submittedLanguage = language
    const submittedQuestion = question.id

    requestInProgress.current = true
    setRunning(true)
    setSubmissionError('')

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 300000)

    try {
      const response = await authenticatedFetch('/api/practice/submit', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question_id: submittedQuestion,
          language: submittedLanguage,
          code: submittedCode,
          mode,
        }),
        signal: controller.signal,
      })

      const data = await readResponse(response)

      if (
        !isResult(data) ||
        data.question_id !== submittedQuestion ||
        data.language !== submittedLanguage ||
        data.mode !== mode
      ) {
        throw new Error('The backend returned an unexpected test result.')
      }

      setSavedResult({ code: submittedCode, result: data })
      window.dispatchEvent(new Event('codecircuit-attempt-saved'))
    } catch (caught: unknown) {
      setSubmissionError(
        controller.signal.aborted
          ? 'The request timed out. Evaluation may still be finishing. Wait before retrying.'
          : caught instanceof Error
            ? caught.message
            : 'Could not evaluate the solution.',
      )
    } finally {
      window.clearTimeout(timeout)
      requestInProgress.current = false
      setRunning(false)
    }
  }

  return (
    <Workbench name="Practice">
    <section style={{ padding: '32px 0' }}>
      <ExecutionProviderNotice />
      <span className="eyebrow">LEARN THROUGH PRACTICE</span>
      <h1>Coding Practice</h1>

      <p className="panel-description">
        Solve a question, run samples, then submit against the complete
        test set. Scores come from execution, not AI estimates.
      </p>

      <p className="panel-description">
        Solution drafts, selected question, language, and the latest
        completed result are saved in this browser when storage is available.
      </p>

      {storageErrors.map((message) => (
        <p key={message} role="alert" style={{ color: 'var(--warning)' }}>
          {message}
        </p>
      ))}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          alignItems: 'center',
          margin: '24px 0',
        }}
      >
        <label htmlFor="practice-question">Question</label>
        <select
          id="practice-question"
          value={questionId}
          disabled={running || loading || questions.length === 0}
          onChange={(event) => {
            setQuestionId(event.target.value)
            setQuestion(null)
            setSubmissionError('')
          }}
          style={{ ...selectStyle, maxWidth: '100%' }}
        >
          {questions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="secondary-button"
          disabled={running || loading}
          onClick={() => setReload((previous) => previous + 1)}
        >
          Reload questions
        </button>
      </div>

      {loading && <p role="status">Loading question…</p>}

      {[listError, questionError]
        .filter(Boolean)
        .map((message, index) => (
          <p
            key={index}
            role="alert"
            style={{ color: 'var(--error)', lineHeight: 1.8 }}
          >
            {message}
          </p>
        ))}

      {question && question.id === questionId && !loading && (
        <>
          <section className="panel">
            <h2>{question.title}</h2>
            <p className="panel-description">
              {question.difficulty} · {question.topic}
            </p>
            <p style={{ lineHeight: 1.8 }}>{question.statement}</p>

            <h3>Input</h3>
            <p>{question.input_format}</p>
            <h3>Output</h3>
            <p>{question.output_format}</p>

            <h3>Constraints</h3>
            <ul style={{ lineHeight: 1.8 }}>
              {question.constraints.map((constraint, index) => (
                <li key={index}>{constraint}</li>
              ))}
            </ul>

            {question.examples.map((example, index) => (
              <div key={index} style={{ marginTop: 24 }}>
                <h3>Example {index + 1}</h3>
                <p>Input</p>
                <pre style={{ whiteSpace: 'pre-wrap' }}>
                  {example.stdin}
                </pre>
                <p>Expected output</p>
                <pre style={{ whiteSpace: 'pre-wrap' }}>
                  {example.expected_output}
                </pre>
                <p className="panel-description">
                  {example.explanation}
                </p>
              </div>
            ))}
          </section>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 14,
              margin: '24px 0',
            }}
          >
            <label htmlFor="practice-language">Language</label>
            <select
              id="practice-language"
              value={language}
              disabled={running}
              onChange={(event) => {
                setLanguage(event.target.value as Language)
                setSubmissionError('')
              }}
              style={selectStyle}
            >
              {languages
                .filter((item) =>
                  question.supported_languages.includes(item.value),
                )
                .map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
            </select>

            <button
              type="button"
              className="secondary-button"
              disabled={running}
              onClick={() => void submit('samples')}
            >
              Run samples
            </button>

            <button
              type="button"
              className="primary-button"
              disabled={running}
              onClick={() => void submit('submit')}
            >
              {running ? 'Evaluating…' : 'Submit solution'}
            </button>
          </div>

          {language === 'java' && (
            <p className="panel-description">
              Use public class Main without a package declaration.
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
              height="400px"
              theme="vs-dark"
              language={language}
              path={`practice/${question.id}/${
                language === 'java' ? 'Main' : 'main'
              }.${language === 'python' ? 'py' : language}`}
              value={code}
              onChange={(value) =>
                setDrafts((previous) => ({
                  ...previous,
                  [draftKey]: value ?? '',
                }))
              }
              options={{
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: 14,
                wordWrap: 'on',
                readOnly: running,
                scrollBeyondLastLine: false,
                ariaLabel: 'Practice solution source code',
              }}
            />
          </div>

          <div className="io-grid practice-io">
            <section className="panel"><h2>Test inputs</h2><p>Practice uses the question's configured inputs. Use Compiler to try your own input.</p>
              {question.examples.map((example, index) => <div key={index}><h3>Sample {index + 1}</h3><pre tabIndex={0}>{example.stdin}</pre><p>Expected output</p><pre tabIndex={0}>{example.expected_output}</pre></div>)}
            </section>
            <section aria-label="Evaluation output">
              {!currentResult && !running && !submissionError && <div className="panel"><h2>Evaluation output</h2><p>Run samples or submit your solution to see results.</p></div>}
          {running && (
            <p role="status" className="panel-description">
              Evaluating the requested tests. Compiled languages
              may take longer. Any previous completed result remains below.
            </p>
          )}

          {submissionError && (
            <div role="alert" className="panel" style={{ marginTop: 24, color: 'var(--error)' }}>
              <h2>Evaluation did not complete</h2>
              <p>{submissionError}</p>
              {currentResult && <p>The result below is from an earlier run. Your latest submission has no new result.</p>}
            </div>
          )}

          {currentResult && (
            <section className="panel" style={{ marginTop: 24 }}>
              <h2 style={{ textTransform: 'capitalize' }}>
                {submissionError || running ? 'Previous result: ' : ''}{labelVerdict(currentResult.result.verdict)}
              </h2>

              <p role="status">
                {currentResult.result.passed_tests} of{' '}
                {currentResult.result.total_tests} tests passed (
                {currentResult.result.passed_percentage}%)
              </p>

              <p className="panel-description">
                Stored result ·{' '}
                {currentResult.result.mode === 'samples'
                  ? 'Sample tests only'
                  : 'Complete configured test set'}.
                Tests are not rerun automatically after a refresh.
              </p>

              {currentResult.code !== code && (
                <p style={{ color: 'var(--warning)' }}>
                  Your code has changed. Run again to update the result.
                </p>
              )}

              <ul style={{ lineHeight: 1.9 }}>
                {currentResult.result.tests.map((test) => (
                  <li key={test.number}>
                    Test {test.number} (
                    {test.sample ? 'sample' : 'hidden'}):{' '}
                    {labelVerdict(test.verdict)}
                  </li>
                ))}
              </ul>

              <p style={{ lineHeight: 1.8 }}>
                {currentResult.result.feedback}
              </p>
            </section>
          )}

          </section></div>
          <p className="panel-description">
            Browser storage is not a backup. Saved test results describe
            the previous evaluation; changes to backend tests require
            a new submission.
          </p>
        </>
      )}
      <AttemptHistory />
    </section>
    </Workbench>
  )
}