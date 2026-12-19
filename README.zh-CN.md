<div align="center">

<img src="desktop/assets/icon.png" width="76" alt="Relayfield">

# Relayfield

[设备互传](https://tyui99.github.io/relayfield/) · 同一 Wi-Fi 下，两端浏览器私下交换邀请和回信，核对六位数字后互传文字、任务、文件（16 MiB 以内）。支持共享的浏览器可手动选窗口供对方观看。无公网中继或无人值守控制。

**面向 macOS 和 Linux 的本地优先桌面协作助手。**

说话、打字或粘贴截图，用本地模型润色、翻译、提取待办。常用指令可以保存在本机，换一份材料就能再次使用。

[![Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3b7467?style=flat-square)](LICENSE)
[![macOS](https://img.shields.io/badge/macOS-Apple_Silicon-34495f?style=flat-square&logo=apple&logoColor=white)](#快速开始)
[![Linux](https://img.shields.io/badge/Linux-ARM64-34495f?style=flat-square&logo=linux&logoColor=white)](#快速开始)
[![Preview](https://img.shields.io/badge/status-research_preview-516b83?style=flat-square)](docs/verification.md)

[快速开始](#快速开始) · [协作流程](#codex-与-chatgpt-协作) · [验证记录](docs/verification.md) · [English](README.md)

<img src="docs/images/banner.svg" width="100%" alt="Relayfield 动态项目封面">

</div>

<img src="docs/images/workspace.png" alt="Relayfield macOS workspace" width="100%">

## 读论文 · macOS

打开《Attention Is All You Need》第 4 页，使 Scaled Dot-Product Attention 标题可见。选择窗口 → 整页论文 → 确认绑定。按 ⌘⇧Y 说「根据当前论文画算法图，做一个可以调参数的交互演示」，点麦克风结束。需要屏幕录制和麦克风权限，请只展示论文页。

论文模式只读。该标题匹配本地教学模板，可调分数和维度、开关缩放、导出 PNG，也可主动保存到本机 Glimiboo。其他方法段落可用本地模型提取可编辑步骤，暂不自动生成仿真。

## 创作与学习

在工作台点击「创作」，选择草稿或模型结果。流程图用换行或箭头分步，例如“录音 → 识别 → 核对 → 回填”。保存 PNG 不需要启动服务。学习、代码、插画、分镜和音乐模式提供可编辑的提纲，并不生成音视频。

「创建可编辑卡片」需要在本机运行可信的 [Glimiboo](https://github.com/tyui99/Glimiboo) 服务（在其环境中执行 `python -m uvicorn server.public_app:app --host 127.0.0.1 --port 8780`）。只在点击后提交预览中的文字与卡片标题。Studio 会话与常用浏览器隔离，重启后可能丢失，请另存重要内容。

macOS 可根据辅助功能暴露的输入框位置预选聊天区域，仍需检查范围并圈选会话标题。任务提示优先于来源名与应用同名的本机摘录。空白草稿按 Tab 接受建议，内容不会自动发出。

## 当前能力

- **文字和语音输入** — 接入本地语音识别与 OpenAI 兼容模型服务。
- **本地视觉分析** — 选择 PNG/JPG 截图与文字请求，使用支持 OpenAI 多模态接口的本地模型分析。
- **运行管理** — 检测模型 API、查看任务历史、耗时和状态，随时停止本地模型请求等待。
- **跨会话交接** — 从 Codex 选择输出文件，在指定 ChatGPT 会话中审查，等待回复并返回提示词。
- **桌面入口** — 菜单栏或系统托盘图标，以及全局快捷键。
- **窗口状态观察** — macOS Accessibility 和 Linux AT-SPI 的只读窗口控件观察。
- **研究核心** — 任务进展判断、状态循环检测和自适应计算实验。

## 快速开始

准备 Node.js 22 或更新版本。跨会话交接还需要 Google Chrome 和已经登录的 Codex CLI。

```sh
cd desktop
npm ci
npm start
```

macOS 在「选择会话」中点击一个窗口预览。绿框拖选聊天内容和输入框，金框圈出固定且唯一的会话名。只支持当前可见的会话。切换聊天后请重新绑定。预览会在本机临时截取所选窗口，识别仅使用绿框内的画面。标题像素变化将阻止读取或回填。相同标题、界面动画或焦点变化仍可能误判，回填前请检查目标。回填仅针对空白且可写的辅助功能文本控件，不按发送。

「关联文件夹」只匹配该目录下的文件名，点击候选才读取正文，关联在本次运行的任务间共享。按 ⌘⇧Y 开始语音，再按一次结束。指令中提到“当前窗口”或“当前聊天”会对已绑定区域做本机 OCR。也可点击「读取会话」后预览或转文字。输入 @ 引用文件，Enter 发送，Shift+Enter 换行。

本地结果可另存为新文件。点「交给 Codex」会打开可编辑预览，确认后将预览文字发送到 Codex 服务进行复核。不会自动附加图片或文件，但摘录可能包含隐私，请先核对。

打开「记忆 → 向 ChatGPT 询问工作偏好」，填写指定会话链接并核对问题，确认后只发送问题。回复可选段摘录，手动保存。回答取决于该会话可用的上下文，无法列出全部账户记忆。

## 任务标签与本地记忆

点 ＋ 新建任务，输入时用 Ctrl+Tab 切换。在「编辑标签」中固定标签名和灰色提示，空白输入框按 Tab 插入。草稿、图片和回复在当前进程中保留。小窗空闲 20 秒自动收起，录音、推理或编辑弹窗期间暂缓。

在「记忆」中选取项目 Markdown、文本文件或已选 Codex 会话的最新回复。核对摘录后保存，输入 `/关键词` 搜索，Tab 插入草稿。摘录和固定提示以明文保存在本机应用存储中，所有任务标签共享，直至手动删除。原文件更新后需要重新导入。

按 Ctrl/Command + Shift + J 打开小窗。也可以在托盘开启右侧边缘唤醒，关闭主窗口后将鼠标停在右边缘中点，点击预览后用 Tab 选指令。最近选用的 12 个指令名保存在本机，设置里可关闭或清除。

粘贴文字后，按 ↑↓ 选择润色、翻译或提取待办，Tab 把指令加入草稿，Esc 收起。输入 `/` 搜索常用指令、复制或粘贴，输入 `@` 选择文本、图片或交接附件。文本引用支持 48,000 字节以内的 UTF-8 文件，交接上传另行确认。

把常用要求写进输入框，点「存为快捷指令」，检查内容后命名保存。下次输入新材料，点指令名就会直接运行。模板保存在本机。

在设置中配置本地语音识别、语言模型的 API 地址。当前支持兼容 OpenAI API 的本地回环服务。

可用 Command/Ctrl + Shift + Space 唤醒工作台。关闭窗口后仍可通过托盘打开，退出应用请使用 Quit。

Apple Silicon 构建命令为 `npm run package:mac`，Linux 构建命令为 `npm run package:linux`。当前为开发者预览版，尚未提供签名安装包。

## Codex 与 ChatGPT 协作

<img src="docs/images/handoff.png" width="100%" alt="跨会话交接界面">

1. 读取 Codex 会话列表，选择需要继续的线程。
2. 查看线程输出并选择本次需要审查的附件。
3. 打开指定 ChatGPT 会话，在独立浏览器中完成登录和确认发送。可以用内置实验、代码及论文评审模板编辑请求。
4. 等待新回复，检查并编辑后续提示词，确认返回原 Codex 线程。

通过官方 Codex App Server 连接本地 CLI。ChatGPT 网页适配使用浏览器中的正常附件控件，网页更新可能影响兼容性。提交和回传需要确认，运行中的 Codex 线程会被拒绝。

## 研究方向

结合持续多模态观察、状态驱动的任务进展判断、视觉上下文压缩与自适应专家调用，探索低成本和可靠的桌面 Agent。

当前重点是使用公开 GUI benchmark 验证任务成功率、无效操作数、模型调用次数和端到端耗时。减少大模型调用 70%、提速 2 倍且维持任务质量是研究目标，仍待充分验证。

## 验证状态

macOS 原生窗口、真实本地模型、合成语音流到实际 ASR、Codex 会话读取，以及隔离浏览器中的附件交接已验证。Linux ARM64 已完成应用窗口启动和 AT-SPI 状态观察。实际 ChatGPT 账户完整交接、物理麦克风、Linux 托盘及 Wayland 控制需要继续实测。

v0.2 增加了任务记录、模型连接检测、任务模板和停止等待，Mac 已重新实测，新增能力包括本地视觉模型分析。Linux 新版界面及真实 ChatGPT 交接仍待复核。

详见 [验证记录](docs/verification.md)。

## 相关项目

[BrowserGym](https://github.com/ServiceNow/BrowserGym) · [MiniWoB++](https://github.com/Farama-Foundation/miniwob-plusplus) · [SGLang-Omni](https://github.com/sgl-project/sglang-omni) · [dmlx](https://github.com/zouyee/dmlx) · [Freefall](https://github.com/walidboulanouar/freefall)

这些独立项目为评测、推理和桌面交互提供了参考。

## 开源协议

[Apache 2.0](LICENSE)。欢迎贡献代码、复现实验和反馈问题。

### macOS 窗口填入与模型恢复

使用 Xcode Command Line Tools 构建 Mac 版。绑定窗口后，「填入窗口」会切换应用并尝试把结果写入焦点文本框的选区，可能替换选中文字。建议模式只对支持辅助功能的空白文本框生效。选择「建议 ⇥」核对提示，或在窗口选择器中为该任务开启手动收起后的提示。15 秒内聚焦目标后提示最多显示 5 秒。Tab 确认，其他普通按键取消。系统可能需要授权辅助功能；受保护输入框、网页自定义编辑器等可能不支持。

可在应用数据目录放置本机专用 runtime.json。顶层 asr、llm 分别包含 executable、model、cwd 三个绝对路径，分别适配 qwen3_asr_server 和 mlx_vlm.server。仅使用信任的本机可执行文件。默认端口在首次请求时启动，应用启动的服务空闲 10 分钟后释放。预先启动的服务由用户自行管理。
