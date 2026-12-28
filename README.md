# Message Outline · 消息导航

导航条垂直居中，默认最多占窗口高度的 60%。在设置中搜索「导航条最大高度」可调整至 20%～85%。超出时在刻度上滚动浏览。

切换会话时在窗口内存中保留最近 10 个已加载的非活动会话，合计最多 16000 个消息 ID。返回时先显示已有索引，再分页校验最新一轮。超过上限的单个会话不缓存。隐藏导航会清空缓存。缓存不写入磁盘。若旧消息被原地修改而最后一条提问 ID 不变，可隐藏后重新显示以完整刷新。

使用 Node 24，运行 `npm install`、`npm test` 和 `npm run typecheck` 验证。模拟 10000 条消息、最新一轮只有一问一答时，首次读取 250 页，缓存命中后读取 1 页。这是模拟请求数，不是实际桌面耗时。

基于 [young-957/opencode-message-outline](https://github.com/young-957/opencode-message-outline) 0.2.0（MIT）修改。原版说明与截图仅供参考。适用 OpenCode Desktop GUI contract 1.22。

把 `plugin` 目录复制到 `~/.config/opencode/plugins/message-outline-left`，在设置 → 扩展 → 插件中确认启用。避免与原版同时启用，二者快捷键相同。

悬停预览，单击定位，在刻度上滚动查看更早的提问。Ctrl/Cmd + Shift + O 切换显隐。窄窗口自动隐藏。

刻度显示在会话内部右侧。`window.overlay` 根据 `Layout.RegionOpen()` 和 `Layout.SideWidth()` 避开右侧面板，给滚动条留出 12 点。拖动刻度左边缘可调宽度。
