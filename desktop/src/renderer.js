const byId = id => document.getElementById(id);
const api = window.desktop;
let selected = null;
let opened = false;
let recording = null;
let handoffSource = null;
let visualFile = null;

function notify(message, error = false) {
  const item = byId('notification');
  item.hidden = false;
  item.textContent = message;
  item.classList.toggle('error', error);
  byId('footer-state').textContent = message.slice(0, 80);
}
function navigate(view) {
  if (view !== 'home' && document.body.classList.contains('compact')) api.toggleQuick();
  for (const section of document.querySelectorAll('.view')) section.classList.toggle('active', section.id === view);
  for (const button of document.querySelectorAll('.nav')) button.classList.toggle('selected', button.dataset.view === view);
  byId('section-title').textContent = { home: '工作台', handoff: '跨会话交接', activity: '任务记录', settings: '设置' }[view];
  if (view === 'activity') refreshJournal().catch(error => notify(error.message, true));
  scrollTo(0, 0);
}
async function run(button, fn) {
  button.disabled = true;
  try { await fn(); }
  catch(error) { notify(error.message, true); }
  finally { button.disabled = false; }
}
function check(result) {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
function log(text) {
  const row = document.createElement('div');
  const stamp = document.createElement('span');
  stamp.textContent = new Date().toLocaleTimeString();
  row.append(stamp, document.createTextNode(text));
  byId('timeline').prepend(row);
}
function setPhase(index) {
  document.querySelectorAll('.steps span').forEach((span, i) => span.classList.toggle('current', i === index));
}
for (const button of document.querySelectorAll('.nav')) button.addEventListener('click', () => navigate(button.dataset.view));
byId('quick-relay').onclick = () => { navigate('handoff'); if (byId('message').value.trim()) byId('review-prompt').value = byId('message').value; };
byId('services').onclick = () => navigate('settings');

byId('mobile').onclick = () => api.mobile();
byId('docs').onclick = () => api.docs();
const input = byId('message');
const composer = document.querySelector('.composer');
const wave = document.querySelector('.wave');
for (let i = 0; i < 45; i++) wave.append(document.createElement('i'));
if (!navigator.platform.includes('Mac')) {
  byId('shortcut-label').textContent = 'Ctrl ⇧ J';
  document.querySelector('.composer-shortcut').textContent = 'Ctrl Enter';
}

function execute(instruction = '') {
  if (busy()) return;
  return run(byId('send'), async () => {
    const text = input.value.trim();
    if (!text && !instruction && !visualFile) return input.focus();
    const prompt = [instruction, text].filter(Boolean).join('\n\n') || '描述这张图片。';
    await submit(prompt, !instruction);
  });
}
const reviewDialog = byId('review-text');
function showSource() {
  const revised = Boolean(currentTask.original);
  byId('answer-source').textContent = revised ? 'Codex 结果' : '本地结果';
  byId('undo-answer').hidden = !revised;
  byId('review').hidden = revised;
  renderTabs();
}
byId('review').onclick = () => {
  if (busy()) return;
  byId('outgoing').value = '请整理以下材料为简洁的 Markdown，核对数字和结论，缺失信息请注明。\n\n' + byId('local-answer').textContent;
  reviewDialog.showModal();
};
byId('stay-local').onclick = () => reviewDialog.close();
reviewDialog.onclose = () => { byId('outgoing').value = ''; };
byId('refine').onclick = () => {
  const text = byId('outgoing').value.trim();
  if (!text || text.length > 16000) return notify('请检查文字长度',true);
  reviewDialog.close();
  run(byId('send'), async () => {
    byId('cancel-local').hidden = false;
    notify('Codex 正在复核，原文仍可查看');
    try {
      const result = check(await api.refine(text));
      if (result.cancelled) return notify('已取消或超时，保留本地结果');
      currentTask.original = {text:byId('local-answer').textContent, metrics:byId('result-metrics').textContent};
      byId('local-answer').textContent = result.answer;
      byId('result-metrics').textContent = formatDuration(result.elapsedMs);
      showSource();
      notify('复核完成，可另存或恢复本地版');
    } finally { byId('cancel-local').hidden = true; }
  });
};
byId('undo-answer').onclick = () => {
  if (busy()) return;
  byId('local-answer').textContent = currentTask.original.text;
  byId('result-metrics').textContent = currentTask.original.metrics;
  delete currentTask.original;
  showSource();
};
byId('save-answer').onclick = event => run(event.currentTarget, async () => {
  if (check(await api.saveText(byId('local-answer').textContent))) notify('已创建文件');
});
byId('send').onclick = () => execute();
async function submit(text, allowHandoff) {
  if (allowHandoff && !visualFile && /codex/i.test(text) && /chatgpt|chat|交接|回传|搬运/i.test(text)) {
    byId('review-prompt').value = text; navigate('handoff');
    return notify('选择 Codex 来源、需要交付的文件和 ChatGPT 目标会话。');
  }
  notify('本地模型正在处理…');
  byId('cancel-local').hidden = false;
  byId('attach-visual').disabled = true; byId('clear-visual').disabled = true;
  // Keep the previous result available if generation fails.
  try {
    const resultKey = currentTask.window?.key;
    const image = visualFile ? await visualFile.arrayBuffer() : null;
    const result = check(await api.runTask(text, image));
    if (result.cancelled) return notify('已停止等待本地模型。');
    byId('local-answer').textContent = result.answer;
    byId('result-metrics').textContent = formatDuration(result.elapsedMs) + (result.tokens == null ? '' : ' · ' + result.tokens + ' tokens');
    byId('local-result').hidden = false;
    delete currentTask.original;
    currentTask.resultKey = resultKey;
    refreshTarget();
    showSource();
    notify('本地模型已回复');
    if (byId('home').classList.contains('active')) byId('local-result').scrollIntoView({block:'nearest'});
  } finally {
    byId('cancel-local').hidden = true;
    byId('attach-visual').disabled = false; byId('clear-visual').disabled = false;
  }
}
byId('attach-visual').onclick = () => byId('visual-file').click();
byId('visual-file').onchange = () => selectImage(byId('visual-file').files[0]);
input.addEventListener('paste', event => {
  if (event.clipboardData.files.length) {
    event.preventDefault();
    selectImage(event.clipboardData.files[0]);
  }
});
composer.addEventListener('dragover', event => event.preventDefault());
composer.addEventListener('drop', event => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  if (event.dataTransfer.files.length !== 1) return notify('一次请拖入一张图片。', true);
  selectImage(event.dataTransfer.files[0]);
});
function selectImage(file) {
  if (byId('send').disabled) return;
  if (!file) return;
  if (!['image/png','image/jpeg'].includes(file.type) || file.size > 8 * 1024 * 1024) return notify('请选择小于 8 MB 的 PNG 或 JPG。', true);
  visualFile = file;
  byId('read-screen').hidden = !file.ocr;
  const reader = new FileReader();
  reader.onload = () => { if (visualFile === file) byId('visual-preview').src = reader.result; };
  reader.readAsDataURL(file);
  byId('visual-name').textContent = file.name;
  byId('visual-selection').hidden = false;
};
const zoom = byId('zoom');
byId('visual-preview').onclick = () => {
  zoom.querySelector('img').src = byId('visual-preview').src;
  zoom.showModal();
};
zoom.querySelector('button').onclick = () => zoom.close();
zoom.onclose = () => zoom.querySelector('img').removeAttribute('src');
byId('read-screen').onclick = () => {
  if (busy() || !visualFile?.ocr) return;
  input.value += '\n【窗口识别 · 请核对】\n' + visualFile.ocr + '\n';
  byId('clear-visual').click();
  input.focus();
  input.setSelectionRange(input.value.length,input.value.length);
  detectPaper(input.value);
  notify('已转成可编辑文字，图片已移除。');
};
byId('clear-visual').onclick = () => {
  visualFile = null;
  byId('visual-file').value = '';
  byId('visual-preview').removeAttribute('src');
  byId('visual-selection').hidden = true;
};
byId('cancel-local').onclick = () => api.cancelTask();
byId('message').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
    if (event.isComposing || event.keyCode === 229) return;
    if (!menu.hidden && !event.ctrlKey && !event.metaKey && input.value.slice(0,input.selectionEnd).match(/[@＠/][^\s@＠/]*$/u)) {
      event.preventDefault();
      acceptChoice(cursor);
      return;
    }
    dismissMenu();
    event.preventDefault();
    if (!byId('send').disabled) byId('send').click();
  }
});
function copy(button, value) {
  return run(button, async () => {
    if (!value) return input.focus();
    await navigator.clipboard.writeText(value);
    notify('已复制');
  });
}
byId('copy-local').onclick = event => copy(event.currentTarget, byId('local-answer').textContent);
byId('copy-input').onclick = event => copy(event.currentTarget, input.value);
byId('reuse').onclick = () => {
  input.setRangeText(byId('local-answer').textContent, input.selectionStart, input.selectionEnd, 'end');
  input.focus();
};
const editor = byId('editor');
byId('save-action').onclick = () => {
  byId('instruction').value = input.value;
  editor.showModal();
};
byId('dismiss').onclick = () => editor.close();
for (const button of document.querySelectorAll('[data-action]')) {
  button.onclick = () => {
    if (!input.value.trim() && !visualFile) return notify('先输入内容或选择图片，再使用快捷操作。');
    rememberAction(button.textContent);
    execute(button.dataset.action);
  };
}
function displayActions(actions) {
  const list = byId('saved-actions');
  list.replaceChildren();
  for (const action of actions) {
    const group = document.createElement('div');
    const use = document.createElement('button');
    use.textContent = action.name;
    use.title = action.prompt;
    use.onclick = () => { rememberAction(action.name); execute(action.prompt); };
    const remove = document.createElement('button');
    remove.textContent = '×';
    remove.setAttribute('aria-label', '删除' + action.name);
    remove.onclick = () => {
      if (confirm('删除快捷指令「' + action.name + '」？')) saveActions(actions.filter(item => item !== action));
    };
    group.append(use, remove);
    list.append(group);
  }
}
function saveActions(actions) {
  localStorage.setItem('shortcuts', JSON.stringify(actions));
  displayActions(actions);
}
function readActions() {
  return JSON.parse(localStorage.getItem('shortcuts') || '[]');
}
displayActions(readActions());
byId('action-form').onsubmit = event => {
  event.preventDefault();
  const name = byId('action-name').value.trim();
  const prompt = byId('instruction').value.trim();
  if (!name || !prompt) return;
  const actions = readActions();
  if (actions.some(action => action.name === name)) return alert('这个名称已经使用，请换一个。');
  saveActions([...actions, {name, prompt}]);
  if (input.value.trim() === prompt) input.value = '';
  event.target.reset();
  editor.close();
  input.focus();
};
async function loadThreads() {
  const list = check(await api.threads(byId('thread-search').value));
  const select = byId('thread-select');
  select.replaceChildren(new Option('选择一个 Codex 会话', ''));
  for (const thread of list) select.append(new Option(thread.title + (thread.status === 'active' ? ' · 运行中' : ''), thread.id));
  byId('codex-status').textContent = '已连接';
  byId('codex-status').className = 'up';
  notify('已读取 ' + list.length + ' 个会话');
}
byId('load-threads').onclick = () => run(byId('load-threads'), loadThreads);
byId('find-thread').onclick = () => run(byId('find-thread'), loadThreads);
async function readThread(id) {
  if (!id) return;
  selected = check(await api.readThread(id.trim()));
  byId('codex-status').textContent = '已连接';
  byId('codex-status').className = 'up';
  byId('thread-title').textContent = selected.title + (selected.active ? ' · 当前有活动任务' : '');
  byId('thread-content').textContent = selected.latest || '没有可显示的助手回复';
  byId('thread-preview').hidden = false;
  byId('manual-thread').value = selected.id;
  const select = byId('artifact-select');
  select.replaceChildren(new Option('选择产物', ''));
  for (const item of selected.artifacts || []) select.append(new Option(item.name, item.id));
  byId('artifact-suggestions').hidden = !selected.artifacts?.length;
  log('选定 Codex 来源');
  setPhase(1);
}
byId('thread-select').onchange = () => run(byId('read-thread'), () => readThread(byId('thread-select').value));
byId('read-thread').onclick = () => run(byId('read-thread'), () => readThread(byId('manual-thread').value));
function showFiles(files) {
  const ul = byId('file-list'); ul.replaceChildren();
  if (!files.length) {
    const li = document.createElement('li'); li.className = 'empty'; li.textContent = '还没有附件'; ul.append(li);
  }
  for (const file of files) {
    const li = document.createElement('li');
    const size = document.createElement('small'); size.textContent = Math.ceil(file.size / 1024) + ' KB';
    li.append(document.createTextNode(file.name), size); ul.append(li);
  }
}
byId('choose-files').onclick = () => run(byId('choose-files'), async () => showFiles(check(await api.chooseFiles())));
byId('add-artifact').onclick = () => run(byId('add-artifact'), async () => {
  const item = byId('artifact-select').value;
  if (item) showFiles(check(await api.addArtifact(item)));
});
byId('clear-files').onclick = async () => showFiles(check(await api.clearFiles()));
byId('open-chat').onclick = () => run(byId('open-chat'), async () => {
  const value = check(await api.openChat(byId('chat-url').value.trim()));
  opened = true; handoffSource = null; byId('chat-url').value = value.target;
  byId('chat-status').textContent = '会话已打开';
  byId('send-chat').disabled = false;
  byId('wait-chat').disabled = true;
  byId('reply-panel').hidden = true;
  log('已打开指定会话，请确认浏览器登录状态');
  notify('请先在打开的浏览器确认已登录，并核对目标会话。');
});
byId('chat-url').oninput = () => { opened = false; byId('send-chat').disabled = true; byId('chat-status').textContent = '目标已修改'; };
const templates = {
  research: '请基于附件审查实验目标、对照条件、指标定义、结果与局限。指出证据不足和可能的竞争解释，最后给出可交给 Codex 执行的最小下一步实验。',
  code: '请审查附件中的实际代码和 Diff。优先找可复现的正确性问题、回归风险与验证缺口，注明文件位置和依据，最后给出精炼的修复与测试任务。',
  paper: '请审查附件中的论文内容与图表，核对论点、证据和表达是否一致。指出需要补充的分析与可复现的修改，保留作者原意。'
};
byId('prompt-template').onchange = () => {
  const template = templates[byId('prompt-template').value];
  if (template) {
    const prompt = byId('review-prompt');
    prompt.value = prompt.value.trim() ? prompt.value + '\n\n' + template : template;
  }
  byId('prompt-template').value = '';
};
function showReply(result) {
  byId('return-source').textContent = '回传目标：' + (handoffSource?.title || '原 Codex 会话');
  byId('chat-reply').textContent = result.reply;
  byId('relay').value = result.relay;
  byId('reply-panel').hidden = false;
  byId('chat-status').textContent = '已收到回复';
  byId('wait-chat').disabled = true;
  setPhase(2); log('已收到 ChatGPT 回复');
  notify('请检查并编辑返回 Codex 的提示词。');
}
async function waitOn(button, submit) {
  button.disabled = true; byId('stop-chat').disabled = false; byId('open-chat').disabled = true;
  byId('choose-files').disabled = true; byId('clear-files').disabled = true;
  for (const id of ['thread-select','read-thread','add-artifact','load-threads','find-thread','chat-url']) byId(id).disabled = true;
  try {
    const result = check(await submit());
    if (!result.cancelled) showReply(result);
    else if (result.submitted) {
      byId('wait-chat').disabled = false;
      byId('chat-status').textContent = '已暂停等待';
    } else if (result.reopen) {
      opened = false;
      byId('chat-status').textContent = '已停止，请检查浏览器草稿并重新打开';
      byId('send-chat').disabled = true;
    } else byId('send-chat').disabled = !opened;
  } catch(error) {
    notify(error.message, true);
    byId('wait-chat').disabled = false;
    byId('chat-status').textContent = '需检查会话';
  } finally {
    byId('stop-chat').disabled = true; byId('open-chat').disabled = false;
    byId('choose-files').disabled = false; byId('clear-files').disabled = false;
    for (const id of ['thread-select','read-thread','add-artifact','load-threads','find-thread','chat-url']) byId(id).disabled = false;
  }
}
byId('send-chat').onclick = () => {
  if (!opened) return notify('请先打开目标会话', true);
  if (!selected) return notify('请选择 Codex 来源会话', true);
  if (!byId('review-prompt').value.trim()) return notify('请输入交付请求', true);
  handoffSource = selected;
  waitOn(byId('send-chat'), () => api.sendChat(byId('review-prompt').value.trim()));
};
byId('wait-chat').onclick = () => waitOn(byId('wait-chat'), () => api.waitChat());
byId('stop-chat').onclick = async () => { await api.stopChat(); notify('已停止等待。'); };
byId('copy-relay').onclick = () => navigator.clipboard.writeText(byId('relay').value);
byId('send-codex').onclick = () => run(byId('send-codex'), async () => {
  if (!handoffSource) return notify('没有已完成的交接', true);
  const result = check(await api.sendCodex(byId('relay').value));
  if (!result.cancelled) { notify('已返回 Codex，等待执行。'); log('Codex 已接受新任务'); }
});
function formatDuration(ms) {
  if (ms == null) return '—';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}
