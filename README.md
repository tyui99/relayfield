# Adaptive Desktop

A local-first research core for desktop agents that adapt computation to task progress. The intended hosts are macOS and Linux, with local MLX or dmlx serving on Apple Silicon and OpenAI-compatible services on Linux, including Hygon DCU.

This early prototype contains the model-independent state tracker, a conservative explicit selection planner, and read-only AX/AT-SPI observation adapters. The tracker distinguishes observable change, no change, revisited state, and progress or regression when a goal-derived remaining count is available. It returns unknown on the first observation. It stores attempted state/action pairs for bounded sandbox experiments. Native desktop actions require a separately authorized platform adapter.

## Current status

- Portable Python core. No third-party runtime dependencies. Three core checks passed on Apple Silicon macOS (Python 3.13) and a Linux aarch64 VM (Python 3.12).
- Called by a local MiniWoB++ experiment with actual Mac and K500 models.
- Native macOS cycle feedback tested separately in [SGLive PR #5414](https://github.com/sgl-project/sglang-omni/pull/5414).
- Read-only native observation verified against a synthetic AppKit window on macOS and an isolated GTK/Xvfb window on Linux. Wayland capture/control, audio streaming, interruption and online inference adapters remain integration work.

## Research goals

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

## References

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
