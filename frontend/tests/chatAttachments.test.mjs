import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeAttachment, attachmentPrompt } from '../src/chatAttachments.ts'
const bytes = (text) => new TextEncoder().encode(text)
test('UTF-8 source text is preserved and attached within the message limit', () => {
  const file = decodeAttachment('example.py', bytes('print("hello")\n'))
  assert.equal(file.text, 'print("hello")\n')
  assert.match(attachmentPrompt('Explain this', file), /example.py/)
  assert.equal(attachmentPrompt('hello', null), 'hello')
  const largest = attachmentPrompt('x'.repeat(3000), decodeAttachment('a'.repeat(120) + '.txt', bytes('y'.repeat(2500))))
  assert.ok(largest.length <= 6000)
})
test('rejects unsupported, binary, malformed UTF-8, empty, and oversized files', () => {
  for (const [name, data] of [
    ['report.pdf', bytes('text')], ['image.png', bytes('text')],
    ['file.txt', bytes('hello\0world')], ['file.txt', new Uint8Array([255])],
    ['file.txt', bytes('   ')], ['file.txt', bytes('a'.repeat(2501))],
    ['file.txt', new Uint8Array(16385)],
  ]) assert.throws(() => decodeAttachment(name, data))
})
test('normalizes unsafe filename characters and accepts uppercase extensions', () => {
  assert.equal(decodeAttachment('hello\nworld.TXT', bytes('hello')).name, 'hello_world.TXT')
})