async function checkConnections() {
  const result = check(await api.checkConnections());
  for (const key of ['llm', 'asr']) {
    const info = result[key];
    byId(key + '-status').textContent = info.available ? '已连接' : '未检测到';
    byId(key + '-status').className = info.available ? 'up' : 'down';
    byId(key + '-detail').textContent = info.available ? `${info.count} 个模型 · ${formatDuration(info.milliseconds)}` : '检查服务和设置';
  }
  byId('codex-status').textContent = result.codex.connected ? '已连接' : '待连接';
  byId('codex-status').className = result.codex.connected ? 'up' : '';
}
byId('check-services').onclick = () => run(byId('check-services'), checkConnections);
const kinds = { refine:'Codex 复核', local: '本地模型', vision: '视觉分析', voice: '语音转录', handoff: '发送并等待', wait: '继续等待', return: '返回 Codex' };
const statuses = { running: '运行中', succeeded: '完成', failed: '失败', cancelled: '已停止', interrupted: '已中断' };
async function refreshJournal() {
  const rows = check(await api.journal());
  byId('total-tasks').textContent = rows.length;
  byId('finished-tasks').textContent = rows.filter(row => row.status === 'succeeded').length;
  byId('active-tasks').textContent = rows.filter(row => row.status === 'running').length;
  const list = byId('journal-rows');
  list.replaceChildren();
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'journal-empty'; empty.textContent = '暂无运行记录。'; list.append(empty);
  }
  for (const row of rows) {
    const item = document.createElement('div'); item.className = 'journal-row';
    const kind = document.createElement('span'); kind.textContent = kinds[row.kind] || row.kind;
    const status = document.createElement('span'); status.textContent = statuses[row.status] || row.status;
    status.className = row.status === 'succeeded' ? 'success' : row.status === 'failed' ? 'failed' : '';
    const duration = document.createElement('small'); duration.textContent = formatDuration(row.endedAt == null ? null : row.endedAt - row.startedAt);
    const time = document.createElement('small'); time.textContent = new Date(row.startedAt).toLocaleString();
    item.append(kind, status, duration, time); list.append(item);
  }
}
byId('refresh-journal').onclick = () => run(byId('refresh-journal'), refreshJournal);
byId('clear-journal').onclick = () => run(byId('clear-journal'), async () => {
  check(await api.clearJournal()); await refreshJournal();
});
api.onActivity(event => {
  if (event.type === 'journal') refreshJournal().catch(error => notify(error.message, true));
  if (event.type === 'hide' && recording) stopRecording();
  if (event.type === 'submitted') { byId('chat-status').textContent = '等待回复…'; log(event.value); notify(event.value); }
});
const settingKeys = ['codex', 'asr', 'asrModel', 'llm', 'llmModel'];
api.settings().then(result => {
  const value = check(result);
  for (const key of settingKeys) byId(key).value = value[key];
  return checkConnections();
}).catch(error => notify(error.message, true));
byId('save-settings').onclick = () => run(byId('save-settings'), async () => {
  check(await api.saveSettings(Object.fromEntries(settingKeys.map(key => [key, byId(key).value.trim()]))));
  notify('设置已保存');
  await checkConnections();
});
function wav(chunks, sampleRate) {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const ascii = (offset, text) => [...text].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  ascii(0, 'RIFF'); view.setUint32(4, 36 + length * 2, true); ascii(8, 'WAVE');
  ascii(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  ascii(36, 'data'); view.setUint32(40, length * 2, true);
  let offset = 44;
  for (const chunk of chunks) for (const sample of chunk) {
    const value = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, value < 0 ? value * 32768 : value * 32767, true); offset += 2;
  }
  return buffer;
}
async function stopRecording() {
  const current = recording;
  if (!current) return;
  recording = null; clearTimeout(current.timer);
  current.stream.getTracks().forEach(track => track.stop());
  current.node.disconnect(); current.source.disconnect(); await current.context.close();
  byId('mic').classList.remove('recording'); byId('mic-label').textContent = '语音输入';
  byId('mic').disabled = true;
  try {
    notify('本地语音识别中…');
    const encoded = wav(current.chunks, current.rate);
    const text = check(await api.transcribe(encoded));
    if (!text) return notify('没有识别到语音，请重试。', true);
    byId('message').value += (byId('message').value ? '\n' : '') + text;
    notify('语音转录完成，可编辑后发送。');
    await prepareContext(text);
    if (byId('home').classList.contains('active')) {
      input.focus();
      dismissMenu();
    }
  } catch(error) { notify(error.message, true); }
  finally { byId('mic').disabled = false; }
}
byId('mic').onclick = async () => {
  if (recording) return stopRecording();
  let stream, context;
  byId('mic').disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
    context = new AudioContext({ sampleRate: 16000 });
    const source = context.createMediaStreamSource(stream);
    await context.resume();
    await context.audioWorklet.addModule('./recorder-worklet.js');
    const node = new AudioWorkletNode(context, 'adaptive-recorder');
    const chunks = [];
    node.port.onmessage = event => chunks.push(new Float32Array(event.data));
    source.connect(node); node.connect(context.destination);
    recording = { stream, context, source, node, chunks, rate: context.sampleRate, timer: setTimeout(stopRecording, 60000) };
    byId('mic').classList.add('recording'); byId('mic-label').textContent = '停止录音';
    notify('录音中，点击麦克风停止。');
  } catch(error) {
    stream?.getTracks().forEach(track => track.stop()); await context?.close();
    notify(error.message, true);
  } finally { byId('mic').disabled = false; }
};
window.addEventListener('beforeunload', () => recording?.stream.getTracks().forEach(track => track.stop()));
