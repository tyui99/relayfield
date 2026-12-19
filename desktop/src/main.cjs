const { screen, clipboard, app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, session, shell, globalShortcut } = require('electron');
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
const runtime = require('./runtime.cjs').runtimes(path.join(dataPath, 'runtime.json'));
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');

function emit(type, value) {
  if (window && !window.isDestroyed()) window.webContents.send('activity', { id: ++eventSerial, type, value });
}
let normalBounds;
let edgeTimer;
let edgeSince = 0;
let preview = false;
let edgeArmed = true;
let previewUntil = 0;

function hideWorkspace(reason = '') {
  emit('hide', reason);
  edgeArmed = false;
  preview = false;
  window.hide();
}
function showWindow() {
  if (!window || window.isDestroyed()) createWindow();
  if (normalBounds) {
    preview = false;
    window.setAlwaysOnTop(false);
    window.setMinimumSize(920, 640);
    window.setBounds(normalBounds);
    normalBounds = null;
    emit('compact', false);
  }
  window.show();
  window.focus();
}

function openQuick(passive = false) {
  if (!normalBounds) {
    if (window.isFullScreen() || window.isMaximized()) return passive ? undefined : showWindow();
    normalBounds = window.getBounds();
    window.setAlwaysOnTop(true);

  }
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const width = Math.min(passive ? 310 : 472, area.width);
  const height = Math.min(passive ? 96 : 440, area.height);
  window.setMinimumSize(280, 80);
  window.setBounds({ width, height, x: area.x + area.width - width,
    y: area.y + Math.round((area.height - height) / 2) });
  if (!passive) window.setMinimumSize(360, 300);
  preview = passive;
  edgeArmed = false;
  previewUntil = Date.now() + 3500;
  emit('compact', passive ? 'preview' : true);
  if (passive) return;
  window.show();
  window.focus();
  emit('quick-focus', '');
}

