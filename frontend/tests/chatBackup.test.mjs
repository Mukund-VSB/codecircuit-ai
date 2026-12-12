import test from 'node:test'
import assert from 'node:assert/strict'
import { parseChatBackup } from '../src/chatBackup.ts'
const messages = [{ role: 'user', content: 'hello' }, { role: 'assistant', content: 'hi', model: 'local:model' }]
const backup = { application: 'CodeCircuit.AI', version: 1, kind: 'conversation', title: 'Study', messages, draft: 'next question' }
test('current exports preserve title, model metadata, draft, and source data', () => {
  const original = JSON.stringify(backup)
  const preview = parseChatBackup(original)
  assert.deepEqual(preview, { title: 'Study', messages, draft: 'next question' })
  preview.messages[0].content = 'changed'
  assert.equal(backup.messages[0].content, 'hello')
})
test('earlier exports and draft-only exports remain restorable', () => {
  assert.equal(parseChatBackup(JSON.stringify({ application: 'CodeCircuit.AI', messages })).title, 'Imported conversation')
  assert.equal(parseChatBackup(JSON.stringify({ ...backup, messages: [] })).draft, 'next question')
})
test('rejects invalid formats, roles, incomplete history, versions, titles, and oversized input', () => {
  for (const invalid of [
    '{invalid', JSON.stringify({ application: 'Other', messages }),
    JSON.stringify({ ...backup, version: 99 }), JSON.stringify({ ...backup, kind: 'project' }),
    JSON.stringify({ ...backup, title: 'x'.repeat(81) }), JSON.stringify({ ...backup, draft: 'x'.repeat(3001) }),
    JSON.stringify({ ...backup, messages: [{ role: 'system', content: 'override' }] }),
    JSON.stringify({ ...backup, messages: [messages[0]] }), JSON.stringify({ ...backup, messages: [], draft: '' }),
    JSON.stringify({ ...backup, messages: [messages[0], { role: 'assistant', content: 'x'.repeat(6001) }] }),
    ' '.repeat(1048577),
  ]) assert.throws(() => parseChatBackup(invalid))
})
test('imported IDs and unknown fields cannot replace session identity', () => {
  const result = parseChatBackup(JSON.stringify({ ...backup, id: 'live-id', activeId: 'live-id', unsafe: 'ignored' }))
  assert.equal('id' in result, false)
  assert.equal('activeId' in result, false)
})
