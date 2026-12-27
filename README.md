# Message Outline Left

实验性自动定位：仅适用于带 `rune-sidebar.patch` 的自编译桌面端。补丁基于 `anomalyco/opencode-rune` 的 `015fd9139798e77a7f8a1de9cf5e7d4be256acb8`，在该仓库根目录用 `git apply /path/to/rune-sidebar.patch` 应用后需重新构建。浮层读取补丁提供的 `sidebarOrigin`，拖动时由桌面端给 `sidebar-follow-minimap` 插槽附加实时位移。贴靠间距为 8 点。尚未验证原生构建和拖动效果。官方版仍使用下方手动设置。

切换会话时在窗口内存中保留最近 10 个已加载的非活动会话，合计最多 16000 个消息 ID。返回时先显示已有索引，再分页校验最新一轮。超过上限的单个会话不缓存。隐藏导航会清空缓存。缓存不写入磁盘。若旧消息被原地修改而最后一条提问 ID 不变，可隐藏后重新显示以完整刷新。

使用 Node 24，运行 `npm install`、`npm test` 和 `npm run typecheck` 验证。模拟 10000 条消息、最新一轮只有一问一答时，首次读取 250 页，缓存命中后读取 1 页。这是模拟请求数，不是实际桌面耗时。

基于 [young-957/opencode-message-outline](https://github.com/young-957/opencode-message-outline) 0.2.0（MIT）修改。原版说明与截图仅供参考。适用 OpenCode Desktop GUI contract 1.22。

把 `plugin` 目录复制到 `~/.config/opencode/plugins/message-outline-left`，在设置 → 扩展 → 插件中确认启用。避免与原版同时启用，二者快捷键相同。

悬停预览，单击定位，在刻度上滚动查看更早的提问。Ctrl/Cmd + Shift + O 切换显隐。窄窗口自动隐藏。

使用 `window.overlay`，默认距窗口左缘 264 点，无法自动跟随项目侧栏宽度。在设置中搜索「左侧偏移」调整，收起侧栏时建议设为 8。拖动刻度右边缘可调宽度。
