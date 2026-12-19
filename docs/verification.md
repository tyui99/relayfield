# Verification

## Relayfield v0.2 (macOS)

- Eight focused Node tests passed, including metadata-only persistence, interrupted task reload, clearing completed records, local endpoint discovery and abort.
- Electron window smoke passed for the workspace, handoff, settings and activity views. The actual Codex App Server returned its thread list. Screenshots were captured before any private thread selection.
- A real local Qwen3-VL-2B-Instruct (4-bit, MLX) answered a short arithmetic prompt. Its result showed measured completion time and was recorded in the task journal. A separate typed handoff request reached the handoff form.
- Explicit selection of a generated red PNG through the Electron composer reached the real local Qwen3-VL model and returned `Red`. The activity journal recorded a vision task. This smoke case checks integration, without measuring general visual understanding accuracy.
- Synthetic Web Audio was transcribed by a real local Qwen3-ASR-0.6B server and returned the expected phrase in the composer. No physical microphone was used.
- Isolated Chrome integration passed for a synthetic attachment and new reply. Live ChatGPT upload and Codex return remain unverified.
- Unsigned Apple Silicon app build and packed window launch passed, including connection to the actual local model service. Linux v0.2 deployment and physical microphone input have yet to be verified.

The local model cancellation check verifies the client-side request abort. Compute cancellation depends on the model server.

## Initial desktop prototype

- Python core checks passed on macOS Python 3.13 and Linux ARM64 Python 3.12. The read-only AX/AT-SPI adapters were exercised on isolated AppKit and GTK fixtures.
- On macOS, Electron native UI smoke exercised navigation and the actual Codex App Server thread listing. Real local inference produced an answer to a short arithmetic task. A typed Codex/ChatGPT handoff request navigated to the handoff workflow.
- A synthetic Web Audio stream through the app recorder and PCM encoding reached a real local Qwen3-ASR model and returned the expected English phrase. Physical microphone use remains to be checked by the user.
- A browser integration test intercepted a synthetic ChatGPT-like page, attached a harmless test report, sent a review request, waited for a new assistant response and built the return prompt. This test does not use a ChatGPT account.
- Official Codex App Server read/list tested. Starting a real return turn is not included in automated verification.
- No user chat content, actual recordings, credentials, model weights, or local paths are shipped. Model servers and browser login are user-provided.
- Unpacked Electron build succeeded for Apple Silicon macOS and Linux ARM64. The Linux artifact opened a visible window inside an isolated Linux VM/Xvfb session with Chromium's sandbox enabled after setting the unpacked sandbox helper's expected permissions in that VM. Linux tray integration and actual microphone remain unverified; native Wayland integration is separate work.
