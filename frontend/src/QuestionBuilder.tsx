import { authHeaders, authenticatedFetch } from './authClient'
import { useState } from 'react'
import { usePersistentState } from './usePersistentState'
import type { Language } from './workspaceTypes'

type TestInput = { stdin: string; expected_output: string; explanation: string }
type Draft = { request_id: string; title: string; topic: string; difficulty: 'easy' | 'medium' | 'hard'; statement: string; input_format: string; output_format: string; constraints: string; supported_languages: Language[]; samples: TestInput[]; hidden_tests: TestInput[] }
const languages: Language[] = ['python', 'c', 'cpp', 'java']
const blankTest = (): TestInput => ({ stdin: '', expected_output: '', explanation: '' })
function blankDraft(): Draft { return { request_id: crypto.randomUUID(), title: '', topic: '', difficulty: 'easy', statement: '', input_format: '', output_format: '', constraints: '', supported_languages: [...languages], samples: [blankTest()], hidden_tests: [blankTest()] } }
function isDraft(value: unknown): value is Draft {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.request_id === 'string' && /^[a-f0-9-]{36}$/i.test(item.request_id) &&
    ['title', 'topic', 'statement', 'input_format', 'output_format', 'constraints'].every((key) => typeof item[key] === 'string' && (item[key] as string).length <= 6000) &&
    ['easy', 'medium', 'hard'].includes(String(item.difficulty)) && Array.isArray(item.supported_languages) && item.supported_languages.length > 0 && item.supported_languages.every((language) => languages.includes(language)) &&
    ['samples', 'hidden_tests'].every((key) => Array.isArray(item[key]) && item[key].length > 0 && item[key].length <= (key === 'samples' ? 3 : 7) && item[key].every((test: unknown) => {
      if (!test || typeof test !== 'object') return false
      const row = test as Record<string, unknown>
      return ['stdin', 'expected_output', 'explanation'].every((field) => typeof row[field] === 'string' && (row[field] as string).length <= (field === 'explanation' ? 500 : 10000))
    }))
}

