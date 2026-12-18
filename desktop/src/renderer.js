const byId = id => document.getElementById(id);
const api = window.desktop;
let selected = null;
let opened = false;
let recording = null;

function notify(message, error = false) {
  const item = byId('notification');
  item.hidden = false;
  item.textContent = message;
  item.classList.toggle('error', error);
  byId('footer-state').textContent = message.slice(0, 80);
}
function navigate(view) {
  for (const section of document.querySelectorAll('.view')) section.classList.toggle('active', section.id === view);
  for (const button of document.querySelectorAll('.nav')) button.classList.toggle('selected', button.dataset.view === view);
  byId('section-title').textContent = { home: '工作台', handoff: '跨会话交接', settings: '设置' }[view];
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
byId('quick-local').onclick = () => byId('message').focus();
byId('docs').onclick = () => api.docs();
byId('send').onclick = () => run(byId('send'), async () => {
  const text = byId('message').value.trim();
  if (!text) return notify('请输入任务描述。', true);
  if (/codex/i.test(text) && /chatgpt|chat|交接|回传|搬运/i.test(text)) {
    byId('review-prompt').value = text; navigate('handoff');
    return notify('选择 Codex 来源、需要交付的文件和 ChatGPT 目标会话。');
  }
  notify('本地模型正在处理…');
  byId('local-answer').textContent = check(await api.runTask(text));
  byId('local-result').hidden = false;
  notify('本地模型已回复');
});
byId('copy-local').onclick = () => navigator.clipboard.writeText(byId('local-answer').textContent);
async function loadThreads() {
  const list = check(await api.threads(byId('thread-search').value));
  const select = byId('thread-select');
  select.replaceChildren(new Option('选择一个 Codex 会话', ''));
  for (const thread of list) select.append(new Option(thread.title + (thread.status === 'active' ? ' · 运行中' : ''), thread.id));
  notify('已读取 ' + list.length + ' 个会话');
}
byId('load-threads').onclick = () => run(byId('load-threads'), loadThreads);
byId('find-thread').onclick = () => run(byId('find-thread'), loadThreads);
async function readThread(id) {
  if (!id) return;
  selected = check(await api.readThread(id.trim()));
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
  opened = true; byId('chat-url').value = value.target;
  byId('chat-status').textContent = '会话已打开';
  byId('send-chat').disabled = false;
  byId('wait-chat').disabled = true;
  byId('reply-panel').hidden = true;
  log('已打开指定会话，请确认浏览器登录状态');
  notify('请先在打开的浏览器确认已登录，并核对目标会话。');
});
byId('chat-url').oninput = () => { opened = false; byId('send-chat').disabled = true; byId('chat-status').textContent = '目标已修改'; };
function showReply(result) {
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
  try {
    const result = check(await submit());
    if (!result.cancelled) showReply(result);
    else byId('send-chat').disabled = !opened;
  } catch(error) {
    notify(error.message, true);
    byId('wait-chat').disabled = false;
    byId('chat-status').textContent = '需检查会话';
  } finally {
    byId('stop-chat').disabled = true; byId('open-chat').disabled = false;
    byId('choose-files').disabled = false; byId('clear-files').disabled = false;
  }
}
byId('send-chat').onclick = () => {
  if (!opened) return notify('请先打开目标会话', true);
  if (!selected) return notify('请选择 Codex 来源会话', true);
  if (!byId('review-prompt').value.trim()) return notify('请输入交付请求', true);
  waitOn(byId('send-chat'), () => api.sendChat(byId('review-prompt').value.trim()));
};
byId('wait-chat').onclick = () => waitOn(byId('wait-chat'), () => api.waitChat());
byId('stop-chat').onclick = async () => { await api.stopChat(); notify('已停止等待。'); };
byId('copy-relay').onclick = () => navigator.clipboard.writeText(byId('relay').value);
byId('send-codex').onclick = () => run(byId('send-codex'), async () => {
  if (!selected) return notify('请选择 Codex 来源会话', true);
  const result = check(await api.sendCodex(byId('relay').value));
  if (!result.cancelled) { notify('已返回 Codex，等待执行。'); log('Codex 已接受新任务'); }
});
api.onActivity(event => {
  if (event.type === 'hide' && recording) stopRecording();
  if (event.type === 'submitted') { byId('chat-status').textContent = '等待回复…'; log(event.value); notify(event.value); }
});
const settingKeys = ['codex', 'asr', 'asrModel', 'llm', 'llmModel'];
api.settings().then(result => {
  const value = check(result);
  for (const key of settingKeys) byId(key).value = value[key];
}).catch(error => notify(error.message, true));
byId('save-settings').onclick = () => run(byId('save-settings'), async () => {
  check(await api.saveSettings(Object.fromEntries(settingKeys.map(key => [key, byId(key).value.trim()]))));
  notify('设置已保存');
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
