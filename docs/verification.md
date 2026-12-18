# Verification

Initial desktop prototype.

- Python core checks passed on macOS Python 3.13 and Linux ARM64 Python 3.12. The read-only AX/AT-SPI adapters were exercised on isolated AppKit and GTK fixtures.
- On macOS, Electron native UI smoke exercised navigation and the actual Codex App Server thread listing. Real local inference produced an answer to a short arithmetic task. A typed Codex/ChatGPT handoff request navigated to the handoff workflow.
- A synthetic Web Audio stream through the app recorder and PCM encoding reached a real local Qwen3-ASR model and returned the expected English phrase. Physical microphone use remains to be checked by the user.
- A browser integration test intercepted a synthetic ChatGPT-like page, attached a harmless test report, sent a review request, waited for a new assistant response and built the return prompt. This test does not use a ChatGPT account.
- Official Codex App Server read/list tested. Starting a real return turn is not included in automated verification.
- No user chat content, actual recordings, credentials, model weights, or local paths are shipped. Model servers and browser login are user-provided.
- Unpacked Electron build succeeded for Apple Silicon macOS and Linux ARM64. The Linux artifact opened a visible window inside an isolated Linux VM/Xvfb session with Chromium's sandbox enabled after setting the unpacked sandbox helper's expected permissions in that VM. Linux tray integration and actual microphone remain unverified; native Wayland integration is separate work.
