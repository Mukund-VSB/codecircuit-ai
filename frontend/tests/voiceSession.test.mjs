import test from 'node:test'
import assert from 'node:assert/strict'
import { DictationSession, appendDictation } from '../src/voiceSession.ts'

class FakeRecognition {
  static latest
  processLocally = false
  onresult = null
  onerror = null
  onend = null
  started = false
  aborted = false
  constructor() { FakeRecognition.latest = this }
  start() { this.started = true }
  abort() { this.aborted = true }
}

test('on-device mode is required by default and no audio starts without support', () => {
  class Unsupported { start() { throw new Error('must not start') } }
  const session = new DictationSession()
  assert.throws(() => session.start(Unsupported, true, 'en-US', () => {}, () => {}), /on-device/)
})
test('only final transcripts append; stop rejects stale events and releases recording', () => {
  const session = new DictationSession()
  const texts = []
  session.start(FakeRecognition, true, 'en-IN', (text) => texts.push(text), () => {})
  const engine = FakeRecognition.latest
  assert.equal(engine.processLocally, true)
  assert.equal(engine.lang, 'en-IN')
  assert.equal(engine.started, true)
  const result = engine.onresult
  result({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: 'partial' } }] })
  result({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'hello' } }] })
  assert.deepEqual(texts, ['hello'])
  session.stop()
  assert.equal(engine.aborted, true)
  assert.equal(engine.onresult, null)
  result({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'late' } }] })
  assert.deepEqual(texts, ['hello'])
})
test('denied permission stops session and exposes helpful feedback', () => {
  const session = new DictationSession()
  let error = ''
  session.start(FakeRecognition, false, 'en-US', () => {}, (message) => { error = message })
  const engine = FakeRecognition.latest
  assert.equal(engine.processLocally, false)
  engine.onerror({ error: 'not-allowed' })
  assert.match(error, /denied/)
  assert.equal(engine.aborted, true)
})
test('new sessions abort old sessions and startup failures clean up', () => {
  const session = new DictationSession()
  session.start(FakeRecognition, true, 'en-US', () => {}, () => {})
  const first = FakeRecognition.latest
  session.start(FakeRecognition, true, 'en-US', () => {}, () => {})
  assert.equal(first.aborted, true)
  session.stop()
  class Failing extends FakeRecognition { start() { throw new Error('blocked') } }
  assert.throws(() => session.start(Failing, true, 'en-US', () => {}, () => {}), /blocked/)
  assert.equal(FakeRecognition.latest.aborted, true)
})
test('dictation preserves existing draft and enforces the message cap', () => {
  assert.equal(appendDictation('Existing draft', ' new words '), 'Existing draft new words')
  assert.equal(appendDictation('', ' hello '), 'hello')
  assert.equal(appendDictation('x'.repeat(2999), 'hello').length, 3000)
})
