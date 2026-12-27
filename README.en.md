# DSH Inline Suggest

[简体中文](README.md) · v1.0.0 · DeepSeek Harness 0.4.0-rc.1

Preview the next user message or finish a draft with faint inline text. Press **Tab** to insert the visible suggestion or **Esc** to dismiss it. The draft stays editable. Accepting a suggestion never sends a message.

## Installation

1. In the DSH desktop app, open Plugins, add a third-party plugin and paste `https://github.com/linanbuan/dsh-inline-suggest`.
2. Restart if prompted. Open Settings → 输入建议, select a model and reasoning effort, enable the switch and save. Skip installation if a local copy is already linked.

Suggestions are off by default. The model is independent of the chat model. The effort list follows the selected provider. DSH supplies a session ID for providers such as OpenCode Go.

## How it works

- An optional prediction starts when the visible conversation finishes a reply. Disable it to get completions only while drafting.
- The default typing delay is 350 ms. Text appears progressively. Matching prefixes reuse the remaining suggestion.
- The plugin pauses during IME composition, active replies, command menus and editing away from the end of a draft. It skips drafts with references or attachments. The settings page shows the last request error.

## Privacy and cost

When enabled, the selected provider receives your draft and up to six recent user and assistant text excerpts, each limited to the last 700 characters. Drafts over 1,200 characters are skipped. The plugin stores preferences only. Provider retention rules still apply. Disable suggestions for sensitive conversations.

Requests may cost money even when canceled. A shorter delay can increase request volume.

## Development

Run `npm test` for offline tests with a mock model. The npm private flag prevents accidental publishing to npm. GitHub installation remains available.
