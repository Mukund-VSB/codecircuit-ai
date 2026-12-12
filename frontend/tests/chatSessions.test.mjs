import test from 'node:test'
import assert from 'node:assert/strict'
import { isChatLibrary, migrateLegacyChat, newSession, updateChat } from '../src/chatSessions.ts'
const messages = [{ role: 'user', content: 'hello' }, { role: 'assistant', content: 'hi', model: 'local:model' }]
test('legacy migration preserves messages, model metadata, and unsent draft', () => {
  const old = { 'codecircuit.chat.messages.v1': JSON.stringify(messages), 'codecircuit.chat.draft.v1': JSON.stringify('unsent') }
  const { library, error } = migrateLegacyChat((key) => old[key] ?? null, 'first')
  assert.equal(error, '')
  assert.deepEqual(library.sessions[0].messages, messages)
  assert.equal(library.sessions[0].draft, 'unsent')
  assert.equal(isChatLibrary(library), true)
})
test('new session preserves prior history and isolates drafts', () => {
  const first = { ...newSession('one'), messages, draft: 'first draft' }
  const library = { version: 1, activeId: 'two', sessions: [first, newSession('two')] }
  const updated = updateChat(library, 'two', (session) => ({ ...session, draft: 'second draft' }))
  assert.equal(updated.sessions[0], first)
  assert.equal(updated.sessions[1].draft, 'second draft')
  assert.equal(library.sessions[1].draft, '')
  const late = updateChat(updated, 'one', (session) => ({ ...session, title: 'Earlier' }))
  assert.equal(late.activeId, 'two')
  assert.equal(late.sessions[1].draft, 'second draft')
})
test('rejects duplicate IDs, missing active chat, invalid roles and excessive libraries', () => {
  const base = { version: 1, activeId: 'one', sessions: [newSession('one')] }
  assert.equal(isChatLibrary(base), true)
  for (const invalid of [
    { ...base, activeId: 'missing' }, { ...base, sessions: [newSession('one'), newSession('one')] },
    { ...base, sessions: [{ ...newSession('one'), messages: [{ role: 'system', content: 'x' }] }] },
    { ...base, sessions: [{ ...newSession('one'), draft: 'x'.repeat(3001) }] },
    { ...base, sessions: Array.from({ length: 21 }, (_, index) => newSession(String(index))) },
  ]) assert.equal(isChatLibrary(invalid), false)
})
test('unreadable old storage produces recoverable defaults and never writes', () => {
  const result = migrateLegacyChat(() => '{bad json', 'safe')
  assert.match(result.error, /retained/)
  assert.equal(isChatLibrary(result.library), true)
  const denied = migrateLegacyChat(() => { throw new Error('storage blocked') }, 'safe')
  assert.match(denied.error, /retained/)
})
