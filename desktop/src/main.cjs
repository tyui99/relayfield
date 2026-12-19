const { clipboard, app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, session, shell, globalShortcut } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { mkdirSync } = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { linkedArtifacts, chooseArtifact } = require('./artifacts.cjs');
const { chromium } = require('playwright-core');
const { CodexSession } = require('./codex.cjs');
const { conversationUrl, inspectFiles, relayPrompt, ChatHandoff } = require('./handoff.cjs');
const { endpoint, transcribe } = require('./audio.cjs');
const { TaskJournal } = require('./journal.cjs');
const { probe, complete } = require('./models.cjs');

const ROOT = path.join(__dirname, '..');
let window, tray, quitting = false, codex, browser, handoff, waitAbort;
let files = [], selectedThread = null, threadArtifacts = [];
let settings = { codex: 'codex', asr: 'http://127.0.0.1:38902/v1', asrModel: 'Qwen/Qwen3-ASR-0.6B',
  llm: 'http://127.0.0.1:38903/v1', llmModel: '' };
let eventSerial = 0;
let handoffBusy = false;
let reply = '', returnThreadId = null;
let codexInitializing = null;
let journal, localAbort;
app.setName('Relayfield');
const dataPath = app.commandLine.getSwitchValue('user-data-dir') || path.join(app.getPath('appData'), 'adaptive-desktop-ui');
mkdirSync(dataPath, { recursive: true, mode: 0o700 });
app.setPath('userData', dataPath);
if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.on('second-instance', showWindow);
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');

