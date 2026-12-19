# Message Outline · 消息导航

在 **OpenCode Desktop V2** 的长对话中找回之前的回答。每条提问在右侧对应一枚刻度。悬停预览提问和回复摘录，点击回到原文。

Preview prompts and replies from the right edge of a long OpenCode Desktop conversation. Click a mark to jump back to that turn. [English guide](#english)

![悬停在第 133 枚刻度上，预览提问、回复、序号和时间。演示会话共 134 次提问。](./message-outline-preview.png)

## 安装

已在 macOS 上的官方 OpenCode Desktop 2.6.4 验证。使用实验性 GUI 接口 `1.22`，界面为中文。仅用于桌面端。

在终端运行下面的命令，将插件加入 OpenCode 全局配置。

```sh
opencode plugin add github:young-957/opencode-message-outline
```

也可以[下载 ZIP](https://github.com/young-957/opencode-message-outline/releases/download/v0.2.0/opencode-message-outline-0.2.0.zip) 手动安装。解压后把 `message-outline` 文件夹放到 `~/.config/opencode/plugins/`，确认 `~/.config/opencode/plugins/message-outline/plugin.toml` 存在。两种方式选一种即可。

打开「设置 → 扩展 → 插件」，找到 **Message Outline**。首次出现授权提示时，确认来源和代码后启用。打开有提问的会话即可使用。无需单独编译插件。

## 使用

| 操作 | 效果 |
| --- | --- |
| 指针移到一枚刻度上 | 查看提问、回复摘录、序号、时间及附件信息 |
| 点击刻度 | 跳到提问并高亮。官方 2.6.4 使用即时跳转 |
| 在刻度上使用滚轮或触控板 | 浏览更多历史提问，正文保持原位 |
| 拖动导航条左边缘 | 调整宽度，也可以在设置中调整宽度与刻度间距 |
| `⌘⇧O`（macOS）或 `Ctrl+Shift+O`（其他平台） | 切换显示和隐藏。窄窗口会自动隐藏 |

如果只读到了部分历史，点击 `↻` 重试。很长的会话里，桌面端需要分页加载正文，定位到很早的提问时可能需要再点一次。

## 数据和卸载

插件从当前会话连接的 OpenCode 服务读取历史，在内存里整理预览，过滤工具调用和推理片段。它不向第三方发送会话内容，也不调用模型生成摘要。插件只持久化显隐、宽度和刻度间距，清单声明 `capabilities = []`。

可以在插件设置中关闭它。手动安装的用户可以移走 `message-outline` 文件夹。通过上述 GitHub 命令安装的用户可运行 `opencode plugin remove github:young-957/opencode-message-outline` 卸载。

## English

Tested on the official OpenCode Desktop 2.6.4 for macOS with experimental GUI contract `1.22`. Controls and labels are in Chinese. The plugin runs in Desktop and has no server or terminal component.

Install from GitHub with the OpenCode CLI.

```sh
opencode plugin add github:young-957/opencode-message-outline
```

For a manual install, [download the ZIP](https://github.com/young-957/opencode-message-outline/releases/download/v0.2.0/opencode-message-outline-0.2.0.zip), extract it and place the `message-outline` folder in `~/.config/opencode/plugins/`. Choose one installation method.

Review the plugin under **Settings → Extensions → Plugins** and approve **Message Outline** if prompted. Open a session with at least one prompt. Hover for a preview, click to jump, scroll over the marks to browse older prompts and drag the left edge to resize. Toggle with `Cmd+Shift+O` on macOS or `Ctrl+Shift+O` elsewhere. The outline hides in narrow windows.

Desktop 2.6.4 jumps instantly. Very old turns may need a second click while the app loads earlier messages. The plugin reads history from your current OpenCode server and stores only visibility, width and spacing. It makes no third-party requests. To uninstall, remove the local plugin directory or run `opencode plugin remove` with the original package specifier.

## Development

The desktop host loads TypeScript directly. For local checks with Node.js 22.18+ and npm, run the following in a source checkout.

```sh
npm install --ignore-scripts
npm run typecheck
npm test
npm pack --dry-run
```

[Report an issue](https://github.com/young-957/opencode-message-outline/issues) · [OpenCode GUI API](https://opencode.ai/docs/build/plugins/gui/) · [Plugin installation](https://opencode.ai/docs/plugins/) · [MIT License](./LICENSE)
