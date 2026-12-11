# Prompt Enhancer Button / 提示词增强按钮

[中文](#中文) · [English](#english)

A [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) plugin that adds an **Enhance prompt** button below the chat input box. One click turns the plain text you typed into a structured, professional prompt — similar to WorkBuddy's prompt enhancement.

一个 [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) 插件：在对话输入框下方增加一个「✨ 增强提示词」按钮。点一下就把你写的大白话改写成结构化的专业提示词，类似 WorkBuddy 的提示词增强功能。

![Feature](docs/preview.svg)

## 中文

### 它做什么

1. 在输入框里用大白话写下你的需求，比如「帮我写个登录页面」。
2. 点输入框下方的「✨ 增强提示词」按钮。
3. 插件调用你**当前会话选中的 AI 模型**，把原文改写成包含以下部分的结构化提示词：
   - **角色**：给模型一个贴合任务的专家身份
   - **背景与目标**：说清楚你真正想达成的目标
   - **任务**：完整、准确地重述你的需求
   - **要求**：具体、可执行的分条要求
   - **输出格式**：希望的答复结构
   - **约束**：语言、语气、不编造事实等护栏
4. 增强结果自动填回输入框，你可以再改，然后发送。

### 特点

- **保留原文格式**：换行、分点、引号、以 `/` 开头的文字都原样保留，不会被压成一句话。
- **输出长度自动调整**：简单需求短一些，复杂需求给足空间；达到上限会提示「可能被截断」。
- **不覆盖你的新输入**：增强期间你继续打字，结果不会强行替换，而是出现「应用增强结果」等你确认。
- **可撤销**：增强后 20 秒内可点「撤销」找回原文。
- **可取消**：增强进行中点「取消」即可停止，不再消耗 token。
- **可配置**：齿轮按钮打开设置，可改提示词模板、推理档位、超时和输出上限。
- **新会话页也有**：输入框下方同一个位置，只显示一次。
- **中英文界面**：跟随 DSH 的语言设置。

### 安装

在 DSH 的 **插件** 页 → **添加插件**，输入 `dsh-prompt-enhancer`，安装并启用；然后**完全退出 DSH 再打开**（托盘图标右键退出，不是关窗口），刷新后即可在输入框下方看到按钮。

命令行方式：

```sh
dsh plugin add dsh-prompt-enhancer
```

### 使用前注意

- 需要先在对话里**选中一个模型**：增强本身要调用 AI，得有模型干活。
- 增强会消耗少量 token，量很小。
- 生成的提示词质量和你选的模型有关。

## English

### What it does

1. Type your request in plain text in the input box, e.g. "build me a login page".
2. Click the **✨ Enhance prompt** button below the input box.
3. The plugin asks the **AI model selected in the current session** to rewrite your text into a structured prompt with role, context & goal, task, requirements, output format and constraints.
4. The enhanced prompt fills back into the input box — edit it if you like, then send.

### Features

- Preserves your original formatting: line breaks, bullet points, quotes and text starting with `/` are kept exactly.
- Output length adapts to your input; a truncation warning is shown if the limit is hit.
- Never overwrites text you typed while enhancing — you get an "Apply result" button instead.
- Undo within 20 seconds.
- Cancel an in-progress enhancement to stop token usage.
- Settings dialog: template, reasoning effort, timeout and max output.
- Also available on the new-session page, in one place only.
- English and Chinese UI following DSH's language setting.

### Install

In DSH's **Plugins** page → **Add plugin**, enter `dsh-prompt-enhancer`, install and enable; then **fully quit and reopen DSH** (exit from the tray icon, not just closing the window).

Command line:

```sh
dsh plugin add dsh-prompt-enhancer
```

### Before you use

- Select a model in the conversation first — enhancement calls an AI model.
- Enhancement uses a small number of tokens.
- Output quality depends on the model you pick.

## License

MIT
