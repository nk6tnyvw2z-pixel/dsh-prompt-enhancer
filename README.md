# Prompt Enhancer Button / 提示词增强按钮

[中文](#中文) · [English](#english)

A [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) plugin that adds an **Enhance prompt** button below the chat input box. One click turns the plain text you typed into a structured, professional prompt — similar to WorkBuddy's prompt enhancement.

一个 [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) 插件：在对话输入框下方增加一个「✨ 增强提示词」按钮。点一下就把你写的大白话改写成结构化的专业提示词，类似 WorkBuddy 的提示词增强功能。

![Feature](docs/preview.svg)

## 中文

### 它做什么

1. 在输入框里用大白话写下你的需求，比如「帮我写个登录页面」。
2. 点输入框下方的「✨ 增强提示词」按钮。
3. 插件调用你**当前会话选中的 AI 模型**，把原文改写成包含以下部分的结构化提示词（生成过程会实时显示在预览窗口里）：
   - **角色**：给模型一个贴合任务的专家身份
   - **背景与目标**：说清楚你真正想达成的目标
   - **任务**：完整、准确地重述你的需求
   - **要求**：具体、可执行的分条要求
   - **输出格式**：希望的答复结构
   - **约束**：语言、语气、不编造事实等护栏
4. 看一眼预览，满意就点「应用增强结果」，再改改然后发送；不满意直接点「放弃」。

### 特点

- **先预览再替换**：增强结果先出现在预览窗口，点「应用增强结果」才写回输入框，不会悄悄改掉你写的东西。
- **边生成边显示**：模型一边写，预览窗口一边更新，不用干等。
- **增强程度可选**：设置里可以选「自动 / 简洁 / 标准 / 详细」，简单需求短一点，复杂需求写完整。
- **快捷键**：输入框里按 `Ctrl+Shift+E`（Mac 为 `Cmd+Shift+E`）也能增强。
- **保护特殊内容**：`@文件`、`/命令` 这类输入会先保护起来，不会被模型改写或丢掉。
- **保留原文格式**：你写的换行、分点、引号都会完整送给 AI；增强后的提示词仍按结构化格式输出。
- **输出长度自动调整**：简单需求短一些，复杂需求给足空间；达到上限会提示「可能被截断」。
- **不覆盖你的新输入**：增强期间或预览时你继续打字，应用前会提醒输入已变化，由你决定是否替换。
- **可撤销**：增强后 20 秒内可点「撤销」找回原文。
- **可取消**：增强进行中点「取消」即可停止，不再消耗 token。
- **可配置**：齿轮按钮打开设置，可改提示词模板、增强程度、推理档位、超时和输出上限。
- **新会话页也有**：输入框下方同一个位置，只显示一次。
- **中英文界面**：跟随 DSH 的语言设置，切换后按钮和设置窗口立即更新，无需刷新。

### 安装

在 DSH 的 **插件** 页 → **添加插件**，输入 `dsh-prompt-enhancer-nk`，安装并启用；然后**完全退出 DSH 再打开**（托盘图标右键退出，不是关窗口），刷新后即可在输入框下方看到按钮。

命令行方式：

```sh
dsh plugin add dsh-prompt-enhancer-nk
```

### 使用前注意

- 需要先在对话里**选中一个模型**：增强本身要调用 AI，得有模型干活。
- 增强会消耗少量 token，量很小。
- 生成的提示词质量和你选的模型有关。

## English

### What it does

1. Type your request in plain text in the input box, e.g. "build me a login page".
2. Click the **✨ Enhance prompt** button below the input box.
3. The plugin asks the **AI model selected in the current session** to rewrite your text into a structured prompt with role, context & goal, task, requirements, output format and constraints, streaming it into a preview window.
4. Review the preview, click **Apply result**, edit if you like, then send; click **Discard** if you do not want it.

### Features

- Preview first: the result appears in a preview window and only replaces your text when you click Apply.
- Streaming preview: text appears as the model writes it, so you do not wait on a blank screen.
- Strength presets: Auto, Concise, Standard and Detailed in Settings.
- Keyboard shortcut: `Ctrl+Shift+E` (`Cmd+Shift+E` on Mac) in the input box.
- Protects special content: `@file` and `/command` tokens are preserved through the rewrite.
- Sends your full original formatting: line breaks, bullet points and quotes reach the model intact; the enhanced prompt is still structured.
- Output length adapts to your input; a truncation warning is shown if the limit is hit.
- Never overwrites text you typed while enhancing — if your input changed, the preview warns you before applying.
- Undo within 20 seconds.
- Cancel an in-progress enhancement to stop token usage.
- Settings dialog: template, strength, reasoning effort, timeout and max output.
- Also available on the new-session page, in one place only.
- English and Chinese UI following DSH's language setting; the button and settings dialog switch immediately without a refresh.

### Install

In DSH's **Plugins** page → **Add plugin**, enter `dsh-prompt-enhancer-nk`, install and enable; then **fully quit and reopen DSH** (exit from the tray icon, not just closing the window).

Command line:

```sh
dsh plugin add dsh-prompt-enhancer-nk
```

### Before you use

- Select a model in the conversation first — enhancement calls an AI model.
- Enhancement uses a small number of tokens.
- Output quality depends on the model you pick.

## License

MIT
