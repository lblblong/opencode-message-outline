import assert from 'node:assert/strict'
import test from 'node:test'
import { fromTimeline, readHistory } from '../plugin/history.ts'
import { historyCache, indexRows } from '../plugin/cache.ts'

const active = () => true
const user = (id, text, extra = {}) => ({ id, type: 'user', text, ...extra })
const reply = (id, text) => ({ id, type: 'assistant', content: [{ type: 'text', text }] })
const page = (data, next) => ({ data, cursor: { next } })

test('10,000 messages: 250 cold pages, one warm page and no index rebuild', async () => {
  const data = Array.from({ length: 5000 }, (_, i) => [reply(`a${i}`, 'ok'), user(`u${i}`, 'question')]).flat()
  let calls = 0
  const fetch = async (cursor = '0', limit) => {
    calls++
    const end = Number(cursor) + limit
    return page(data.slice(Number(cursor), end), end < data.length ? String(end) : null)
  }
  const cache = historyCache()
  const cold = indexRows(await readHistory(fetch, [], active))
  assert.equal(calls, 250)
  cache.put('s', cold)
  const warm = cache.take('s')
  calls = 0
  assert.equal(await readHistory(fetch, warm.rows, active), cold.rows)
  assert.equal(calls, 1)
  assert.equal(warm.anchors.size, 10000)
  data.splice(0, 1, user('next', 'more'), reply('updated', 'edited'))
  const next = indexRows(await readHistory(fetch, warm.rows, active), warm)
  assert.equal(next.anchors, cold.anchors)
  assert.equal(next.anchors.has('a0'), false)
  assert.equal(next.anchors.get('updated'), 4999)
  assert.equal(next.anchors.get('next'), 5000)
  assert.deepEqual(next.anchors, indexRows(next.rows).anchors)
})

test('evicts by recency and anchor budget, skips oversized histories and clears', () => {
  const cache = historyCache(2, 3)
  const entry = n => indexRows(Array.from({length:n}, (_,i) => ({id:String(i), answers:[]})))
  cache.put('a', entry(1)); cache.put('b', entry(1))
  cache.put('a', cache.take('a')); cache.put('c', entry(1))
  assert.equal(cache.take('b'), undefined)
  cache.put('big', entry(4))
  assert.equal(cache.take('big'), undefined)
  assert.ok(cache.take('a'))
  cache.put('d', entry(3))
  assert.equal(cache.take('c'), undefined)
  cache.clear()
  assert.equal(cache.take('d'), undefined)
})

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
