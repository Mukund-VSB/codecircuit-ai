import { authenticatedFetch } from './authClient'
import { useEffect, useRef, useState } from 'react'

type Props = { model: string; setModel: (model: string) => void; busy: boolean; onReady: (ready: boolean) => void }
export default function ChatModelPicker({ model, setModel, busy, onReady }: Props) {
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshVersion, setRefreshVersion] = useState(0)
  const selected = useRef(model)
  useEffect(() => { selected.current = model }, [model])
  useEffect(() => {
    const controller = new AbortController()
    let mounted = true
    const timeout = window.setTimeout(() => controller.abort(), 10000)
    onReady(false)
    // Sync pending/error state with a new request to the external model service.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true)
    setError('')
    async function load() {
      try {
        const response = await authenticatedFetch('/api/chat/models', { signal: controller.signal, cache: 'no-store' })
        const data: unknown = await response.json()
        if (!response.ok) throw new Error(data && typeof data === 'object' && 'detail' in data && typeof data.detail === 'string' ? data.detail : 'Could not load models.')
        if (!data || typeof data !== 'object' || !('models' in data) || !Array.isArray(data.models) ||
            !data.models.every((name: unknown) => typeof name === 'string' && name.length > 0 && name.length <= 128)) throw new Error('Invalid model list from backend.')
        if (mounted) { setModels(data.models); onReady(data.models.includes(selected.current)) }
      } catch (caught: unknown) {
        if (mounted) { setModels([]); setError(controller.signal.aborted ? 'Model listing timed out. Check the AI provider and refresh.' : caught instanceof Error ? caught.message : 'Could not load models.') }
      } finally {
        window.clearTimeout(timeout)
        if (mounted) setLoading(false)
      }
    }
    void load()
    return () => { mounted = false; controller.abort(); window.clearTimeout(timeout) }
  }, [refreshVersion, onReady])
  return <section className="panel chat-model-picker" aria-label="Personal AI model">
    <label htmlFor="chat-model">Personal AI model</label>
    <select id="chat-model" value={model} disabled={busy || loading || models.length === 0} onChange={(event) => {
      setModel(event.target.value); onReady(models.includes(event.target.value))
    }}>
      {!models.includes(model) && <option value={model}>{model} (unavailable)</option>}
      {models.map((name) => <option key={name} value={name}>{name}</option>)}
    </select>
    <button type="button" className="secondary-button" disabled={busy || loading} onClick={() => setRefreshVersion((value) => value + 1)}>{loading ? 'Checking models...' : 'Refresh models'}</button>
    {error && <p role="alert" className="settings-warning">{error}</p>}
    {!loading && !error && models.length === 0 && <p>No text-generation models are available. Check the server AI configuration and refresh.</p>}
    {!loading && models.length > 0 && !models.includes(model) && <p role="alert">Your saved model is unavailable. Choose an available model to continue; your draft and history are preserved.</p>}
    <p className="panel-description">Models are supplied by the configured server provider. In cloud mode, only the configured Gemini model is offered. Switching affects future replies and retains this conversation's context. AI Writer and Reviewer keep their coding model.</p>
  </section>
}
