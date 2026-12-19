const { contextBridge, ipcRenderer } = require('electron');
const call = (name, ...args) => ipcRenderer.invoke(name, ...args);
contextBridge.exposeInMainWorld('desktop', {
  pasteText: () => call('clipboard:paste'),
  quickReady: () => call('quick:ready'),
  toggleQuick: () => call('quick:toggle'),
  hideQuick: (manual = true) => call('quick:hide', manual),
  insertTarget: (id, pid, text, immediate) => call('target:insert', id, pid, text, immediate),
  focusTarget: (id, pid) => call('target:focus', id, pid),
  showHint: (id, pid, label) => call('hint:show', id, pid, label),
  hideHint: () => call('hint:hide'),
  snapshot: (id,pid) => call('windows:snapshot',id,pid),
  refine: text => call('task:refine', text),
  saveText: text => call('files:save-text',text),
  windows: () => call('windows:list'),
  openMemory: url => call('memory:open', url),
  askMemory: (url, prompt) => call('memory:ask', url, prompt),
  journal: () => call('journal:list'), clearJournal: () => call('journal:clear'),
  checkConnections: () => call('connections:check'), cancelTask: () => call('task:cancel'),
  settings: () => call('settings:get'), saveSettings: value => call('settings:save', value),
  chooseFiles: () => call('files:choose'), addArtifact: id => call('files:add-artifact', id), clearFiles: () => call('files:clear'),
  threads: search => call('codex:list', search), readThread: id => call('codex:read', id),
  openChat: url => call('chat:open', url), sendChat: text => call('chat:send', text),
  waitChat: () => call('chat:wait'), stopChat: () => call('chat:stop'),
  sendCodex: text => call('codex:send', text),
  transcribe: bytes => call('voice:transcribe', bytes), runTask: (text, image) => call('task:run', text, image),
  mobile: () => call('url:mobile'),
  docs: () => call('url:docs'), onActivity: callback => ipcRenderer.on('activity', (_, event) => callback(event))
});