function watchEdge(enabled) {
  clearInterval(edgeTimer);
  edgeSince = 0;
  if (!enabled) return;
  edgeTimer = setInterval(() => {
    if (window.isDestroyed() || (window.isVisible() && !preview)) return;
    const point = screen.getCursorScreenPoint();
    if (preview) {
      const box = window.getBounds();
      if (Date.now() >= previewUntil || point.x < box.x - 10 || point.x > box.x + box.width + 10 ||
          point.y < box.y - 10 || point.y > box.y + box.height + 10) window.hide();
      return;
    }
    const area = screen.getDisplayNearestPoint(point).workArea;
    const nearEdge = point.x >= area.x + area.width - 4 && point.x < area.x + area.width &&
      Math.abs(point.y - area.y - area.height / 2) < 42;
    if (!nearEdge) { edgeSince = 0; edgeArmed = true; }
    else if (!edgeArmed) return;
    else if (!edgeSince) edgeSince = Date.now();
    else if (Date.now() - edgeSince >= 300) {
      edgeSince = 0;
      openQuick(true);
    }
  }, 100);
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
  window.once('ready-to-show', () => { if (!process.argv.includes('--background')) window.show(); });
  window.on('focus', () => {
    if (preview) {
      openQuick();
    }
  });
  window.on('hide', () => { preview = false; edgeSince = 0; });
  window.on('close', event => { if (!quitting) { event.preventDefault(); hideWorkspace('manual'); } });
}
async function newClient() {
  let executable = settings.codex;
  if (executable === 'codex') {
    for (const candidate of [path.join(os.homedir(),'.local/bin/codex'),path.join(os.homedir(),'.npm-global/bin/codex'),'/usr/local/bin/codex','/opt/homebrew/bin/codex']) {
      if (await fs.access(candidate).then(()=>true).catch(()=>false)) { executable=candidate; break; }
    }
  }
  return new CodexSession(executable);
}
async function codexClient() {
  if (codexInitializing) return codexInitializing;
  if (!codex || codex.closed) {
    codex = await newClient();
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
async function chatPage(target, separate = false) {
  if (!browser || !browser.pages().length) {
    browser = await chromium.launchPersistentContext(path.join(app.getPath('userData'), 'chat-browser'), {
      channel: 'chrome', headless: false, viewport: { width: 1180, height: 800 }
    });
    browser.on('close', () => { browser = null; handoff = null; });
  }
  const page = separate ? await browser.newPage() : browser.pages()[0];
  await page.goto(target, { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  return page;
}
function handle(name, handler) {
  ipcMain.handle(name, async (event, ...args) => {
    if (event.sender !== window.webContents) throw new Error('Invalid sender');
    try { return { ok: true, data: await handler(...args) }; }
    catch (error) {
      if (error.message === 'fetch failed' && ['voice:transcribe', 'task:run'].includes(name)) {
        const voice = name === 'voice:transcribe';
        const endpoint = voice ? settings.asr : settings.llm;
        return { ok:false, error: (voice ? '语音' : '模型') + '服务连接失败，请启动服务并在设置中检测 ' + endpoint };
      }
      return { ok: false, error: error.message };
    }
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
  const edgeFile = path.join(dataPath, 'edge-enabled');
  const edgeEnabled = await fs.access(edgeFile).then(() => true, () => false);
  watchEdge(edgeEnabled);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Quick input', click: () => openQuick() },
    { label: '右侧边缘唤醒', type: 'checkbox', checked: edgeEnabled, click: async item => {
      try {
        if (item.checked) await fs.writeFile(edgeFile, '1');
        else await fs.rm(edgeFile, { force: true });
        watchEdge(item.checked);
      } catch {
        item.checked = !item.checked;
        dialog.showErrorBox('Relayfield', '无法保存边缘唤醒设置');
      }
    }},
    { label: '隐藏工作台', click: () => hideWorkspace('manual') },
    { label: 'Open Relayfield', click: showWindow },
    { label: 'Stop waiting for ChatGPT', click: () => waitAbort?.abort() },
    { label: 'Stop waiting for local model', click: () => localAbort?.abort() },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]));
  if (process.platform !== 'darwin') tray.on('click', showWindow);
  globalShortcut.register('CommandOrControl+Shift+Space', showWindow);

  async function windowList() {
    if (process.platform !== 'darwin') throw new Error('窗口定位目前支持 macOS');
    const execute = require('node:util').promisify(require('node:child_process').execFile);
    const script = await fs.readFile(path.join(__dirname, 'windows.jxa'), 'utf8');
    const { stdout } = await execute('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], {timeout:3000});
    return {
      displays: screen.getAllDisplays().map(display => display.bounds),
      windows: JSON.parse(stdout).filter(item => item.pid !== process.pid)
    };
  }
  handle('windows:list', windowList);
  const binaryPath = app.isPackaged ? path.join(process.resourcesPath, 'RelayAssist') : path.join(ROOT, 'dist/RelayAssist');
  const executeFile = require('node:util').promisify(require('node:child_process').execFile);
  const library = require('./library.cjs')();
  handle('library:select',async clear => {
    if (clear) return library.select(null);
    const result = await dialog.showOpenDialog(window,{properties:['openDirectory'],title:'仅匹配此目录的文件名，不递归'});
    if (result.canceled) return false;
    return library.select(result.filePaths[0]);
  });
  handle('library:read',name => library.read(name));
  const bindings = new Map();
  function crop(image, box) {
    const {width,height} = image.getSize();
    const {x,y,w,h} = box;
    if (![x,y,w,h].every(Number.isFinite) || x<0 || y<0 || w<.02 || h<.02 ||
        x+w>1.00001 || y+h>1.00001) throw new Error('请重新框选');
    return image.crop({x:Math.floor(x*width),y:Math.floor(y*height),
      width:Math.floor(w*width),height:Math.floor(h*height)});
  }
  function fingerprint(image, box) {
    return crypto.createHash('sha256').update(crop(image,box).toPNG()).digest('hex');
  }
  async function capture(id,pid) {
    const matches = async () => (await windowList()).windows.some(w => w.id === id && w.pid === pid);
    if (!Number.isInteger(id) || id < 1 || !await matches()) throw new Error('窗口不可见，请重新选择');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'relayfield-'));
    try {
      const file = path.join(dir,'preview.png');
      await executeFile('/usr/sbin/screencapture',['-x','-o','-l'+id,'-t','png',file],{timeout:5000});
      const image = nativeImage.createFromPath(file);
      if (image.isEmpty() || !await matches()) throw new Error();
      return image;
    } catch { throw new Error('窗口不可见或无屏幕录制权限，请重新选择'); }
    finally { await fs.rm(dir,{recursive:true,force:true}); }
  }
  let previewImage, previewVersion = 0;
  handle('windows:preview',async (id,pid) => {
    const version = ++previewVersion;
    const image = await capture(id,pid);
    if (version !== previewVersion) throw new Error("预览已更新");
    const key = crypto.randomUUID();
    previewImage = {key,image,id,pid};
    const suggestion = await new Promise(resolve => {
      const child = require('node:child_process').spawn(binaryPath, [], {stdio:['pipe','pipe','ignore'],timeout:1200});
      let output = '';
      child.stdout.on('data',chunk=>{output+=chunk;});
      child.once('error',()=>resolve(null));
      child.stdin.on('error',()=>resolve(null));
      child.once('close',()=>{
        try { resolve(JSON.parse(output)); } catch { resolve(null); }
      });
      child.stdin.end(JSON.stringify({id,pid,text:'geometry',suggest:true}));
    });
    return {key,bytes:image.toJPEG(86),suggestion};
  });
  handle('windows:release', () => { previewVersion++; previewImage = null; });
  handle('windows:bind', async (key,region,anchor,paper) => {
    if (!previewImage || previewImage.key !== key) throw new Error('请重新预览');
    const {image,id,pid} = previewImage;
    const signature = fingerprint(image,anchor);
    crop(image,region);
    bindings.set(key,{id,pid,region,anchor,signature,paper});
    if (bindings.size > 32) bindings.delete(bindings.keys().next().value);
    return key;
  });
  async function verified(id,pid,key) {
    const bound = bindings.get(key);
    if (!bound || bound.pid !== pid || bound.id !== id) throw new Error('请重新绑定聊天');
    const image = await capture(id,pid);
    if (fingerprint(image,bound.anchor) !== bound.signature)
      throw new Error('会话标题区域已变化，已停止。请重新预览并绑定。');
    return {image:crop(image,bound.region),region:bound.region};
  }
  handle('windows:snapshot', async (id,pid,key) => {
    const {image} = await verified(id,pid,key);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'relayfield-'));
    try {
      const file = path.join(dir,'region.png');
      await fs.writeFile(file,image.toPNG(),{mode:0o600});
      const result = await executeFile(binaryPath,['--read-text',file],{timeout:8000}).catch(()=>null);
      const {width,height} = image.getSize();
      const scale = Math.min(1,1600/Math.max(width,height));
      return {bytes:image.resize({width:Math.round(width*scale),height:Math.round(height*scale)}).toJPEG(92),
        text:result?.stdout.trim().slice(0,12000) || ''};
    } finally { await fs.rm(dir,{recursive:true,force:true}); }
  });
  async function saveDiagram(bytes,owner=window) {
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength>8000000) throw new Error('图片格式不正确');
    const image = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) throw new Error('无效图片');
    const {canceled,filePath} = await dialog.showSaveDialog(owner,{
      defaultPath:'Relayfield.png',filters:[{name:'PNG',extensions:['png']}]
    });
    if (canceled) return false;
    if (!/\.png$/i.test(filePath)) throw new Error('请选择 PNG 文件');
    try { await fs.writeFile(filePath,image.toPNG(),{flag:'wx',mode:0o600}); }
    catch { throw new Error('文件已存在或无法写入，请换一个名称'); }
    return true;
  }
  handle('files:diagram', bytes=>saveDiagram(bytes));
  let lab;
  ipcMain.handle('paper:save',async (event,bytes)=>{
    if (!lab || event.sender!==lab.webContents) throw new Error('Invalid sender');
    try { return {ok:true,data:await saveDiagram(bytes,lab)}; }
    catch { return {ok:false}; }
  });
  ipcMain.handle('paper:cards',async (event,score,dim,scaled)=>{
    if (!lab || event.sender!==lab.webContents || !Number.isInteger(score) || score < -12 || score > 24 ||
        ![16,32,64,128,256,512].includes(dim) || typeof scaled!=='boolean') throw new Error('无效实验');
    const p=[score,4,0].map(v=>Math.exp(v/(scaled?Math.sqrt(dim):1)));
    const y=(p[0]-p[2])/(p[0]+p[1]+p[2]);
    try {
      await require('./studio.cjs')('缩放点积注意力',[
        {title:'输入',text:'点积 ['+[score,4,0].join(', ')+']，V = [1, 0, −1]'},
        {title:'实验设置',text:'dₖ = '+dim+'，'+(scaled?'除以 √dₖ':'不缩放')+'，再做 softmax'},
        {title:'观察与追问',text:'输出 '+y.toFixed(4)+'。改变缩放后，权重为什么会变化？'}
      ]);
      return true;
    } catch { return false; }
  });
  handle('paper:open', async () => {
    if (lab) { lab.show(); lab.focus(); return true; }
    lab = new BrowserWindow({width:1030,height:890,minWidth:700,minHeight:650,
      backgroundColor:'#f5f6f2',title:'Glimiboo · 论文实验室',
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
        preload:path.join(__dirname,'paper-preload.cjs')}});
    lab.on('closed',()=>{ lab=null; });
    lab.webContents.on('will-navigate',event=>event.preventDefault());
    lab.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    await lab.loadFile(path.join(__dirname,'paper.html'));
    return true;
  });
  handle('files:save-text', async text => {
    if (typeof text !== 'string' || !text.trim()) throw new Error('没有可保存的内容');
    const {canceled, filePath} = await dialog.showSaveDialog(window, {
      defaultPath:'Relayfield.md', filters:[{name:'文本',extensions:['md','txt']}]
    });
    if (canceled) return false;
    if (!/\.(md|txt)$/i.test(filePath)) throw new Error('仅支持 .md 或 .txt');
    try { await fs.writeFile(filePath, text, {flag:'wx',mode:0o600}); }
    catch (error) {
      if (error.code === 'EEXIST') throw new Error('文件已存在，请换一个名字');
      throw new Error('无法写入，请选择其他位置');
    }
    return true;
  });
  async function focusTarget(id, pid) {
    const windows = (await windowList()).windows;
    const match = windows.find(w => w.id === id && w.pid === pid);
    if (!match) throw new Error('窗口已关闭或不可见，请重新选择');
    if (windows.find(w => w.pid === pid).id !== id)
      throw new Error('同一应用有多个窗口，请先将目标窗口置前');
    const execute = require('node:util').promisify(require('node:child_process').execFile);
    const code = "ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(" +
      match.pid + ").activateWithOptions(2)";
    hideWorkspace();
    await execute('/usr/bin/osascript', ['-l','JavaScript','-e',code], {timeout:3000});
    await new Promise(resolve => {
      const child = require('node:child_process').spawn(binaryPath, [], {stdio:['pipe','ignore','ignore']});
      child.once('error',resolve);
      child.once('exit',resolve);
      child.stdin.on('error',resolve);
      child.stdin.end(JSON.stringify({pid,id,text:'focus',activate:true}));
    });
    let front;
    for (let i=0; i<5; i++) {
      front = (await windowList()).windows[0];
      if (front?.id === id && front.pid === pid) break;
      await new Promise(resolve => setTimeout(resolve,100));
    }
    if (front?.id !== id || front.pid !== pid) {
      window.show();
      throw new Error('请手动切换至选定窗口后粘贴');
    }
    return true;
  }
  handle('target:focus', async (id,pid,key) => { await verified(id,pid,key); return focusTarget(id,pid); });
  let assist;
  const stopAssist = () => { assist?.kill(); assist = null; };
  window.on('show', stopAssist);
  app.on('before-quit', stopAssist);
  handle('target:insert', async (id, pid, text, immediate, key) => {
    if (process.platform !== 'darwin' || typeof text !== 'string' || !text.trim() || text.length > 50000)
      throw new Error('请在 Mac 上选择有效内容');
    if (bindings.get(key)?.paper) throw new Error('论文模式只读');
    stopAssist();
    const binary = app.isPackaged ? path.join(process.resourcesPath, 'RelayAssist') : path.join(ROOT, 'dist/RelayAssist');
    await fs.access(binary);
    await verified(id,pid,key);
    await focusTarget(id,pid);
    let region;
    try { region = (await verified(id,pid,key)).region; }
    catch (error) { window.show(); throw error; }
    const code = await new Promise(resolve => {
      const child = require('node:child_process').spawn(binary, [], {stdio:['pipe','ignore','ignore']});
      assist = child;
      child.once('error', () => resolve(2));
      child.stdin.on('error', () => resolve(2));
      child.once('exit', status => {
        if (assist === child) assist = null;
        resolve(status);
      });
      child.stdin.end(JSON.stringify({id, pid, text, region, insert:immediate}));
    });
    if (code === 2 || code === 3 || code === 4) {
      const message = code === 2 ? '请检查辅助功能权限' : '未找到可安全填写的输入框';
      window.show();
      tray.setToolTip('Relayfield · ' + message);
      throw new Error(message);
    }
    return code === 0;
  });
  const { showHint, hideHint } = require('./hint.cjs')(window, windowList);
  handle('hint:show', showHint);
  handle('hint:hide', hideHint);
  let memoryChat;
  let asking = false;
  handle('memory:open', async url => {
    if (asking || handoffBusy) throw new Error('请等待当前会话操作结束');
    const target = conversationUrl(url);
    memoryChat = null;
    asking = true;
    try {
      const page = await chatPage(target, true);
      memoryChat = new ChatHandoff(page, target);
      return target;
    } finally { asking = false; }
  });
  handle('memory:ask', async (url, prompt) => {
    const target = conversationUrl(url);
    if (asking || handoffBusy || memoryChat?.target !== target || memoryChat.phase !== 'ready')
      throw new Error('请先打开并核对目标会话');
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1500) throw new Error('请检查提问内容');
    asking = true;
    try {
      if (!await confirm('向 ChatGPT 询问偏好', target + '\n\n' + prompt, '发送问题')) return null;
      await memoryChat.send(prompt, []);
      return await memoryChat.waitForReply();
    } finally { asking = false; }
  });
  handle('clipboard:paste', () => clipboard.readText());
  globalShortcut.register('CommandOrControl+Shift+J', () => normalBounds && window.isVisible() && !preview ? hideWorkspace() : openQuick());
  const voiceKey = 'CommandOrControl+Shift+Y';
  const voiceRegistered = globalShortcut.register(voiceKey, async () => {
    if (!window.isFocused()) {
      const front = process.platform === 'darwin' ? (await windowList().catch(()=>null))?.windows[0] : null;
      openQuick();
      emit('voice-context',front ? {pid:front.pid,id:front.id} : null);
    } else emit('voice-toggle','');
  });
  handle('voice:shortcut',()=>voiceRegistered);
  handle('quick:ready', () => { if (preview) window.showInactive(); });
  handle('quick:toggle', () => {
    if (normalBounds) showWindow();
    else openQuick();
  });
  handle('quick:hide', manual => hideWorkspace(manual ? 'manual' : ''));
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
    if (asking || handoffBusy) throw new Error('A handoff is running');
    reply = ''; returnThreadId = null;
    const target = conversationUrl(url);
    const page = await chatPage(target);
    handoff = new ChatHandoff(page, target);
    return { target, ready: true };
  });
  handle('chat:send', async prompt => {
    if (asking || handoffBusy || !handoff || handoff.phase !== 'ready') throw new Error('Open the target conversation first');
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
    if (asking || handoffBusy || !handoff || handoff.phase !== 'sent') throw new Error('No submitted handoff to resume');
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
  handle('voice:transcribe', bytes => track('voice', () => runtime.run('asr', settings.asr, () => transcribe(new Uint8Array(bytes), settings.asr, settings.asrModel))));
  handle('task:refine', async text => {
    if (typeof text !== 'string' || !text.trim() || text.length > 16000) throw new Error('请提供 1–16000 字符');
    if (!await confirm('将预览文字发给 Codex？', '仅发送你检查过的文字（' + text.length + ' 字符），不附加原始文件和截图。使用当前账号的默认模型。', '确认发送')) return {cancelled:true};
    if (localAbort) throw new Error('任务正在执行');
    const controller = localAbort = new AbortController();
    const signal = controller.signal;
    const timer = setTimeout(() => controller.abort(), 120000);
    try {
      return await track('refine', async () => {
        const client = await newClient();
        const close = () => client.close();
        signal.addEventListener('abort', close);
        const start = Date.now();
        try {
          signal.throwIfAborted();
          await client.initialize();
          const answer = await client.refine(text, os.tmpdir(), signal);
          return {answer, elapsedMs:Date.now()-start};
        } finally {
          signal.removeEventListener('abort', close);
          close();
        }
      }, signal);
    } catch (error) {
      if (signal.aborted) return {cancelled:true};
      throw error;
    } finally {
      clearTimeout(timer);
      localAbort = null;
    }
  });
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
      return await track(imageUrl ? 'vision' : 'local', () => runtime.run('llm', settings.llm, () => complete(settings, text, signal, imageUrl), signal), signal);
    } catch (error) {
      if (signal.aborted) return { cancelled: true };
      throw error;
    } finally {
      localAbort = null;
    }
  });
  handle('studio:open',require('./studio.cjs'));
  handle('url:mobile', () => shell.openExternal('https://tyui99.github.io/relayfield/'));
  handle('url:docs', () => shell.openExternal('https://github.com/tyui99/relayfield'));
});
app.on('activate', showWindow);
app.on('before-quit', () => { quitting = true; runtime.stop(); clearInterval(edgeTimer); waitAbort?.abort(); localAbort?.abort(); codex?.close(); browser?.close().catch(() => {}); globalShortcut.unregisterAll(); });