function emit(type, value) {
  if (window && !window.isDestroyed()) window.webContents.send('activity', { id: ++eventSerial, type, value });
}
function showWindow() {
  if (!window || window.isDestroyed()) createWindow();
  window.show();
  window.focus();
}
function createWindow() {
  window = new BrowserWindow({
    width: 1240, height: 820, minWidth: 920, minHeight: 640,
    title: 'Relayfield', titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#101216',
    icon: path.join(ROOT, 'assets/icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true,
      sandbox: true, nodeIntegration: false, webSecurity: true
    }
  });
  window.loadFile(path.join(__dirname, 'index.html'));
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.on('ready-to-show', () => window.show());
  window.on('close', event => { if (!quitting) { event.preventDefault(); emit('hide', ''); window.hide(); } });
}
async function codexClient() {
  if (codexInitializing) return codexInitializing;
  if (!codex || codex.closed) {
    let executable = settings.codex;
    if (executable === 'codex') {
      for (const candidate of [path.join(os.homedir(),'.local/bin/codex'),path.join(os.homedir(),'.npm-global/bin/codex'),'/usr/local/bin/codex','/opt/homebrew/bin/codex']) {
        if (await fs.access(candidate).then(()=>true).catch(()=>false)) { executable=candidate; break; }
      }
    }
    codex = new CodexSession(executable);
    codexInitializing = codex.initialize().then(()=>codex).catch(error=>{
      codex?.close(); codex=null; throw error;
    }).finally(()=>{codexInitializing=null;});
    return codexInitializing;
  }
  return codex;
}
async function track(kind, operation, signal) {
  const id = await journal.start(kind);
  emit('journal', '');
  try {
    const result = await operation();
    await journal.finish(id, result?.cancelled ? 'cancelled' : 'succeeded');
    return result;
  } catch (error) {
    await journal.finish(id, signal?.aborted ? 'cancelled' : 'failed');
    throw error;
  } finally {
    emit('journal', '');
  }
}
async function confirm(title, detail, action) {
  const choice = await dialog.showMessageBox(window, {
    type: 'question', title, message: title, detail, buttons: ['Cancel', action], defaultId: 0, cancelId: 0
  });
  return choice.response === 1;
}
async function chatPage(target) {
  if (!browser || !browser.pages().length) {
    browser = await chromium.launchPersistentContext(path.join(app.getPath('userData'), 'chat-browser'), {
      channel: 'chrome', headless: false, viewport: { width: 1180, height: 800 }
    });
    browser.on('close', () => { browser = null; handoff = null; });
  }
  const page = browser.pages()[0];
  await page.goto(target, { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  return page;
}
function handle(name, handler) {
  ipcMain.handle(name, async (event, ...args) => {
    if (event.sender !== window.webContents) throw new Error('Invalid sender');
    try { return { ok: true, data: await handler(...args) }; }
    catch (error) { return { ok: false, error: error.message }; }
  });
}

app.whenReady().then(async () => {
  try { settings = { ...settings, ...JSON.parse(await fs.readFile(settingsPath(), 'utf8')) }; }
  catch {}
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(contents === window?.webContents && permission === 'media' &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio');
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
    contents === window?.webContents && permission === 'media' && details.mediaType === 'audio');
  journal = new TaskJournal(path.join(app.getPath('userData'), 'task-journal.json'));
  await journal.load();
  createWindow();
  const icon = nativeImage.createFromPath(path.join(ROOT, 'assets/tray.png'));
  if (process.platform === 'darwin') icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('Relayfield');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Relayfield', click: showWindow },
    { label: 'Stop waiting for ChatGPT', click: () => waitAbort?.abort() },
    { label: 'Stop waiting for local model', click: () => localAbort?.abort() },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', showWindow);
  globalShortcut.register('CommandOrControl+Shift+Space', showWindow);

  handle('clipboard:paste', () => clipboard.readText());
  handle('journal:list', () => journal.list());
  handle('journal:clear', async () => { await journal.clear(); return journal.list(); });
  handle('connections:check', async () => {
    const [asr, llm] = await Promise.all([probe(settings.asr), probe(settings.llm)]);
    return { asr, llm, codex: { connected: Boolean(codex && !codex.closed) }, time: Date.now() };
  });
  handle('task:cancel', () => { localAbort?.abort(); return true; });
  handle('settings:get', () => settings);
  handle('settings:save', async value => {
    for (const key of Object.keys(settings)) {
      if (typeof value[key] !== 'string' || value[key].length > 1000) throw new Error('Invalid setting: ' + key);
    }
    endpoint(value.asr, '/audio/transcriptions');
    endpoint(value.llm, '/chat/completions');
    if (value.codex !== settings.codex && codex) { codex.close(); codex = null; }
    settings = { ...value };
    await fs.writeFile(settingsPath(), JSON.stringify(settings, null, 2), { mode: 0o600 });
    return settings;
  });
  handle('files:choose', async () => {
    const selected = await dialog.showOpenDialog(window, { properties: ['openFile', 'multiSelections'] });
    if (!selected.canceled) files = await inspectFiles(selected.filePaths);
    return files.map(({ name, size, hash }) => ({ name, size, hash }));
  });
  handle('files:add-artifact', async id => {
    const added = await chooseArtifact(threadArtifacts, id);
    files = await inspectFiles([...files.map(file=>file.path), ...added.map(file=>file.path)]);
    return files.map(({ name,size,hash }) => ({ name,size,hash }));
  });
  handle('files:clear', () => { files = []; return []; });
  handle('codex:list', async search => (await codexClient()).list(String(search || '').slice(0, 120)));
  handle('codex:read', async id => {
    const thread = await (await codexClient()).read(id);
    selectedThread = thread.id;
    threadArtifacts = await linkedArtifacts(thread.latest, thread.cwd);
    return { id: thread.id, title: thread.title, latest: thread.latest, active: thread.active,
      artifacts: threadArtifacts.map(({id,name})=>({id,name})) };
  });
  handle('chat:open', async url => {
    if (handoffBusy) throw new Error('A handoff is running');
    reply = ''; returnThreadId = null;
    const target = conversationUrl(url);
    const page = await chatPage(target);
    handoff = new ChatHandoff(page, target);
    return { target, ready: true };
  });
  handle('chat:send', async prompt => {
    if (handoffBusy || !handoff || handoff.phase !== 'ready') throw new Error('Open the target conversation first');
    prompt = String(prompt).trim();
    if (!prompt || prompt.length > 100000) throw new Error('Provide a review prompt');
    if (!selectedThread) throw new Error('Select a Codex thread before sending');
    const verified = await inspectFiles(files.map(file => file.path));
    if (verified.some((file, index) => file.hash !== files[index]?.hash)) throw new Error('A selected file changed. Select it again.');
    const currentHandoff = handoff;
    const target = currentHandoff.target;
    const sourceThread = selectedThread;
    const fileList = verified.map(file => file.name).join(', ') || 'No files';
    handoffBusy = true;
    waitAbort = new AbortController();
    let staging;
    try {
      if (!await confirm('Send to ChatGPT', target + '\n\nFiles: ' + fileList + '\n\nPrompt:\n' + prompt.slice(0, 9000), 'Upload and send')) return { cancelled: true };
      if (selectedThread !== sourceThread || handoff !== currentHandoff) throw new Error('Handoff context changed');
      staging = await fs.mkdtemp(path.join(app.getPath('temp'), 'adaptive-handoff-'));
      const snapshots = [];
      for (const [index,file] of verified.entries()) {
        const stat = await fs.lstat(file.path);
        if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Selected file changed');
        const bytes = await fs.readFile(file.path);
        if (crypto.createHash('sha256').update(bytes).digest('hex') !== file.hash) throw new Error('Selected file changed');
        const subdir = path.join(staging,String(index));
        await fs.mkdir(subdir,{mode:0o700});
        const snapshot = path.join(subdir,file.name);
        await fs.writeFile(snapshot,bytes,{mode:0o600});
        snapshots.push({...file,path:snapshot});
      }
      returnThreadId = sourceThread;
      return await track('handoff', async () => {
        await currentHandoff.send(prompt, snapshots, { signal: waitAbort.signal });
        emit('submitted', '等待 ChatGPT 新回复');
        reply = await currentHandoff.waitForReply({ signal: waitAbort.signal });
        emit('reply', reply);
        return { reply, relay: relayPrompt(reply) };
      }, waitAbort.signal);
    } catch (error) {
      if (waitAbort.signal.aborted) return { cancelled: true, submitted: currentHandoff.phase === 'sent', reopen: currentHandoff.phase !== 'ready' };
      throw error;
    } finally {
      if (staging) await fs.rm(staging,{recursive:true,force:true}).catch(()=>{});
      handoffBusy = false; waitAbort = null;
    }
  });
  handle('chat:stop', () => { waitAbort?.abort(); return true; });
  handle('chat:wait', async () => {
    if (handoffBusy || !handoff || handoff.phase !== 'sent') throw new Error('No submitted handoff to resume');
    handoffBusy = true; waitAbort = new AbortController();
    try {
      return await track('wait', async () => {
        reply = await handoff.waitForReply({ signal: waitAbort.signal });
        emit('reply', reply);
        return { reply, relay: relayPrompt(reply) };
      }, waitAbort.signal);
    } catch (error) {
      if (waitAbort.signal.aborted) return { cancelled: true, submitted: true };
      throw error;
    } finally { handoffBusy = false; waitAbort = null; }
  });
  handle('codex:send', async text => {
    if (!returnThreadId || !reply) throw new Error('No completed handoff with a selected Codex source');
    text = String(text).trim();
    if (!text || text.length > 100000) throw new Error('Provide the prompt to send back');
    const returnThread = returnThreadId;
    const thread = await (await codexClient()).read(returnThread);
    if (thread.active) throw new Error('Selected Codex thread is active');
    if (!await confirm('Return feedback to Codex', thread.title + '\n' + thread.id + '\n\n' + text.slice(0, 9000), 'Send prompt')) return { cancelled: true };
    return track('return', async () => {
      const result = await (await codexClient()).send(returnThread, text);
      emit('relayed', 'Codex 已接收新任务');
      return { turnId: result.turn?.id || null };
    });
  });
  handle('voice:transcribe', bytes => track('voice', () => transcribe(new Uint8Array(bytes), settings.asr, settings.asrModel)));
  handle('task:run', async (text, imageBytes) => {
    if (typeof text !== 'string' || text.length > 50000) throw new Error('内容超过 50000 字符，请缩短后发送。');
    let imageUrl;
    if (imageBytes) {
      const bytes = Buffer.from(imageBytes);
      if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error('Select a PNG or JPG under 8 MB');
      const image = nativeImage.createFromBuffer(bytes);
      if (image.isEmpty()) throw new Error('Could not decode the selected image');
      const { width, height } = image.getSize();
      const scale = Math.min(1, 1600 / Math.max(width, height));
      const resized = scale < 1 ? image.resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }) : image;
      imageUrl = resized.toDataURL();
    }
    if (localAbort) throw new Error('A local task is already running');
    localAbort = new AbortController();
    const signal = localAbort.signal;
    try {
      return await track(imageUrl ? 'vision' : 'local', () => complete(settings, text, signal, imageUrl), signal);
    } catch (error) {
      if (signal.aborted) return { cancelled: true };
      throw error;
    } finally {
      localAbort = null;
    }
  });
  handle('url:docs', () => shell.openExternal('https://github.com/tyui99/relayfield'));
});
app.on('activate', showWindow);
app.on('before-quit', () => { quitting = true; waitAbort?.abort(); localAbort?.abort(); codex?.close(); browser?.close().catch(() => {}); globalShortcut.unregisterAll(); });
