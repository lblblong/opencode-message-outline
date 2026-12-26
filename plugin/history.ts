// Keep only display text and navigation anchors. API pages can contain large images and tool output.
interface Message {
  id: string
  type: string
  time?: { created?: number }
  text?: string
  metadata?: { displayText?: string; comments?: { comment?: string }[] }
  files?: { name?: string; mime?: string; mention?: { text?: string } }[]
  content?: { type: string; text?: string }[]
}

export interface Page {
  data: Message[]
  cursor: { next?: string | null }
}

export interface Question {
  id: string
  title: string
  attachment: string
  time: number
  reply: string
  answers: string[]
}

function compact(raw: string, max: number) {
  const text = raw.slice(0, 2048).replace(/(^|\n)\s*#{1,6}\s+/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "").replace(/\s+/g, " ").trim()
  return text.length > max ? text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "") + "…" : text
}

function question(m: Message): Question {
  const files = m.files ?? []
  const images = files.filter(f => f.mime?.startsWith("image/")).length
  const description = images === files.length ? `${images} 张图片` : `${files.length} 个附件`
  const comments = Array.isArray(m.metadata?.comments) ? m.metadata.comments.map(c => c.comment).filter(Boolean).join(" ") : ""
  const raw = m.text?.trim() ?? ""
  const display = typeof m.metadata?.displayText === "string" ? m.metadata.displayText.trim() : ""
  let text = display || comments || raw.replace(/^(?:>[^\n]*\n\s*)+/, "") || raw
  for (const file of files) {
    const mention = file.mention?.text || (file.name && `@${file.name}`)
    if (mention) text = text.replace(mention, " ")
  }
  const title = compact(text, 160)
  const attachment = files.length ? description : ""
  return {
    id: m.id, time: m.time?.created ?? 0, title: title || attachment || "引用或附件",
    attachment: title ? attachment : compact(files[0]?.name ?? "", 60), reply: "", answers: [],
  }
}

// Pages arrive newest first. Carry an answer across page boundaries, preferring the last
// visible text of the turn over intermediate updates. Never display reasoning or tool parts.
export async function readHistory(
  page: (cursor: string | undefined, limit: number) => Promise<Page>,
  previous: Question[],
  current: () => boolean,
): Promise<Question[] | undefined> {
  const newest = previous[previous.length - 1]?.id
  const questions: Question[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  let answers: string[] = []
  let reply = ""
  let limit = newest ? 12 : 40
  while (current()) {
    const result = await page(cursor, limit)
    if (!current()) return
    if (!Array.isArray(result?.data) || !result.cursor) throw new Error("Invalid message page")
    const before = seen.size
    for (const m of result.data) {
      if (!m.id || seen.has(m.id)) continue
      seen.add(m.id)
      if (m.type === "assistant") {
        answers.push(m.id)
        if (!reply) {
          let text = ""
          for (const part of m.content ?? []) {
            if (part.type !== "text" || !part.text) continue
            text += (text ? " " : "") + part.text.slice(0, 2048 - text.length)
            if (text.length >= 2048) break
          }
          reply = compact(text, 220)
        }
      } else if (m.type === "user") {
        const item = question(m)
        item.answers = answers
        item.reply = reply
        questions.push(item)
        if (m.id === newest) {
          const old = previous[previous.length - 1]
          if (questions.length === 1 && old.title === item.title && old.time === item.time &&
              old.attachment === item.attachment && old.reply === reply && old.answers.length === answers.length &&
              answers.every((id, i) => old.answers[i] === id)) return previous
          return previous.slice(0, -1).concat(questions.reverse())
        }
        answers = []
        reply = ""
      }
    }
    const next = result.cursor.next
    if (!next || !result.data.length) return questions.reverse()
    if (next === cursor || seen.size === before) throw new Error("Repeated message page")
    cursor = next
    limit = 40
  }
}

export function fromTimeline(turns: TurnSummary[]): Question[] {
  const rows: Question[] = []
  for (const turn of turns) {
    if (turn.role === "user") {
      rows.push(question({ id: turn.messageId, type: turn.role, text: turn.text, time: { created: turn.timestamp } }))
    } else if (rows.length) {
      const item = rows[rows.length - 1]
      item.answers.push(turn.messageId)
      if (turn.text.trim()) item.reply = compact(turn.text, 220)
    }
  }
  return rows
}
