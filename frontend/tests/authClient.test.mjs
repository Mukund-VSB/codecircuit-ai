import test from 'node:test'
import assert from 'node:assert/strict'
import { authenticatedFetch, setCsrf } from '../src/authClient.ts'

test('PDF uploads retain their content type and include session protection', async () => {
  const original = globalThis.fetch
  setCsrf('test-csrf', 'account-a')
  try {
    globalThis.fetch = async (path, options) => {
      assert.equal(path, '/api/documents/pdf')
      assert.equal(options.headers.get('Content-Type'), 'application/pdf')
      assert.equal(options.headers.get('X-CSRF-Token'), 'test-csrf')
      assert.equal(options.headers.get('X-CodeCircuit-Account'), 'account-a')
      assert.equal(options.credentials, 'same-origin')
      return new Response('{}')
    }
    await authenticatedFetch('/api/documents/pdf', {method:'POST', headers:{'Content-Type':'application/pdf'}, body:'fixture'})
  } finally { globalThis.fetch = original; setCsrf('') }
})

test('expired sessions notify the account gate', async () => {
  const originalFetch=globalThis.fetch, originalWindow=globalThis.window
  const target = new EventTarget()
  let notifications=0
  target.addEventListener('codecircuit-session-expired', () => notifications++)
  globalThis.window=target
  globalThis.fetch=async () => new Response('{}', {status:401})
  try {
    assert.equal((await authenticatedFetch('/api/projects')).status,401)
    assert.equal(notifications,1)
  } finally { globalThis.fetch=originalFetch; globalThis.window=originalWindow }
})

test('results from an earlier account are discarded after switching', async () => {
  const original=globalThis.fetch
  let finish
  globalThis.fetch=() => new Promise(resolve => {finish=resolve})
  setCsrf('csrf-a','account-a')
  try {
    const pending=authenticatedFetch('/api/projects')
    setCsrf('csrf-b','account-b')
    finish(new Response('[{"id":"old-private-project"}]'))
    await assert.rejects(pending,/account changed/)
  } finally {globalThis.fetch=original; setCsrf('')}
})