export default function QuestionBuilder({ onPublished }: { onPublished: () => void }) {
  const [initial] = useState(blankDraft)
  const [draft, setDraft, storageError] = usePersistentState<Draft>('codecircuit.question-builder.v1', initial, isDraft)
  const [preview, setPreview] = useState<Draft | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [publishedId, setPublishedId] = useState('')
  function update(change: Partial<Draft>) {
    setDraft((previous) => ({ ...previous, ...change, request_id: crypto.randomUUID() }))
    setPreview(null); setPublishedId(''); setNotice(''); setError('')
  }
  function showPreview() {
    if ([draft.title, draft.topic, draft.statement, draft.input_format, draft.output_format, draft.constraints].some((value) => !value.trim())) {
      setError('Fill in the title, topic, statement, input/output format, and at least one constraint.'); return
    }
    const constraints = draft.constraints.split('\n').filter((line) => line.trim())
    if (constraints.length > 20 || constraints.some((line) => line.length > 300)) { setError('Use up to 20 constraint lines, each no longer than 300 characters.'); return }
    if (draft.supported_languages.length === 0) { setError('Choose at least one language.'); return }
    setPreview(structuredClone(draft)); setError(''); setNotice('')
  }
  async function publish() {
    if (!preview || publishing || publishedId) return
    setPublishing(true); setError(''); setNotice('')
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    try {
      const response = await authenticatedFetch('/api/practice/questions', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ ...preview, constraints: preview.constraints.split('\n').map((line) => line.trim()).filter(Boolean) }) })
      const result: unknown = await response.json()
      if (!response.ok) {
        const detail = result && typeof result === 'object' && 'detail' in result ? result.detail : null
        throw new Error(typeof detail === 'string' ? detail : 'The question could not be saved. Check field lengths and test limits, then retry.')
      }
      if (!result || typeof result !== 'object' || !('id' in result) || typeof result.id !== 'string') throw new Error('The backend returned an invalid save response.')
      setPublishedId(result.id); setNotice('Question saved to the local practice library. Open Practice to attempt it. Publishing did not run code or verify expected answers.')
      onPublished()
    } catch (caught: unknown) {
      setError(controller.signal.aborted ? 'Saving timed out. Retry this same preview to safely check the publish result without creating a duplicate.' : caught instanceof Error ? caught.message : 'Could not save the question.')
    } finally { window.clearTimeout(timeout); setPublishing(false) }
  }
  function testFields(key: 'samples' | 'hidden_tests', max: number) {
    return <section className="panel"><h2>{key === 'samples' ? 'Sample tests (visible to solvers)' : 'Hidden tests (kept out of solver responses)'}</h2>
      {draft[key].map((test, index) => <fieldset key={index} className="builder-test">
        <legend>Test {index + 1}</legend>
        {(['stdin', 'expected_output', ...(key === 'samples' ? ['explanation'] : [])] as (keyof TestInput)[]).map((field) => <label key={field}>
          {field === 'stdin' ? 'Input' : field === 'expected_output' ? 'Expected output' : 'Explanation'}
          <textarea value={test[field]} maxLength={field === 'explanation' ? 500 : 10000} rows={3} onChange={(event) => update({ [key]: draft[key].map((row, item) => item === index ? { ...row, [field]: event.target.value } : row) })} />
        </label>)}
        <button type="button" className="secondary-button" disabled={draft[key].length <= 1} onClick={() => update({ [key]: draft[key].filter((_, item) => item !== index) })}>Remove {key === 'samples' ? 'sample' : 'hidden'} test {index + 1}</button>
      </fieldset>)}
      <button type="button" className="secondary-button" disabled={draft[key].length >= max} onClick={() => update({ [key]: [...draft[key], blankTest()] })}>Add {key === 'samples' ? 'sample' : 'hidden'} test</button>
    </section>
  }
  return <section className="question-builder"><span className="eyebrow">CREATE A CODING EXERCISE</span><h1>Question Builder</h1>
    <p className="panel-description">Local authoring only. This is not an admin-protected page yet: anyone with access to this local backend can publish. User roles and public hosting are not connected.</p>
    <p className="panel-description">Author drafts, including hidden tests, are saved in this browser. Published questions are stored in the local practice database. Expected answers are supplied by the author and are not independently verified.</p>
    {storageError && <p role="alert">{storageError}</p>}
    <fieldset disabled={publishing} className="builder-fields">
      <section className="panel">
        <label>Title<input value={draft.title} maxLength={120} onChange={(event) => update({ title: event.target.value })} /></label>
        <label>Topic<input value={draft.topic} maxLength={80} onChange={(event) => update({ topic: event.target.value })} /></label>
        <label>Difficulty<select value={draft.difficulty} onChange={(event) => update({ difficulty: event.target.value as Draft['difficulty'] })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
        {(['statement', 'input_format', 'output_format', 'constraints'] as const).map((field) => <label key={field}>{field === 'statement' ? 'Problem statement' : field === 'input_format' ? 'Input format' : field === 'output_format' ? 'Output format' : 'Constraints (one per line)'}
          <textarea value={draft[field]} rows={4} maxLength={field === 'statement' || field === 'constraints' ? 6000 : 2000} onChange={(event) => update({ [field]: event.target.value })} /></label>)}
        <p>Supported languages</p>{languages.map((language) => <label className="builder-language" key={language}><input type="checkbox" checked={draft.supported_languages.includes(language)} onChange={(event) => update({ supported_languages: event.target.checked ? [...draft.supported_languages, language] : draft.supported_languages.filter((item) => item !== language) })} />{language}</label>)}
      </section>
      {testFields('samples', 3)}{testFields('hidden_tests', 7)}
      <button type="button" className="secondary-button" onClick={showPreview}>Preview question</button>
    </fieldset>
    {preview && <section className="panel builder-preview" aria-label="Question publish preview"><h2>{preview.title}</h2><p>{preview.statement}</p><p>{preview.samples.length} sample test(s), {preview.hidden_tests.length} hidden test(s).</p>
      <p className="panel-description">Review the author fields and expected outputs above. Hidden tests will be stored on this machine; they are not a security boundary against someone with local file access.</p>
      <button type="button" className="primary-button" disabled={publishing || Boolean(publishedId)} onClick={() => { void publish() }}>{publishing ? 'Saving...' : publishedId ? 'Published locally' : 'Publish to local Practice'}</button>
    </section>}
    {error && <p role="alert" className="settings-warning">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>
}
