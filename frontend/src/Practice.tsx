import { useEffect, useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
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
    item.supported_languages.every((entry) =>
      languages.some((language) => language.value === entry),
    )
  )
}

function isVerdict(value: unknown): value is Verdict {
  return verdicts.some((verdict) => verdict === value)
}

function isResult(value: unknown): value is PracticeResult {
  return (
    isObject(value) &&
    typeof value.question_id === 'string' &&
    languages.some((item) => item.value === value.language) &&
    (value.mode === 'samples' || value.mode === 'submit') &&
    isVerdict(value.verdict) &&
    typeof value.passed_tests === 'number' &&
    typeof value.total_tests === 'number' &&
    typeof value.passed_percentage === 'number' &&
    typeof value.feedback === 'string' &&
    Array.isArray(value.tests) &&
    value.tests.every(
      (test) =>
        isObject(test) &&
        typeof test.number === 'number' &&
        isVerdict(test.verdict) &&
        typeof test.sample === 'boolean',
    )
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
  border: '1px solid #40506b',
  background: '#172135',
  color: '#eef2fc',
}

export default function Practice() {
  const [questions, setQuestions] = useState<QuestionSummary[]>([])
  const [questionId, setQuestionId] = useState('')
  const [question, setQuestion] = useState<Question | null>(null)
  const [language, setLanguage] = useState<Language>('python')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [savedResult, setSavedResult] = useState<SavedResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const requestInProgress = useRef(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadQuestions() {
      setLoading(true)
      setError('')

      try {
        const response = await fetch('/api/practice/questions', {
          signal: controller.signal,
        })
        const data = await readResponse(response)

        if (!Array.isArray(data) || !data.every(isSummary)) {
          throw new Error('The backend returned an invalid question list.')
        }

        if (!controller.signal.aborted) {
          setQuestions(data)
          setQuestionId(data[0]?.id ?? '')

          if (data.length === 0) {
            setError('No practice questions are available.')
          }
        }
      } catch (caught: unknown) {
        if (!controller.signal.aborted) {
          setError(
            caught instanceof Error
              ? caught.message
              : 'Could not load questions.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadQuestions()
    return () => controller.abort()
  }, [reload])

  useEffect(() => {
    if (!questionId) {
      return
    }

    const controller = new AbortController()

    async function loadQuestion() {
      setLoading(true)
      setQuestion(null)
      setError('')

      try {
        const response = await fetch(
          `/api/practice/questions/${encodeURIComponent(questionId)}`,
          { signal: controller.signal },
        )
        const data = await readResponse(response)

        if (!isQuestion(data) || data.id !== questionId) {
          throw new Error('The backend returned an invalid question.')
        }

        if (!controller.signal.aborted) {
          setQuestion(data)
          setLanguage((current) =>
            data.supported_languages.includes(current)
              ? current
              : data.supported_languages[0],
          )
        }
      } catch (caught: unknown) {
        if (!controller.signal.aborted) {
          setError(
            caught instanceof Error
              ? caught.message
              : 'Could not load the question.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadQuestion()
    return () => controller.abort()
  }, [questionId, reload])

  const draftKey = `${questionId}:${language}`
  const code = drafts[draftKey] ?? starters[language]

  const currentResult =
    savedResult?.result.question_id === questionId &&
    savedResult.result.language === language
      ? savedResult
      : null

  async function submit(mode: Mode) {
    if (!question || loading || requestInProgress.current) {
      return
    }

    if (!code.trim() || code.length > 20000) {
      setError('Enter a solution of up to 20,000 characters.')
      return
    }

    const submittedCode = code
    const submittedLanguage = language
    const submittedQuestion = question.id

    requestInProgress.current = true
    setRunning(true)
    setError('')
    setSavedResult(null)

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 300000)

    try {
      const response = await fetch('/api/practice/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
    } catch (caught: unknown) {
      setError(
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
    <section style={{ padding: '32px 0' }}>
      <span className="eyebrow">LEARN THROUGH PRACTICE</span>
      <h1>Coding Practice</h1>
      <p className="panel-description">
        Solve a question, run samples, then submit against the complete
        test set. Scores come from execution, not AI estimates.
      </p>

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

      {error && (
        <p role="alert" style={{ color: '#ffb4b4', lineHeight: 1.8 }}>
          {error}
        </p>
      )}

      {question && !loading && (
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
                <pre style={{ whiteSpace: 'pre-wrap' }}>{example.stdin}</pre>
                <p>Expected output</p>
                <pre style={{ whiteSpace: 'pre-wrap' }}>
                  {example.expected_output}
                </pre>
                <p className="panel-description">{example.explanation}</p>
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
                setError('')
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
              Submit solution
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
              border: '1px solid #344362',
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

          {running && (
            <p role="status" className="panel-description">
              Evaluating tests in separate containers. Compiled languages
              may take longer. Keep this page open.
            </p>
          )}

          {currentResult && (
            <section className="panel" style={{ marginTop: 24 }}>
              <h2 style={{ textTransform: 'capitalize' }}>
                {labelVerdict(currentResult.result.verdict)}
              </h2>

              <p role="status">
                {currentResult.result.passed_tests} of{' '}
                {currentResult.result.total_tests} tests passed (
                {currentResult.result.passed_percentage}%)
              </p>

              <p className="panel-description">
                {currentResult.result.mode === 'samples'
                  ? 'Sample tests only'
                  : 'Complete configured test set'}
              </p>

              {currentResult.code !== code && (
                <p style={{ color: '#f2cc8f' }}>
                  Your code has changed. Run again to update the result.
                </p>
              )}

              <ul style={{ lineHeight: 1.9 }}>
                {currentResult.result.tests.map((test) => (
                  <li key={test.number}>
                    Test {test.number} ({test.sample ? 'sample' : 'hidden'}):
                    {' '}{labelVerdict(test.verdict)}
                  </li>
                ))}
              </ul>

              <p style={{ lineHeight: 1.8 }}>
                {currentResult.result.feedback}
              </p>
            </section>
          )}

          <p className="panel-description">
            Drafts remain during navigation but are not saved across page reloads.
          </p>
        </>
      )}
    </section>
  )
}