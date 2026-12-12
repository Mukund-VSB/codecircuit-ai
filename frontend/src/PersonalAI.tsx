import { useEffect, useRef, useState } from 'react'
import VoiceControls from './VoiceControls'
import ChatModelPicker from './ChatModelPicker'
import { usePersistentState } from './usePersistentState'
import { attachmentAccept, attachmentByteLimit, attachmentPrompt, decodeAttachment } from './chatAttachments'
import type { ChatAttachment } from './chatAttachments'

type Message = { role: 'user' | 'assistant'; content: string; model?: string }
function isModel(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0 && value.length <= 128 }
function isMessages(value: unknown): value is Message[] {
  return Array.isArray(value) && value.length <= 100 && value.length % 2 === 0 &&
    value.every((message, index) => message !== null && typeof message === 'object' &&
      message.role === (index % 2 === 0 ? 'user' : 'assistant') &&
      typeof message.content === 'string' && message.content.trim().length > 0 &&
      message.content.length <= 6000 && (message.model === undefined || isModel(message.model)))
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

export default function PersonalAI({ active: visible = true }: { active?: boolean }) {
  const [listening, setListening] = useState(false)
  useEffect(() => {
    // Navigation ends microphone use; clear the corresponding send guard.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!visible) setListening(false)
  }, [visible])
  const [messages, setMessages, historyError] = usePersistentState<Message[]>(
    'codecircuit.chat.messages.v1', [], isMessages)
  const [draft, setDraft, draftError] = usePersistentState<string>(
    'codecircuit.chat.draft.v1', '', isDraft)
  const [model, setModel, modelStorageError] = usePersistentState<string>('codecircuit.chat.model.v1', 'qwen2.5-coder:7b', isModel)
  const [modelReady, setModelReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const active = useRef<AbortController | null>(null)
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null)
  const [fileError, setFileError] = useState('')
  const [readingFile, setReadingFile] = useState(false)
  const [allowAttachment, setAllowAttachment] = useState(false)
  const fileReadVersion = useRef(0)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [pendingPdf, setPendingPdf] = useState<File | null>(null)
  const [pdfNotice, setPdfNotice] = useState('')
  const extractionRequest = useRef<AbortController | null>(null)

  function removeAttachment() {
    extractionRequest.current?.abort()
    extractionRequest.current = null
    fileReadVersion.current += 1
    setPendingPdf(null)
    setPdfNotice('')
    setAttachment(null)
    setAllowAttachment(false)
    setReadingFile(false)
    setFileError('')
    if (fileInput.current) fileInput.current.value = ''
  }

  async function selectFile(file: File | undefined) {
    removeAttachment()
    if (!file) return
    if (file.name.toLowerCase().endsWith('.pdf')) {
      if (file.size > 1024 * 1024) { setFileError('PDF exceeds the 1 MB limit.'); return }
      setPendingPdf(file)
      return
    }
    const version = fileReadVersion.current
    setReadingFile(true)
    try {
      if (file.size > attachmentByteLimit) throw new Error('File exceeds the 16 KB limit.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const result = decodeAttachment(file.name, bytes)
      if (version === fileReadVersion.current) setAttachment(result)
    } catch (caught: unknown) {
      if (version === fileReadVersion.current) setFileError(caught instanceof Error ? caught.message : 'Could not read the file.')
    } finally {
      if (version === fileReadVersion.current) setReadingFile(false)
    }
  }

  async function extractSelectedPdf() {
    if (!pendingPdf || extractionRequest.current) return
    const file = pendingPdf
    const version = fileReadVersion.current
    const controller = new AbortController()
    extractionRequest.current = controller
    setReadingFile(true)
    setFileError('')
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch('/api/documents/pdf', {
        method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file, signal: controller.signal,
      })
      const result: unknown = await response.json()
      if (!response.ok) {
        throw new Error(result && typeof result === 'object' && 'detail' in result && typeof result.detail === 'string' ? result.detail : 'PDF extraction failed.')
      }
      if (!result || typeof result !== 'object' || !('text' in result) || typeof result.text !== 'string' ||
          !('pages' in result) || typeof result.pages !== 'number' || !('pages_without_text' in result) || typeof result.pages_without_text !== 'number') {
        throw new Error('The backend returned an invalid PDF preview.')
      }
      const preview = decodeAttachment('extracted.txt', new TextEncoder().encode(result.text))
      if (version !== fileReadVersion.current) return
      setAttachment({ name: file.name.replace(/[<>]/g, '_').slice(0, 128), text: preview.text })
      setAllowAttachment(false)
      setPendingPdf(null)
      setPdfNotice(`Extracted ${result.pages} page(s). ${result.pages_without_text} page(s) had no readable text. Images, diagrams, and formatting are not analyzed; verify the preview.`)
    } catch (caught: unknown) {
      if (version === fileReadVersion.current) setFileError(controller.signal.aborted ? 'PDF extraction stopped or timed out. You can retry.' : caught instanceof Error ? caught.message : 'Could not extract the PDF.')
    } finally {
      window.clearTimeout(timeout)
      if (version === fileReadVersion.current) { setReadingFile(false); extractionRequest.current = null }
    }
  }

  async function send() {
    const question = draft.trim()
    if (!question || !modelReady || active.current || messages.length >= 100 || listening || pendingPdf || readingFile || (attachment && !allowAttachment)) return
    const prompt = attachmentPrompt(question, attachment)
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    const timeout = window.setTimeout(() => controller.abort(), 190000)
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: contextFor(messages, prompt).map(({ role, content }) => ({ role, content })) }), signal: controller.signal,
      })
      const result: unknown = await response.json()
      if (!response.ok) {
        const detail = result && typeof result === 'object' && 'detail' in result &&
          typeof result.detail === 'string' ? result.detail : 'Chat request failed. Try again.'
        throw new Error(detail)
      }
      if (!result || typeof result !== 'object' || !('content' in result) ||
          typeof result.content !== 'string' || !result.content.trim() || result.content.length > 6000 || !('model' in result) || !isModel(result.model)) {
        throw new Error('The backend returned an invalid reply.')
      }
      setMessages([...messages, { role: 'user', content: prompt }, { role: 'assistant', content: result.content, model: result.model }])
      setDraft('')
      removeAttachment()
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
    <p className="panel-description">Ask about studying, writing, planning, or code. Choose an installed local model below. A general-purpose model may give better everyday answers than a coding model.</p>
    <p className="panel-description">Messages stay in this browser and are sent to your local backend and Ollama. Only attachment text you preview and approve is included when you send. Voice dictation requires separate permission below. Web browsing is not connected.</p>
    {(historyError || draftError || modelStorageError) && <p role="alert">{historyError || draftError || modelStorageError}</p>}
    <ChatModelPicker model={model} setModel={setModel} busy={busy} onReady={setModelReady} />
    <div className="chat-actions">
      <button className="secondary-button" disabled={busy || messages.length === 0} onClick={exportChat}>Export conversation</button>
      <button className="secondary-button" disabled={busy || messages.length === 0} onClick={() => {
        if (window.confirm('Clear this conversation from this browser? Export it first if you need a copy. Your draft and any unsent attachment will remain.')) {
          setMessages([]); setError(''); setNotice('')
        }
      }}>New conversation</button>
    </div>
    <div className="chat-transcript" aria-label="Conversation">
      {messages.length === 0 && <div className="panel"><h2>What would you like help with?</h2><p>Try: Explain how rain forms, or help me plan a study session.</p></div>}
      {messages.map((message, index) => <article key={index} className={`panel chat-message chat-${message.role}`}>
        <h2>{message.role === 'user' ? 'You' : 'Personal AI'}</h2>
        {message.model && <p className="panel-description">Model: {message.model}</p>}
        <div className="chat-text">{message.content}</div>
      </article>)}
    </div>
    <p className="panel-description">Only the most recent complete exchanges that fit the context limit are sent (up to 10 exchanges). Older messages remain visible. AI answers can be incorrect.</p>
    <form className="panel chat-composer" onSubmit={(event) => { event.preventDefault(); void send() }}>
      {visible && <VoiceControls active={visible} busy={busy} draft={draft} setDraft={setDraft}
        reply={messages.at(-1)?.role === 'assistant' ? messages.at(-1)!.content : ''} onListening={setListening} />}
      <label htmlFor="chat-prompt">Message</label>
      <textarea id="chat-prompt" maxLength={3000} value={draft} disabled={busy}
        onChange={(event) => setDraft(event.target.value)} placeholder="Ask Personal AI…" rows={5} />
      <div className="chat-attachment">
        <label htmlFor="chat-file">Attach a text file or PDF (optional)</label>
        <input ref={fileInput} id="chat-file" type="file" accept={`${attachmentAccept},.pdf`} disabled={busy}
          onChange={(event) => { void selectFile(event.target.files?.[0]) }} />
        <p className="panel-description">One text/source file up to 16 KB, or a PDF up to 1 MB and 20 pages. Extracted text must fit 2,500 characters. Text files are read in your browser. PDFs are sent to the local backend only when you click Extract PDF text. Neither is sent to Ollama until you approve and send your message. Office documents and OCR are not supported.</p>
        {pendingPdf && <section aria-label="PDF extraction permission">
          <h3>{pendingPdf.name}</h3>
          <p>The next action sends this PDF to your local backend to extract text. The application does not save the original PDF. Review the extracted text before approving it for chat.</p>
          <button type="button" className="secondary-button" disabled={busy || readingFile} onClick={() => { void extractSelectedPdf() }}>Extract PDF text locally</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={removeAttachment}>Cancel PDF</button>
        </section>}
        {readingFile && <p role="status">Reading selected file...</p>}
        {pdfNotice && <p role="status">{pdfNotice}</p>}
        {fileError && <p role="alert" className="settings-warning">{fileError}</p>}
        {attachment && <section aria-label="Attachment preview">
          <h3>{attachment.name} ({attachment.text.length} characters)</h3>
          <pre className="attachment-preview">{attachment.text}</pre>
          <label className="attachment-consent"><input type="checkbox" checked={allowAttachment} disabled={busy}
            onChange={(event) => setAllowAttachment(event.target.checked)} /> Include this file text in my next message to local Ollama. It will also be saved in this browser's chat history and included in conversation exports.</label>
          <button type="button" className="secondary-button" disabled={busy} onClick={removeAttachment}>Remove attachment</button>
        </section>}
      </div>
      <p className="panel-description">{draft.length}/3000 characters · {messages.length / 2}/50 exchanges saved</p>
      <button className="primary-button" type="submit" disabled={busy || !modelReady || listening || Boolean(pendingPdf) || readingFile || !draft.trim() || messages.length >= 100 || Boolean(attachment && !allowAttachment)}>{busy ? 'Thinking…' : 'Send message'}</button>
      {busy && <button className="secondary-button" type="button" onClick={() => active.current?.abort()}>Stop waiting</button>}
      {messages.length >= 100 && <p>Conversation full. Export it and start a new conversation.</p>}
      {busy && <p role="status">Waiting for your local model…</p>}
      {error && <p role="alert" className="settings-warning">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
  </section>
}
