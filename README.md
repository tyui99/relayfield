<div align="center">

<img src="desktop/assets/icon.png" width="76" alt="Relayfield icon">

# Relayfield

[Pair devices](https://tyui99.github.io/relayfield/) · Same Wi-Fi, two browsers. Exchange invitations privately and compare the six digits before sharing text, tasks, files (16 MiB) or a screen where supported. View only. No relay or unattended access.

**A local-first desktop assistant for macOS and Linux.**

Speak, type or paste a screenshot. Rewrite, translate or extract tasks with a local model. Save your own instructions for next time.

[![Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3b7467?style=flat-square)](LICENSE)
[![macOS](https://img.shields.io/badge/macOS-Apple_Silicon-34495f?style=flat-square&logo=apple&logoColor=white)](#quick-start)
[![Linux](https://img.shields.io/badge/Linux-ARM64-34495f?style=flat-square&logo=linux&logoColor=white)](#quick-start)
[![Preview](https://img.shields.io/badge/status-research_preview-516b83?style=flat-square)](docs/verification.md)

[Quick start](#quick-start) · [Workflow](#codex--chatgpt) · [Verification](docs/verification.md) · [中文](README.zh-CN.md)

<img src="docs/images/banner.svg" alt="Relayfield animated project banner" width="100%">

</div>

<img src="docs/images/workspace.png" alt="Relayfield macOS workspace" width="100%">

## Paper lab · macOS

Show page 4 of Attention Is All You Need with the Scaled Dot-Product Attention heading visible. Choose 选择窗口 → 整页论文 → 确认绑定. Press ⌘⇧Y, request an interactive diagram in Mandarin, then click the mic to stop. Screen recording and microphone permissions are required. Keep only the paper visible in the selected window.

Paper mode is read-only. The heading selects a built-in interactive attention example with adjustable scores, dimension, scaling, PNG export and optional local Glimiboo cards. Other passages support editable steps via a local model, without automatic simulation.

## Creative drafts

Choose 创作 in the workbench. Separate steps with newlines or → to export a PNG locally. Study, code, illustration, storyboard and music templates prepare editable outlines, not rendered media.

Creating cards requires a trusted [Glimiboo](https://github.com/tyui99/Glimiboo) server on 127.0.0.1:8780. Run `python -m uvicorn server.public_app:app --host 127.0.0.1 --port 8780` in its environment. Only the reviewed text and card titles are handed off when you create the cards. The isolated Studio session is temporary. Save important content separately.

## What you can do

| Capability | Current version |
| --- | --- |
| **Voice or text** | Record a short utterance with a local ASR endpoint, edit the transcript, and send a task to a local model. |
| **Local image analysis** | Choose a PNG/JPG image and ask a compatible local vision model about it. |
| **Task activity** | Check local API connectivity, view timings and persisted task statuses, and stop waiting for a local model response. |
| **Cross-chat workflows** | Choose a Codex thread and artifacts, send them to a specific ChatGPT chat, and review its reply before returning a prompt. |
| **Menu bar / tray** | Launch the workspace with a global shortcut and keep it available from the system tray. |
| **Native state observation** | Read selected window controls via macOS Accessibility and Linux AT-SPI. |
| **Adaptive computation** | Experiment with task progress, state revisits and local/remote model selection using the Python research core. |

<img src="docs/images/handoff.png" alt="Actual Codex and ChatGPT handoff interface" width="100%">


## Quick start

Requirements: Node.js 22 or newer, Google Chrome for the ChatGPT handoff, and an authenticated Codex CLI for Codex integration. Local model providers are optional and configured in the app.

```sh
cd desktop
npm ci
npm start
```

On macOS, select a visible window to preview a temporary local capture. Mark the chat and input in green and a unique static heading in gold. The heading is a pixel check, not a conversation ID. Identical headings can collide and animation can cause rejection. Verify the target before filling an empty text field. Relayfield does not press Send.

Press Cmd+Shift+Y to start or stop dictation. Saying 当前窗口 or 当前聊天 requests local OCR of the bound region. Folder suggestions match names in the selected directory only, shared across tabs for this session. Select a suggestion to read its text.

Use @ to insert a file, Enter to submit and Shift+Enter for a new line. Save a local result as a new Markdown or text file, or edit the text for Codex review. Confirming sends the preview text to the configured Codex service. No original files or images are automatically attached. Check the text for sensitive details first.

 Memory can ask a selected ChatGPT conversation for preferences after you verify the prompt. This sends the question without attachments. Review the reply and save selected excerpts manually. This does not enumerate account memories.

## Task tabs and local memory

Use + to open a draft and Ctrl+Tab to switch while typing. Manage lets you pin a name and an editable Tab hint. Drafts, images and results live in the current session. Quick input hides after 20 seconds of inactivity when idle.

Memory imports selected Markdown or text files and excerpts from the selected Codex reply. Review before saving. Type `/keyword` to find a saved excerpt and Tab to insert it. Snapshots and pinned hints are stored in local browser storage as plain text. They are shared across tabs, stay until deleted and do not sync with source changes.

Open quick input with Ctrl/Command + Shift + J. Enable right-edge wake in the tray and hide the window. Hover near the middle of the right edge, then click to focus. Local ranking remembers up to 12 recently chosen command names. Clear or disable it in Settings.

Paste text or finish dictating to see editing suggestions. Type `/` for saved instructions and clipboard actions, or `@` for a file picker. Use ↑/↓ to select, Tab to accept and Esc to dismiss. UTF-8 text files up to 48,000 bytes are inserted into the draft. File handoffs require a separate confirmation.

The app provides a system-tray/menu-bar icon, a main window, and the global shortcut Ctrl/Command + Shift + Space. Close the window to keep the tray available; use Quit to exit.

Build an unpacked app with `npm run package:mac` on macOS or `npm run package:linux` on Linux. Source builds are intended for development. This release does not include a signed installer.

### Text and voice

Paste or drop a single image into the composer. To save a shortcut, type the reusable instruction and select **＋ 存为快捷指令**. Review the template before saving. Clicking its name immediately runs it with the current text and image.

The workspace accepts text. Use Settings to configure an OpenAI-compatible local chat endpoint. If a model name is omitted, the first model from the service's model list is used. The microphone records a short utterance, sends 16 kHz mono PCM WAV (or the browser's actual configured sample rate) to the local transcription endpoint, and inserts the returned text for editing. It requires OS microphone permission and a compatible running ASR service. Local inference endpoints are restricted to loopback hosts. A remote model can be exposed on a loopback endpoint through an authorized transport, such as SSH forwarding.

The image button accepts an explicitly selected PNG or JPG (up to 8 MB), with a local thumbnail. Images are resized to a maximum side length of 1600 pixels and sent to the configured loopback chat endpoint using the OpenAI `image_url` message format. Use a vision-capable model.

### Codex ↔ ChatGPT

1. Read the official Codex App Server thread list. Pick a thread, inspect its last reply and choose only the intended artifacts (linked files inside the thread's working directory or an explicit file selection).
2. Paste the exact ChatGPT conversation URL and open it. Sign in normally in the dedicated browser profile, if needed.
3. Enter the requested review prompt, optionally using the research, code review or paper feedback templates. Review the target and attachment names, then confirm upload/send. The app uses the website's normal file control and waits for a new assistant reply.
4. Inspect the returned text and edit the follow-up prompt. Confirm to start a new turn in the original selected Codex thread. Active threads are rejected.

The ChatGPT page adapter is experimental and may need an update when the website changes. It uses a visible browser, does not bypass sign-in, and does not claim to expose a public ChatGPT conversation API. It tracks the selected thread and conversation, uses temporary file snapshots, and does not automatically run the returned prompt. An uploading or sending error may leave a draft in the browser. Check the conversation before retrying.

Task history stores task kind, status and timestamps locally. The v0.2 preview adds model endpoint checks, completion timing, task templates and cancellation of the HTTP wait. Server-side cancellation depends on the serving implementation.

The initial release validates the browser handoff using an isolated synthetic page, and validates read access through the actual Codex App Server. A live authenticated ChatGPT handoff and real Codex return turn require your selection and authorization and have not been exercised in the release test.

```mermaid
flowchart LR
    A["Codex thread"] --> B["Select artifacts"]
    B --> C["ChatGPT conversation"]
    C --> D["Wait for new reply"]
    D --> E["Review follow-up prompt"]
    E --> A
```

## Project layout

```text
adaptive_desktop/   Python progress core, intent, AX / AT-SPI observation
desktop/            Electron UI, tray, audio, Codex / browser integration
tests/              Core checks and isolated native fixtures
docs/               UI screenshots and verification
```

## Research direction

Measure task success, invalid and repeated actions, remote model invocations, end-to-end latency, and quality-cost trade-offs using held-out tasks. Optimize task progress and adaptive specialist use. Keep the observations provided to a decision policy separate from external benchmark scoring.

The intended research contribution joins state-grounded progress detection with visual context reduction, local/remote expert routing and bounded action execution. Quality parity and the target of 70% fewer large-model calls at 2x speed are open validation goals.

## Architecture

```text
platform observation (macOS AX / Linux AT-SPI + screen)
        ↓
task state + observable progress
        ↓
semantic action selection / adaptive model routing
        ↓
authorized platform execution + feedback
```

The Python core currently handles observation, progress and exact selection. Authorized execution and adaptive model routing are integration targets.

## Related open-source projects

- [BrowserGym](https://github.com/ServiceNow/BrowserGym) — visible observations, action feedback and independent task validation.
- [WorkArena](https://github.com/ServiceNow/WorkArena) — enterprise workflow evaluation.
- [MiniWoB++](https://github.com/Farama-Foundation/miniwob-plusplus) — original seeded browser tasks and rewards.
- [SGLang-Omni](https://github.com/sgl-project/sglang-omni) — real-time voice and desktop control.
- [dmlx](https://github.com/zouyee/dmlx) — native Metal inference, streaming audio and cancellation.
- [Freefall](https://github.com/walidboulanouar/freefall) — voice and screen client.
- [agent-desktop](https://github.com/vercel-labs/agent-desktop) — cross-platform desktop tools.

These are independent projects. No third-party source is vendored here.

## Run the core tests

```sh
python -m pytest -q
```

## Observe a native window

Install the platform accessibility bindings in your own environment (PyObjC ApplicationServices on macOS or PyGObject + AT-SPI on Linux). Then run:

```sh
python -m adaptive_desktop --pid 1234 --title "Exact window title"
```

The adapter returns named enabled controls and checkbox/radio state. Pass `--goal` for the limited explicit checkbox selection parser. The command reads only the specified window and does not capture images or execute clicks. Title mismatch is rejected. Output can contain window labels, so keep it local unless you intend to share it. The GTK test uses an isolated Xvfb session, not a Wayland desktop.

For unpacked Linux distribution, the operating system must support the Electron Chromium sandbox. Install the helper with the expected ownership and permissions using the distribution's packaging process (or use its supported user-namespace sandbox). Do not disable the sandbox in production.

## License

[Apache 2.0](LICENSE). Contributions, reproduction notes and bug reports are welcome.
