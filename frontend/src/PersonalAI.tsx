import Workbench from './Workbench'
import AIProviderNotice from './AIProviderNotice'
import { authenticatedFetch } from './authClient'
import { useStorageScope } from './accountContext'
import { useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { isChatLibrary, isModel, migrateLegacyChat, newSession, updateChat } from './chatSessions'
import type { ChatLibrary, Message } from './chatSessions'
import ReadAloud from './ReadAloud'
import ChatModelPicker from './ChatModelPicker'
import ChatImportPanel from './ChatImportPanel'
import { usePersistentState } from './usePersistentState'
import { attachmentAccept, attachmentByteLimit, attachmentPrompt, decodeAttachment } from './chatAttachments'
import type { ChatAttachment } from './chatAttachments'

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
  const scope = useStorageScope()
  const [legacy] = useState(() => migrateLegacyChat((key) => window.localStorage.getItem(scope + key), crypto.randomUUID()))
  const [library, setLibrary, historyError] = usePersistentState<ChatLibrary>('codecircuit.chat.sessions.v1', legacy.library, isChatLibrary)
  const session = library.sessions.find((item) => item.id === library.activeId)!
  const messages = session.messages
  const draft = session.draft
  const setDraft: Dispatch<SetStateAction<string>> = (update) => {
    setLibrary((previous) => updateChat(previous, session.id, (current) => ({ ...current,
      draft: typeof update === 'function' ? update(current.draft) : update,
    })))
  }
  const [renameTitle, setRenameTitle] = useState('')
  const [model, setModel, modelStorageError] = usePersistentState<string>('codecircuit.chat.model.v1', 'qwen2.5-coder:7b', isModel)
  const [modelReady, setModelReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const active = useRef<AbortController | null>(null)
  const transcript = useRef<HTMLDivElement | null>(null)
  const composer = useRef<HTMLTextAreaElement | null>(null)
  const wasBusy = useRef(false)
  useEffect(() => {
    if (busy) wasBusy.current = true
    else if (wasBusy.current) { composer.current?.focus(); wasBusy.current = false }
  }, [busy])
  const followLatest = useRef(true)
  useEffect(() => {
    if (followLatest.current && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight
  }, [messages.length, busy, session.id])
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
      const response = await authenticatedFetch('/api/documents/pdf', {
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
    if (!question || !modelReady || active.current || messages.length >= 100 || pendingPdf || readingFile || (attachment && !allowAttachment)) return
    const prompt = attachmentPrompt(question, attachment)
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    const timeout = window.setTimeout(() => controller.abort(), 190000)
    try {
      const response = await authenticatedFetch('/api/chat', {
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
      const reply: Message = { role: 'assistant', content: result.content, model: result.model }
      setLibrary((previous) => updateChat(previous, session.id, (current) => ({ ...current,
        title: current.messages.length === 0 && current.title === 'New conversation' ? question.slice(0, 60) : current.title,
        messages: [...current.messages, { role: 'user', content: prompt }, reply], draft: '',
      })))
      removeAttachment()
      if ('truncated' in result && result.truncated) setNotice('The reply reached its length limit. Ask a follow-up to continue.')
    } catch (caught: unknown) {
      setError(controller.signal.aborted ? 'Stopped waiting for the reply. Your draft is preserved. The AI service may still be finishing.' :
        caught instanceof Error ? caught.message : 'Could not reach the backend.')
    } finally {
      window.clearTimeout(timeout)
      active.current = null
      setBusy(false)
    }
  }

  function exportChat() {
    const blob = new Blob([JSON.stringify({ application: 'CodeCircuit.AI', version: 1, kind: 'conversation', title: session.title, messages, draft }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'codecircuit-conversation.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <Workbench name="Personal AI"><section className="personal-ai">
    <span className="eyebrow">YOUR PERSONAL ASSISTANT</span>
    <h1>Personal AI</h1>
    <AIProviderNotice />
    <ChatModelPicker model={model} setModel={setModel} busy={busy} onReady={setModelReady} />
    <div className="chat-actions">
      <button className="secondary-button" disabled={busy || (messages.length === 0 && !draft.trim())} onClick={exportChat}>Export conversation</button>
      <button className="secondary-button" disabled={busy || readingFile || Boolean(attachment || pendingPdf) || library.sessions.length >= 20} onClick={() => {
        const next = newSession(crypto.randomUUID())
        setLibrary((previous) => ({ ...previous, activeId: next.id, sessions: [...previous.sessions, next] }))
        setError(''); setNotice(''); setRenameTitle('')
      }}>New conversation</button>
    </div>
    <details className="chat-settings"><summary>Model and conversation settings</summary>
    <p className="panel-description">Ask about studying, writing, planning, or code. Choose an available model above.</p>
    <p className="panel-description">Chat history is saved in this browser. Requests are sent through the backend to the AI provider shown above. Only attachment text you preview and approve is included when you send. Messages are entered as text; microphone access is not used. Web browsing is not connected.</p>
    {(historyError || legacy.error || modelStorageError) && <p role="alert">{historyError || legacy.error || modelStorageError}</p>}
    <section className="panel chat-session-picker" aria-label="Saved conversations">
      <label htmlFor="chat-session">Saved conversations ({library.sessions.length}/20)</label>
      <select id="chat-session" value={session.id} disabled={busy || readingFile || Boolean(attachment || pendingPdf)} onChange={(event) => {
        const id = event.target.value
        setLibrary((previous) => ({ ...previous, activeId: id }))
        setError(''); setNotice(''); setRenameTitle('')
      }}>
        {library.sessions.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.title}</option>)}
      </select>
      <p className="panel-description">Each conversation keeps its own messages and draft in this browser. New conversation preserves the current chat. Remove any unsent attachment before switching. Browser storage is limited; export important chats.</p>
      <label htmlFor="chat-title">Rename current conversation</label>
      <input id="chat-title" maxLength={80} value={renameTitle} disabled={busy} placeholder={session.title} onChange={(event) => setRenameTitle(event.target.value)} />
      <button type="button" className="secondary-button" disabled={busy || !renameTitle.trim()} onClick={() => {
        const title = renameTitle.trim()
        setLibrary((previous) => updateChat(previous, session.id, (current) => ({ ...current, title })))
        setRenameTitle(''); setNotice('Conversation renamed.')
      }}>Rename conversation</button>
      <button type="button" className="secondary-button" disabled={busy || readingFile || Boolean(attachment || pendingPdf)} onClick={() => {
        if (!window.confirm('Delete this conversation and its draft from this browser? Export it first if you need a copy.')) return
        setLibrary((previous) => {
          const remaining = previous.sessions.filter((item) => item.id !== session.id)
          const sessions = remaining.length ? remaining : [newSession(crypto.randomUUID())]
          return { ...previous, sessions, activeId: sessions[0].id }
        })
        setError(''); setNotice('Conversation deleted.'); setRenameTitle('')
      }}>Delete current conversation</button>
    </section>
    <ChatImportPanel blocked={busy || readingFile || Boolean(attachment || pendingPdf)} full={library.sessions.length >= 20} onImport={(preview) => {
      const restored = { ...preview, id: crypto.randomUUID(), title: `${preview.title.slice(0, 65)} (imported)` }
      setLibrary((previous) => previous.sessions.length >= 20 ? previous : ({ ...previous, activeId: restored.id, sessions: [...previous.sessions, restored] }))
      setError(''); setRenameTitle(''); setNotice('Conversation restored as a new chat. No message was sent.')
    }} />
    </details>
    <div ref={transcript} className="chat-transcript" role="log" aria-label="Conversation" aria-live="polite" onScroll={() => { const element = transcript.current; if (element) followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100 }}>
      {messages.length === 0 && <div className="panel"><h2>What would you like help with?</h2><p>Try: Explain how rain forms, or help me plan a study session.</p></div>}
      {messages.map((message, index) => <article key={index} className={`panel chat-message chat-${message.role}`}>
        <h2>{message.role === 'user' ? 'You' : 'Personal AI'}</h2>
        {message.model && <p className="panel-description">Model: {message.model}</p>}
        <div className="chat-text">{message.content}</div>
      </article>)}
      {busy && <><article className="panel chat-message chat-user"><h2>You</h2><div className="chat-text">{draft}</div></article><article className="panel chat-message chat-assistant"><h2>Personal AI</h2><p role="status">Thinking…</p></article></>}
    </div>
    <details className="chat-context"><summary>About conversation context</summary><p className="panel-description">Only the most recent complete exchanges that fit the context limit are sent (up to 10 exchanges). Older messages remain visible. AI answers can be incorrect.</p></details>
    <form className="panel chat-composer" onSubmit={(event) => { event.preventDefault(); followLatest.current = true; void send() }}>
      <details className="chat-reading"><summary>Read replies aloud</summary>
      {visible && <ReadAloud key={session.id} busy={busy}
        reply={messages.at(-1)?.role === 'assistant' ? messages.at(-1)!.content : ''} />}
      </details>
      <label htmlFor="chat-prompt">Message</label>
      <textarea ref={composer} id="chat-prompt" maxLength={3000} value={draft} disabled={busy}
        onChange={(event) => setDraft(event.target.value)} placeholder="Message Personal AI…" rows={3} onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); followLatest.current = true; void send() }
        }} />
      <details className="chat-attachment"><summary>Attach a file</summary>
        <label htmlFor="chat-file">Attach a text file or PDF (optional)</label>
        <input ref={fileInput} id="chat-file" type="file" accept={`${attachmentAccept},.pdf`} disabled={busy}
          onChange={(event) => { void selectFile(event.target.files?.[0]) }} />
        <p className="panel-description">One text/source file up to 16 KB, or a PDF up to 1 MB and 20 pages. Extracted text must fit 2,500 characters. Text files are read in your browser. PDFs are sent to the backend only when you click Extract PDF text. Neither is sent to the AI provider until you approve and send your message. Office documents and OCR are not supported.</p>
        {pendingPdf && <section aria-label="PDF extraction permission">
          <h3>{pendingPdf.name}</h3>
          <p>The next action sends this PDF to the application server to extract text. The application does not save the original PDF. Review the extracted text before approving it for chat.</p>
          <button type="button" className="secondary-button" disabled={busy || readingFile} onClick={() => { void extractSelectedPdf() }}>Extract PDF text</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={removeAttachment}>Cancel PDF</button>
        </section>}
        {readingFile && <p role="status">Reading selected file...</p>}
        {pdfNotice && <p role="status">{pdfNotice}</p>}
        {fileError && <p role="alert" className="settings-warning">{fileError}</p>}
        {attachment && <section aria-label="Attachment preview">
          <h3>{attachment.name} ({attachment.text.length} characters)</h3>
          <pre className="attachment-preview">{attachment.text}</pre>
          <label className="attachment-consent"><input type="checkbox" checked={allowAttachment} disabled={busy}
            onChange={(event) => setAllowAttachment(event.target.checked)} /> Include this file text in my next message to the AI provider shown above. It will also be saved in this browser's chat history and included in conversation exports.</label>
          <button type="button" className="secondary-button" disabled={busy} onClick={removeAttachment}>Remove attachment</button>
        </section>}
      </details>
      <p className="panel-description">Enter to send · Shift+Enter for a new line · {draft.length}/3000 characters · {messages.length / 2}/50 exchanges saved</p>
      <button className="primary-button" type="submit" disabled={busy || !modelReady || Boolean(pendingPdf) || readingFile || !draft.trim() || messages.length >= 100 || Boolean(attachment && !allowAttachment)}>{busy ? 'Thinking…' : 'Send message'}</button>
      {busy && <button className="secondary-button" type="button" onClick={() => active.current?.abort()}>Stop waiting</button>}
      {messages.length >= 100 && <p>Conversation full. Export it and start a new conversation.</p>}
      {busy && <p role="status">Waiting for your AI model…</p>}
      {error && <p role="alert" className="settings-warning">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
  </section></Workbench>
}
