import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { historyCache, indexRows } from "./cache"
import { fromTimeline, readHistory, type Page, type Question } from "./history"

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function clock(time: number) {
  if (!time) return ""
  const date = new Date(time)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// The native tooltip already supplies the floating surface, rounded corners and shadow.
function preview(item: Question, index: number, total: number, partial: boolean) {
  return ui.col({ w: 302, px: 5, py: 5, gap: 6 }, [
    ui.text(item.title, { w: "full", size: 14, weight: "semibold", color: "text-strong", lineHeight: 20, wrap: true, maxLines: 2 }),
    item.reply ? ui.text(item.reply, { w: "full", size: 13, color: "text-base", lineHeight: 18, wrap: true, maxLines: 3 }) : null,
    ui.row({ w: "full", gap: 10, align: "center" }, [
      ui.text(`${index + 1} / ${total}${partial ? " · 部分历史" : ""}`, { size: 11, color: "text-base", opacity: 0.78, tabular: true }),
      item.attachment ? ui.text(item.attachment, { size: 11, color: "text-base", opacity: 0.78, truncate: true, shrink: true }) : null,
      ui.spacer(),
      ui.text(clock(item.time), { size: 11, color: "text-base", opacity: 0.78, tabular: true }),
    ]),
  ])
}

export default plugin.defineWindow((ctx) => {
  const Timeline = ctx.GetService("Timeline")
  const Sessions = ctx.GetService("Sessions")
  const Layout = ctx.GetService("Layout")
  const Server = ctx.GetService("Server")
  const Store = ctx.GetService("Store")
  const Toast = ctx.GetService("Toast")
  const visible = Store.Value("visible", true)
  const width = Store.Value("width", 34)
  const spacing = Store.Value("spacing", 15)
  const maxHeight = Store.Value("maxHeight", 60)
  const changed = ctx.CreateSignal()
  const cache = historyCache()
  const key = (s: Session) => JSON.stringify([s.serverId, s.id])
  let generation = 0

  let route: Session | undefined
  let rows: Question[] = []
  let anchors = new Map<string, number>()
  let partial = false
  let loaded = false
  let fetching = false
  let pending = false
  let request: TaskHandle | undefined
  let timer: TaskHandle | undefined
  let start: number | undefined
  const clockMs = ctx.GetService("System")
  const app = ctx.GetService("App")
  let frame: TaskHandle | undefined
  let target = 0
  let lastInput = 0
  let lastFrame = 0
  let velocity = 0
  let previewTimer: TaskHandle | undefined
  let previewId: string | undefined
  let hovered = -1
  let drag: { initial: number; value: number } | undefined

  function hidePreview() {
    if (previewTimer) task.cancel(previewTimer)
    previewTimer = undefined
    previewId = undefined
  }

  function schedulePreview() {
    hidePreview()
    const id = rows[hovered]?.id
    if (!id || frame) return
    previewTimer = task.delay(0.16, () => {
      previewTimer = undefined
      if (frame || rows[hovered]?.id !== id) return
      previewId = id
      changed.Fire()
    })
  }

  function resetScroll() {
    hidePreview()
    velocity = 0
    if (frame) task.cancel(frame)
    frame = undefined
    start = undefined
  }

  // Positions are fractional rows. Keep a single animation running across wheel events.
  function advance() {
    frame = undefined
    if (start === undefined) return
    const now = clockMs.Now()
    const dt = clamp(now - lastFrame, 1, 48)
    lastFrame = now
    const settling = now - lastInput >= 100
    if (settling) target = Math.round(target)
    // Critically damped spring in rows/ms: preserve momentum across wheel events.
    const rate = 0.022
    const gap = start - target
    const slope = velocity + rate * gap
    const decay = Math.exp(-rate * dt)
    start = target + (gap + slope * dt) * decay
    velocity = (velocity - rate * slope * dt) * decay
    if (Math.abs(target - start) < 0.02 && Math.abs(velocity) < 0.0005) {
      start = target
      velocity = 0
    }
    if (start !== target || !settling) frame = task.delay(1 / 60, advance)
    else schedulePreview()
    changed.Fire()
  }

  function follow() {
    resetScroll()
    changed.Fire()
  }

  function update(items: Question[]) {
    if (items.length !== rows.length) resetScroll()
    anchors = indexRows(items, { rows, anchors }).anchors
    rows = items
    changed.Fire()
  }

  function refresh() {
    const session = route
    if (!session || !visible.Get()) return
    if (!Server.IsLive()) {
      update(fromTimeline(Timeline.Turns(session.id)))
      return
    }
    if (fetching) {
      pending = true
      return
    }
    fetching = true
    const token = generation
    request = task.spawn(async () => {
      try {
        const items = await readHistory(async (cursor, limit) => {
          const query = cursor ? `cursor=${Server.EncodeUri(cursor)}` : "order=desc"
          const path = `/api/session/${Server.EncodeUri(session.id)}/message?limit=${limit}&${query}`
          const response = await Server.RequestAsync<Page>("GET", path, undefined, { server: session.serverId })
          if (!response.ok || !response.json) throw new Error(`HTTP ${response.status}`)
          return response.json
        }, loaded ? rows : [], () => generation === token)
        if (generation !== token || !items) return
        loaded = true
        if (items === rows && !partial) return
        partial = false
        update(items)
      } catch (error) {
        if (generation !== token) return
        console.warn("Message Outline: history unavailable", String(error))
        partial = true
        if (!loaded) update(fromTimeline(Timeline.Turns(session.id)))
        changed.Fire()
      } finally {
        if (generation === token) {
          fetching = false
          request = undefined
          if (pending) schedule()
          pending = false
        }
      }
    })
  }

  function schedule() {
    if (timer) task.cancel(timer)
    timer = task.delay(0.35, () => {
      timer = undefined
      refresh()
    })
  }

  function open(session?: Session) {
    generation++
    if (!visible.Get()) cache.clear()
    else if (route && loaded) cache.put(key(route), { rows, anchors })
    route = undefined
    if (timer) task.cancel(timer)
    if (request) task.cancel(request)
    timer = request = undefined
    pending = fetching = loaded = partial = false
    drag = undefined
    hovered = -1
    route = session
    resetScroll()
    const cached = session && visible.Get() && Server.IsLive() ? cache.take(key(session)) : undefined
    loaded = !!cached
    const index = cached ?? indexRows(session && visible.Get() ? fromTimeline(Timeline.Turns(session.id)) : [])
    rows = index.rows
    anchors = index.anchors
    changed.Fire()
    if (session && Server.IsLive()) refresh()
  }

  Sessions.RoutedChanged.Connect(open)
  Timeline.ActiveMessageChanged.Connect(() => {
    // Clicking a tick should not slide another question under the stationary pointer.
    if (hovered === -1) follow()
    else changed.Fire()
  })
  // Streaming changes the timeline for every token. Fetch on turn boundaries, not for each delta.
  Timeline.Changed.Connect(() => {
    if (!route || !visible.Get()) return
    const session = Sessions.Routed()
    if (session && (!Server.IsLive() || !session.busy || !rows.length)) schedule()
  })
  ctx.GetService("Composer").Submitted.Connect(schedule)
  Server.OnEvent<{ sessionID?: string }>("session.execution.").Connect(event => {
    if (route && event.data?.sessionID === route.id) schedule()
  })
  visible.Changed.Connect(() => open(Sessions.Routed() ?? undefined))
  width.Changed.Connect(() => changed.Fire())
  spacing.Changed.Connect(follow)
  maxHeight.Changed.Connect(follow)
  open(Sessions.Routed() ?? undefined)

  ctx.AddCommand({
    id: "toggle", title: "消息导航：显示 / 隐藏", bind: "mod+shift+o",
    description: "悬停查看提问和回复，点击跳转，滚轮浏览历史",
    keywords: "minimap outline messages jump 消息 迷你地图 大纲 跳转 导航",
    run: () => visible.Set(!visible.Get()),
  })

  function slider(id: string, title: string, description: string, store: StoreValue<number>, min: number, max: number) {
    ctx.AddSetting({
      id, title, description, keywords: "message outline minimap 消息导航 竖条 宽度 间距",
      render: () => ui.slider({
        key: id, label: title, w: 176, value: store.Get(), min, max, step: 1, showValue: true,
        onChange: e => { if (typeof e.numberValue === "number") store.Set(e.numberValue) },
      }),
    })
  }
  slider("width", "导航条宽度", "也可以直接拖动导航条左边缘", width, 12, 64)
  slider("spacing", "刻度间距", "长会话可在刻度上滚动查看更早的提问", spacing, 10, 28)
  slider("maxHeight", "导航条最大高度（%）", "占窗口高度的百分比，默认 60%", maxHeight, 20, 85)

  function resize(e: UiEvent) {
    if (e.phase === "down") drag = { initial: width.Get(), value: width.Get() }
    if (!drag) return
    if (e.cancelled) drag = undefined
    else {
      drag.value = clamp(Math.round(drag.initial - (e.dx ?? 0)), 12, 64)
      if (e.phase === "up") {
        width.Set(drag.value)
        drag = undefined
      }
    }
    changed.Fire()
  }

  ctx.AddSlot({
    id: "minimap", at: "window.overlay",
    render: (_view, props) => {
      changed.Version()
      if (!visible.Get() || Layout.Narrow() || !route || props.sessionId !== route.id) return null
      if (!rows.length && !partial) return null
      const sid = route.id
      const active = anchors.get(Timeline.ActiveMessage() ?? "") ?? rows.length - 1
      const w = clamp(drag?.value ?? width.Get(), 12, 64)
      const grip = w < 20 ? 4 : 6
      const area = w - grip
      const step = clamp(spacing.Get(), 10, 28)
      const windowHeight = props.height ?? 700
      const limit = windowHeight * clamp(maxHeight.Get(), 20, 85) / 100
      const retryHeight = partial ? 20 : 0
      const capacity = Math.floor((limit - retryHeight) / step)
      if (capacity < (rows.length ? 1 : 0)) return null
      const count = Math.min(rows.length, capacity)
      const lastStart = rows.length - count
      const position = clamp(start ?? active - Math.floor(count / 2), 0, lastStart)
      const first = Math.floor(position)
      const shift = (position - first) * step
      const height = count * step

      // Rune 2.6.4 caches ui.each / virtualList rows across tooltip activation. Build only
      // the visible ticks directly so the host receives fresh tooltip content on hover.
      const ticks = rows.slice(first, first + count + (shift > 0 ? 1 : 0)).map((item, offset) => {
        const i = first + offset
        const over = hovered === i
        const current = active === i
        const strong = over || current
        const edge = (offset === 0 && first > 0) || (offset === count - 1 && first < lastStart)
        // A five-row radius keeps the wave local. Only the mark moves, never its hit target.
        const distance = hovered < 0 ? 5 : Math.min(5, Math.abs(i - hovered))
        const wave = (1 + Math.cos(Math.PI * distance / 5)) / 2
        const length = Math.round(area * Math.max(current ? 0.68 : 0, 0.24 + 0.60 * wave))
        const hit = ui.row({
          w: area, h: step, pr: Math.round(area * 0.14), align: "center", justify: "end",
          cursor: "pointer", role: "button", label: `第 ${i + 1} 条提问，${item.title}`,
          onHover: e => {
            if (!e.entered && hovered !== i) return
            const next = e.entered ? i : -1
            if (next === hovered) return
            hovered = next
            schedulePreview()
            changed.Fire()
          },
          onPress: () => {
            resetScroll()
            start = Math.round(position)
            if (route?.id === sid && !Timeline.ScrollToMessage(sid, item.id, { highlight: true })) {
              Toast.Show({ title: "暂时无法定位这条消息" })
            }
          },
        }, [ui.box({
          key: `outline-mark-${i}`, layout: true,
          w: length, h: 2, radius: 1, fill: strong ? "text-strong" : "text-weak",
          opacity: over ? 1 : current ? 0.95 : (edge ? 0.28 : 0.48) + 0.35 * wave,
        })])
        const show = over && previewId === item.id
        return ui.tooltip({ key: `tick-${i}`, w: area, h: step, side: "left", gap: grip + 6, disabled: !show, open: show }, [
          hit, show ? preview(item, i, rows.length, partial) : ui.box({}),
        ])
      })

      const marks = ui.col({ w: area, h: ticks.length * step, pin: { top: -shift, left: 0 } }, ticks)
      const viewport = ui.box({ w: area, h: height, clip: true }, [marks])
      const list = lastStart === 0 ? viewport : ui.canvas({
        w: area, h: height, shapes: [],
        onScroll: e => {
          if (!e.dy) return
          const base = frame ? target : clamp(start ?? position, 0, lastStart)
          target = clamp(base - e.dy * 0.65 / step, 0, lastStart)
          if (target === base) return
          lastInput = clockMs.Now()
          if (app.ReducedMotion()) {
            resetScroll()
            start = target
            schedulePreview()
            changed.Fire()
          } else if (!frame) {
            hidePreview()
            start = base
            lastFrame = lastInput
            frame = task.delay(1 / 60, advance)
            changed.Fire()
          }
        },
      }, [viewport])

      const h = height + retryHeight
      const top = Math.round((windowHeight - h) / 2)
      // SideWidth returns the potential open width even when the panel is closed.
      const side = Layout.RegionOpen(sid) ? Layout.SideWidth() : 0
      // Desktop row inset, scrollbar clearance, and the divider beside an open panel.
      const right = 8 + 12 + (side > 0 ? side + 8 : 0)
      return ui.row({ pin: { right, top }, w, h, align: "center" }, [
        ui.box({
          key: "outline-resize", w: grip, h, center: true, cursor: "col-resize",
          onDrag: resize, hoverGroup: true, help: "拖动调整导航条宽度", helpSide: "left",
        }, [ui.box({ w: 2, h: Math.min(46, h), radius: 1, fill: "text-weak", revealOnHover: !drag })]),
        ui.col({ w: area, align: "center" }, [
          partial ? ui.box({ h: retryHeight, w: area, center: true, cursor: "pointer", onPress: refresh,
            help: "历史消息未完整加载，点击重试", helpSide: "left" }, [ui.text("↻", { color: "text-weak" })]) : null,
          rows.length ? list : null,
        ]),
      ])
    },
  })
})
