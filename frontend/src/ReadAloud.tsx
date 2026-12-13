import { useEffect, useRef, useState } from 'react'

export default function ReadAloud({ reply, busy }: { reply: string; busy: boolean }) {
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState('')
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    'speechSynthesis' in window ? window.speechSynthesis.getVoices().filter((voice) => voice.localService) : [])
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)
  function stop() {
    if (utterance.current) {
      utterance.current.onend = null
      utterance.current.onerror = null
      utterance.current = null
      window.speechSynthesis.cancel()
    }
    setSpeaking(false)
  }
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const update = () => setVoices(window.speechSynthesis.getVoices().filter((voice) => voice.localService))
    window.speechSynthesis.addEventListener('voiceschanged', update)
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', update)
      if (utterance.current) {
        utterance.current.onend = null
        utterance.current.onerror = null
        utterance.current = null
        window.speechSynthesis.cancel()
      }
    }
  }, [])
  function read() {
    if (!reply || !voices.length || busy) return
    stop(); setError('')
    const voice = voices.find((item) => item.lang.startsWith('en')) || voices[0]
    const speech = new SpeechSynthesisUtterance(reply)
    speech.voice = voice; speech.lang = voice.lang
    speech.onend = () => { utterance.current = null; setSpeaking(false) }
    speech.onerror = () => { utterance.current = null; setSpeaking(false); setError('Read-aloud could not finish. Check your device audio settings.') }
    utterance.current = speech; setSpeaking(true)
    window.speechSynthesis.speak(speech)
  }
  return <section className="chat-voice" aria-label="Read replies aloud">
    <h2>Read replies aloud</h2>
    <p className="panel-description">Optional playback uses an installed device voice. Messages are entered as text; no microphone is used.</p>
    <button type="button" className="secondary-button" disabled={!reply || !voices.length || speaking || busy} onClick={read}>Read latest reply</button>
    <button type="button" className="secondary-button" disabled={!speaking} onClick={stop}>Stop reading</button>
    {!voices.length && <p>No installed read-aloud voice is available in this browser.</p>}
    {speaking && <p role="status">Reading the latest reply...</p>}
    {error && <p role="alert" className="settings-warning">{error}</p>}
  </section>
}
