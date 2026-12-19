import assert from 'node:assert/strict'
import test from 'node:test'
import { fromTimeline, readHistory } from '../plugin/history.ts'

const active = () => true
const user = (id, text, extra = {}) => ({ id, type: 'user', text, ...extra })
const reply = (id, text) => ({ id, type: 'assistant', content: [{ type: 'text', text }] })
const page = (data, next) => ({ data, cursor: { next } })

test('groups replies across page boundaries and ignores hidden parts and duplicate IDs', async () => {
  const calls = []
  const latest = reply('a3', '**Final** answer')
  const hidden = { id: 'a4', type: 'assistant', content: [
    { type: 'reasoning', text: 'private' }, { type: 'tool', text: 'output' },
  ] }
  const rows = await readHistory(async (cursor, limit) => {
    calls.push([cursor, limit])
    return cursor ? page([latest, reply('a2', 'Draft'), user('u2', 'Second'), reply('a1', 'Earlier'), user('u1', 'First')])
      : page([hidden, latest], 'older')
  }, [], active)
  assert.deepEqual(calls, [[undefined, 40], ['older', 40]])
  assert.deepEqual(rows.map(r => [r.id, r.reply, r.answers]), [
    ['u1', 'Earlier', ['a1']], ['u2', 'Final answer', ['a4', 'a3', 'a2']],
  ])
})

test('refreshes the last turn and stops when it reaches a known question', async () => {
  const before = await readHistory(async () => page([user('u2', 'Second'), user('u1', 'First')]), [], active)
  const rows = await readHistory(async (cursor, limit) => {
    assert.equal(cursor, undefined)
    assert.equal(limit, 12)
    return page([user('u3', 'Third'), reply('a2', 'Done'), user('u2', 'Second')], 'unused')
  }, before, active)
  assert.deepEqual(rows.map(r => [r.title, r.reply]), [['First', ''], ['Second', 'Done'], ['Third', '']])
  assert.equal(before[1].reply, '')
})

test('uses comments, image names and visible prompt text in previews', async () => {
  const rows = await readHistory(async () => page([
    user('u3', '> quote\nWhere is it?'),
    user('u2', '@example.png', { files: [{ name: 'example.png', mime: 'image/png' }] }),
    user('u1', 'raw', { metadata: { comments: [{ comment: 'Review this line' }] } }),
  ]), [], active)
  assert.deepEqual(rows.map(r => r.title), ['Review this line', '1 张图片', 'Where is it?'])
  assert.equal(rows[1].attachment, 'example.png')
})

test('stops stale reads and rejects stuck pagination', async () => {
  let current = true
  const stale = await readHistory(async () => {
    current = false
    return page([user('u', 'Old session')])
  }, [], () => current)
  assert.equal(stale, undefined)
  await assert.rejects(readHistory(async () => page([user('u', 'Loop')], 'same'), [], active), /Repeated message page/)
})

test('makes a local outline when the history service is offline', () => {
  const rows = fromTimeline([
    { role: 'user', messageId: 'u', text: '# Question', timestamp: 1000 },
    { role: 'assistant', messageId: 'a', text: 'Answer', timestamp: 2000 },
  ])
  assert.deepEqual(rows, [{ id: 'u', title: 'Question', reply: 'Answer', time: 1000, attachment: '', answers: ['a'] }])
})
