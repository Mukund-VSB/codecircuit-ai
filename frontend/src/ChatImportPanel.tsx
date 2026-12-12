import { useRef, useState } from 'react'
import { chatBackupLimit, parseChatBackup } from './chatBackup'
import type { ChatPreview } from './chatBackup'

type Props = { blocked: boolean; full: boolean; onImport: (preview: ChatPreview) => void }
export default function ChatImportPanel({ blocked, full, onImport }: Props) {
  const [preview, setPreview] = useState<ChatPreview | null>(null)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const readVersion = useRef(0)
  const input = useRef<HTMLInputElement | null>(null)
  async function choose(file: File | undefined) {
    const version = ++readVersion.current
    setPreview(null); setError('')
    if (!file) { setReading(false); return }
    setReading(true)
    try {
      if (!file.name.toLowerCase().endsWith('.json')) throw new Error('Choose a .json conversation export.')
      if (file.size > chatBackupLimit) throw new Error('Conversation backup exceeds the 1 MB limit.')
      const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      const result = parseChatBackup(content)
      if (version === readVersion.current) setPreview(result)
    } catch (caught: unknown) {
      if (version === readVersion.current) setError(caught instanceof Error ? caught.message : 'Could not read this backup.')
    } finally {
      if (version === readVersion.current) setReading(false)
    }
  }
  return <section className="panel chat-import-panel" aria-label="Restore conversation backup">
    <h2>Restore a conversation</h2>
    <p className="panel-description">Choose a conversation JSON export, up to 1 MB. Reading and restoring happen in this browser. Nothing is sent to Ollama, spoken, or executed. Existing chats will be preserved.</p>
    <label htmlFor="chat-import">Conversation backup file</label>
    <input ref={input} id="chat-import" type="file" accept=".json,application/json" disabled={blocked}
      onChange={(event) => { void choose(event.target.files?.[0]) }} />
    {reading && <p role="status">Reading conversation backup...</p>}
    {error && <p role="alert" className="settings-warning">{error}</p>}
    {preview && <section aria-label="Conversation import preview">
      <h3>{preview.title}</h3>
      <p>{preview.messages.length / 2} exchanges · {preview.draft.length} draft characters</p>
      <details><summary>Preview messages and draft</summary>
        {preview.messages.map((message, index) => <div key={index}><strong>{message.role === 'user' ? 'You' : 'Personal AI'}{message.model ? ` (${message.model})` : ''}</strong><pre className="attachment-preview">{message.content}</pre></div>)}
        <strong>Unsent draft</strong><pre className="attachment-preview">{preview.draft || '(empty)'}</pre>
      </details>
      <p className="panel-description">Restored messages are reference history. Review imported content before sending a follow-up, which shares recent history with your selected local model.</p>
      <button type="button" className="secondary-button" disabled={blocked || full || reading} onClick={() => {
        onImport(preview)
        setPreview(null); setError('')
        if (input.current) input.current.value = ''
      }}>Import as new conversation</button>
      <button type="button" className="secondary-button" disabled={blocked} onClick={() => {
        readVersion.current += 1; setPreview(null); setError(''); setReading(false)
        if (input.current) input.current.value = ''
      }}>Cancel import</button>
    </section>}
    {full && <p role="alert">The 20-conversation limit is reached. Export and remove an unneeded chat before restoring another.</p>}
    {blocked && <p className="panel-description">Finish the current request or dictation, and remove any unsent attachment before importing.</p>}
  </section>
}
