import type { Question } from "./history"

export interface Index {
  rows: Question[]
  anchors: Map<string, number>
}

// readHistory preserves the entire prefix by reference only on a cursor hit.
export function indexRows(rows: Question[], prior?: Index): Index {
  if (prior?.rows === rows) return prior
  const last = (prior?.rows.length ?? 0) - 1
  const reuse = prior && last > 0 && rows[last - 1] === prior.rows[last - 1]
  const anchors = reuse ? prior.anchors : new Map<string, number>()
  if (reuse) {
    anchors.delete(prior.rows[last].id)
    for (const id of prior.rows[last].answers) anchors.delete(id)
  }
  for (let i = reuse ? last : 0; i < rows.length; i++) {
    anchors.set(rows[i].id, i)
    for (const id of rows[i].answers) anchors.set(id, i)
  }
  return { rows, anchors }
}

// Only inactive, fully loaded sessions enter the cache. The active window owns its map.
export function historyCache(maxSessions = 10, maxAnchors = 16000) {
  const entries = new Map<string, Index>()
  let size = 0
  function take(key: string) {
    const entry = entries.get(key)
    if (entry) {
      entries.delete(key)
      size -= entry.anchors.size
    }
    return entry
  }
  function put(key: string, entry: Index) {
    take(key)
    const count = entry.anchors.size
    if (!count || count > maxAnchors || maxSessions < 1) return
    while (entries.size >= maxSessions || size + count > maxAnchors) {
      const oldest = entries.keys().next()
      if (oldest.done) break
      take(oldest.value)
    }
    entries.set(key, entry)
    size += count
  }
  return { take, put, clear() { entries.clear(); size = 0 } }
}
