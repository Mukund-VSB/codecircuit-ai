import { useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { appendDictation, DictationSession } from './voiceSession'
import type { RecognitionFactory } from './voiceSession'

type SpeechWindow = Window & { SpeechRecognition?: RecognitionFactory; webkitSpeechRecognition?: RecognitionFactory }
type Props = { active: boolean; busy: boolean; draft: string; setDraft: Dispatch<SetStateAction<string>>; reply: string; onListening: (listening: boolean) => void }

export default function VoiceControls({ active, busy, draft, setDraft, reply, onListening }: Props) {
  const [factory] = useState(() => {
    const speechWindow = window as SpeechWindow
    return { value: speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition }
  })
  const [allowMicrophone, setAllowMicrophone] = useState(false)
  const [allowBrowserService, setAllowBrowserService] = useState(false)
  const [language, setLanguage] = useState('en-US')
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState('')
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    'speechSynthesis' in window ? window.speechSynthesis.getVoices().filter((voice) => voice.localService) : [])
  const session = useRef(new DictationSession())
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)

  function stopSpeaking() {
    if (utterance.current) {
      utterance.current.onend = null
      utterance.current.onerror = null
      utterance.current = null
      window.speechSynthesis.cancel()
    }
    setSpeaking(false)
  }
  function stopListening() {
    session.current.stop()
    setListening(false)
    onListening(false)
  }
  useEffect(() => {
    const current = session.current
    if (!active) return
    return () => {
      current.stop()
      if (utterance.current) {
        utterance.current.onend = null
        utterance.current.onerror = null
        utterance.current = null
        window.speechSynthesis.cancel()
      }
    }
  }, [active])
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const update = () => setVoices(window.speechSynthesis.getVoices().filter((voice) => voice.localService))
    window.speechSynthesis.addEventListener('voiceschanged', update)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update)
  }, [])

  function startListening() {
    if (!factory.value || busy || !allowMicrophone || !active || draft.length >= 3000) return
    stopSpeaking()
    setError('')
    try {
      session.current.start(factory.value, !allowBrowserService, language,
        (text) => setDraft((previous) => appendDictation(previous, text)),
        (message) => { setListening(false); onListening(false); setError(message) })
      setListening(true)
      onListening(true)
    } catch (caught: unknown) {
      setListening(false)
      onListening(false)
      setError(caught instanceof Error ? caught.message : 'Could not start dictation.')
    }
  }
  function readReply() {
    if (!reply || !active || voices.length === 0) return
    stopListening()
    stopSpeaking()
    setError('')
    const voice = voices.find((item) => item.lang === language) || voices.find((item) => item.lang.startsWith(language.slice(0, 2))) || voices[0]
    const speech = new SpeechSynthesisUtterance(reply)
    speech.voice = voice
    speech.lang = voice.lang
    speech.onend = () => { utterance.current = null; setSpeaking(false) }
    speech.onerror = () => { utterance.current = null; setSpeaking(false); setError('Read-aloud could not finish. Check your device audio settings.') }
    utterance.current = speech
    setSpeaking(true)
    window.speechSynthesis.speak(speech)
  }

  return <section className="chat-voice" aria-label="Voice controls">
    <h2>Voice controls</h2>
    <p className="panel-description">Dictation fills your message; it never sends messages or executes commands. Review the text before sending. Recording ends after one utterance or 30 seconds. Dictated text is capped at the 3,000-character message limit.</p>
    <label htmlFor="voice-language">Speech language</label>
    <select id="voice-language" value={language} disabled={listening} onChange={(event) => setLanguage(event.target.value)}>
      <option value="en-US">English (US)</option><option value="en-IN">English (India)</option>
      <option value="hi-IN">Hindi</option><option value="ta-IN">Tamil</option>
    </select>
    {!factory.value && <p role="status">Dictation is unavailable in this browser. You can still type or use a compatible browser.</p>}
    <label className="attachment-consent"><input type="checkbox" checked={allowMicrophone} disabled={listening || busy}
      onChange={(event) => setAllowMicrophone(event.target.checked)} />Allow microphone use when I click Start dictation. The browser will also request permission.</label>
    <label className="attachment-consent"><input type="checkbox" checked={allowBrowserService} disabled={listening || busy}
      onChange={(event) => setAllowBrowserService(event.target.checked)} />Allow browser-service dictation, which may send audio to my browser provider. Without this, on-device recognition is required and may be unavailable.</label>
    <button type="button" className="secondary-button" disabled={!factory.value || !allowMicrophone || listening || busy || draft.length >= 3000} onClick={startListening}>Start dictation</button>
    <button type="button" className="secondary-button" disabled={!listening} onClick={stopListening}>Stop dictation</button>
    {listening && <p role="status">Listening... speak now. Your message will not be sent automatically.</p>}
    <p className="panel-description">Read-aloud uses only voices reported as installed on this device. Language support depends on your browser and installed voices.</p>
    <button type="button" className="secondary-button" disabled={!reply || voices.length === 0 || speaking || busy} onClick={readReply}>Read latest reply</button>
    <button type="button" className="secondary-button" disabled={!speaking} onClick={stopSpeaking}>Stop reading</button>
    {voices.length === 0 && <p>No installed read-aloud voice is available in this browser.</p>}
    {speaking && <p role="status">Reading the latest reply...</p>}
    {error && <p role="alert" className="settings-warning">{error}</p>}
  </section>
}
