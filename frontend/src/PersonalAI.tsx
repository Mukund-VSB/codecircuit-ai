import { useRef, useState } from 'react'
import { usePersistentState } from './usePersistentState'

type Message = { role: 'user' | 'assistant'; content: string }
function isMessages(value: unknown): value is Message[] {
  return Array.isArray(value) && value.length <= 100 && value.length % 2 === 0 &&
    value.every((message, index) => message !== null && typeof message === 'object' &&
      message.role === (index % 2 === 0 ? 'user' : 'assistant') &&
      typeof message.content === 'string' && message.content.trim().length > 0 &&
      message.content.length <= 6000)
}
function isDraft(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 3000
}

// Keep complete exchanges, bounded independently of the visible conversation.
function contextFor(messages: Message[], prompt: string): Message[] {
  const context: Message[] = [{ role: 'user', content: prompt }]
  let length = prompt.length
  for (let index = messages.length - 2; index >= 0 && context.length < 21; index -= 2) {
    const pair = messages.slice(index, index + 2)
    const size = pair.reduce((sum, message) => sum + message.content.length, 0)
    if (length + size > 12000) break
    context.unshift(...pair)
    length += size
  }
  return context
}

export default function PersonalAI() {
  const [messages, setMessages, historyError] = usePersistentState<Message[]>(
    'codecircuit.chat.messages.v1', [], isMessages)
  const [draft, setDraft, draftError] = usePersistentState<string>(
    'codecircuit.chat.draft.v1', '', isDraft)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const active = useRef<AbortController | null>(null)

  async function send() {
    const prompt = draft.trim()
    if (!prompt || active.current || messages.length >= 100) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    const timeout = window.setTimeout(() => controller.abort(), 190000)
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: contextFor(messages, prompt) }), signal: controller.signal,
      })
      const result: unknown = await response.json()
      if (!response.ok) {
        const detail = result && typeof result === 'object' && 'detail' in result &&
          typeof result.detail === 'string' ? result.detail : 'Chat request failed. Try again.'
        throw new Error(detail)
      }
      if (!result || typeof result !== 'object' || !('content' in result) ||
          typeof result.content !== 'string' || !result.content.trim() || result.content.length > 6000) {
        throw new Error('The backend returned an invalid reply.')
      }
      setMessages([...messages, { role: 'user', content: prompt }, { role: 'assistant', content: result.content }])
      setDraft('')
      if ('truncated' in result && result.truncated) setNotice('The reply reached its length limit. Ask a follow-up to continue.')
    } catch (caught: unknown) {
      setError(controller.signal.aborted ? 'Stopped waiting for the reply. Your draft is preserved. The local model may still be finishing.' :
        caught instanceof Error ? caught.message : 'Could not reach the backend.')
    } finally {
      window.clearTimeout(timeout)
      active.current = null
      setBusy(false)
    }
  }

  function exportChat() {
    const blob = new Blob([JSON.stringify({ application: 'CodeCircuit.AI', messages }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'codecircuit-conversation.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="personal-ai">
    <span className="eyebrow">YOUR LOCAL ASSISTANT</span>
    <h1>Personal AI</h1>
    <p className="panel-description">Ask about studying, writing, planning, or code. Uses your installed qwen2.5-coder:7b model; general answers may be less capable than a dedicated chat model.</p>
    <p className="panel-description">Messages stay in this browser and are sent to your local backend and Ollama. No web browsing, file access, or voice controls are connected yet.</p>
    {(historyError || draftError) && <p role="alert">{historyError || draftError}</p>}
    <div className="chat-actions">
      <button className="secondary-button" disabled={busy || messages.length === 0} onClick={exportChat}>Export conversation</button>
      <button className="secondary-button" disabled={busy || messages.length === 0} onClick={() => {
        if (window.confirm('Clear this conversation from this browser? Export it first if you need a copy. Your draft will remain.')) {
          setMessages([]); setError(''); setNotice('')
        }
      }}>New conversation</button>
    </div>
    <div className="chat-transcript" aria-label="Conversation">
      {messages.length === 0 && <div className="panel"><h2>What would you like help with?</h2><p>Try: Explain how rain forms, or help me plan a study session.</p></div>}
      {messages.map((message, index) => <article key={index} className={`panel chat-message chat-${message.role}`}>
        <h2>{message.role === 'user' ? 'You' : 'Personal AI'}</h2>
        <div className="chat-text">{message.content}</div>
      </article>)}
    </div>
    <p className="panel-description">Only the most recent complete exchanges that fit the context limit are sent (up to 10 exchanges). Older messages remain visible. AI answers can be incorrect.</p>
    <form className="panel chat-composer" onSubmit={(event) => { event.preventDefault(); void send() }}>
      <label htmlFor="chat-prompt">Message</label>
      <textarea id="chat-prompt" maxLength={3000} value={draft} disabled={busy}
        onChange={(event) => setDraft(event.target.value)} placeholder="Ask Personal AI…" rows={5} />
      <p className="panel-description">{draft.length}/3000 characters · {messages.length / 2}/50 exchanges saved</p>
      <button className="primary-button" type="submit" disabled={busy || !draft.trim() || messages.length >= 100}>{busy ? 'Thinking…' : 'Send message'}</button>
      {busy && <button className="secondary-button" type="button" onClick={() => active.current?.abort()}>Stop waiting</button>}
      {messages.length >= 100 && <p>Conversation full. Export it and start a new conversation.</p>}
      {busy && <p role="status">Waiting for your local model…</p>}
      {error && <p role="alert" className="settings-warning">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
  </section>
}
