export type RecognitionResult = { isFinal: boolean; [index: number]: { transcript: string } }
export type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> }
export interface RecognitionEngine {
  lang: string
  continuous: boolean
  interimResults: boolean
  processLocally?: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  abort(): void
}
export type RecognitionFactory = new () => RecognitionEngine
export function appendDictation(draft: string, text: string): string {
  return `${draft}${draft && !/\s$/.test(draft) ? ' ' : ''}${text.trim()}`.slice(0, 3000)
}

// One explicit recording session. Detach callbacks before aborting to reject late results.
export class DictationSession {
  private engine: RecognitionEngine | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  stop() {
    const engine = this.engine
    this.engine = null
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (engine) {
      engine.onresult = null
      engine.onerror = null
      engine.onend = null
      engine.abort()
    }
  }
  start(factory: RecognitionFactory, localOnly: boolean, language: string,
    onText: (text: string) => void, onFinish: (error: string) => void) {
    this.stop()
    const engine = new factory()
    if (localOnly && !('processLocally' in engine)) {
      throw new Error('This browser does not support on-device dictation. Try a compatible browser or explicitly enable browser-service dictation.')
    }
    engine.lang = language
    engine.continuous = false
    engine.interimResults = false
    if ('processLocally' in engine) engine.processLocally = localOnly
    this.engine = engine
    const finish = (error: string) => {
      if (this.engine !== engine) return
      this.stop()
      onFinish(error)
    }
    engine.onresult = (event) => {
      if (this.engine !== engine) return
      for (let index = event.resultIndex; index < event.results.length; index++) {
        if (event.results[index].isFinal) onText(event.results[index][0].transcript)
      }
    }
    engine.onerror = (event) => {
      const messages: Record<string, string> = {
        'not-allowed': 'Microphone or speech permission was denied. You can still type your message.',
        'service-not-allowed': 'The browser speech service is unavailable or blocked.',
        'audio-capture': 'No working microphone was found.',
        'no-speech': 'No speech was detected. Try again when ready.',
        'network': 'The browser recognition service could not be reached.',
        'language-not-supported': 'On-device language support is missing. Install it in your browser or choose browser-service dictation.',
      }
      finish(messages[event.error] || 'Dictation stopped. You can retry or type your message.')
    }
    engine.onend = () => finish('')
    try {
      engine.start()
      this.timer = setTimeout(() => finish('Dictation stopped after 30 seconds. Review the text before sending.'), 30000)
    } catch (error) {
      this.stop()
      throw error
    }
  }
}
