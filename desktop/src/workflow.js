let library;
const matches = byId('matches');
function matchFiles() {
  matches.replaceChildren();
  if (!library) return;
  const query = input.value.toLowerCase().normalize('NFKC');
  const score = name => {
    const parts = name.toLowerCase().normalize('NFKC').replace(/\.[^.]+$/,'').split(/[^\p{L}\d]+/u);
    return parts.reduce((sum,part) => {
      if (part.length < 2) return sum;
      if (query.includes(part)) return sum + part.length * 3;
      if (/\p{Script=Han}/u.test(part)) for (let i=1;i<part.length;i++)
        if (query.includes(part.slice(i-1,i+1))) sum++;
      return sum;
    },0);
  };
  const results = library.files.map(name=>({name,score:score(name)})).filter(f=>f.score)
    .sort((a,b)=>b.score-a.score).slice(0,3);
  for (const {name} of results) {
    if (input.value.includes('【'+name+'】')) continue;
    const button = document.createElement('button');
    button.textContent = '＋ '+name;
    button.title = '点击后读取并加入草稿';
    button.onclick = () => run(button,async () => {
      const task = currentTask;
      const source = library;
      const text = check(await api.readLibrary(name));
      if (task !== currentTask || source !== library) return;
      input.value += '\n【'+name+'】\n'+text+'\n';
      matchFiles();
      notify('已加入 '+name+'，请检查后发送');
      input.focus();
    });
    matches.append(button);
  }
}
async function selectLibrary(clear) {
  const result = check(await api.selectLibrary(clear));
  if (result === false) return;
  library = result;
  byId('folder').textContent = library ? '▱ '+library.name : '＋ 关联文件夹';
  byId('forget-folder').hidden = !library;
  matchFiles();
  notify(library ? '本次运行共享目录，仅匹配文件名。点击候选才读正文。' : '已取消关联，已加入草稿的文字仍保留');
}
byId('folder').onclick = e => run(e.currentTarget,()=>selectLibrary(false));
byId('forget-folder').onclick = e => run(e.currentTarget,()=>selectLibrary(true));
input.addEventListener('input',matchFiles);
async function prepareContext(command) {
  matchFiles();
  const b = currentTask.window;
  if (!b || !/当前窗口|读取会话|当前聊天|当前会话|这个窗口/.test(command)) return;
  const {text} = check(await api.snapshot(b.id,b.pid,b.key));
  if (currentTask.window?.key !== b.key) return;
  if (!text) return notify('未读到文字，请检查所选区域',true);
  input.value += '\n【窗口识别 · 请核对】\n'+text+'\n';
  matchFiles();
  notify('语音和会话已就绪，可点选相关文件后发送');
}
api.voiceShortcut().then(r=>{
  byId('voice-key').textContent = r.data ? '语音  ⌘ ⇧ Y　·　再按一次结束' : '语音快捷键被占用，请点击麦克风';
});
api.onActivity(({type,value})=>{
  if (type !== 'voice-context' && type !== 'voice-toggle') return;
  if (document.querySelector('dialog[open]') || (!recording && busy())) return;
  if (recording) return byId('mic').click();
  const b = currentTask.window;
  if (type === 'voice-context' && b && (b.pid!==value?.pid || b.id!==value?.id)) {
    notify('前台窗口与任务不一致，请重新选择会话。',true);
    return;
  }
  navigate('home');
  dismissMenu();
  byId('mic').click();
});

// Suggestions stay in the current task. No screen capture on focus or typing.
const cue = byId('cue');
function updateCue() {
  const app = currentTask.window?.app;
  const remembered = app && notes.find(n=>n.origin===app);
  const prompt = currentTask.hint || remembered?.text;
  cue.hidden = Boolean(input.value || !app || !prompt);
  cue.textContent = cue.hidden ? '' : '⇥  '+app+'  ·  '+prompt.slice(0,54);
  cue.onclick = () => {
    if (cue.hidden || input.value || busy()) return;
    input.value = prompt;
    input.focus();
    updateCue();
    matchFiles();
  };
}
input.addEventListener('input',updateCue);
input.addEventListener('focus',updateCue);
input.addEventListener('keydown',e=>{
  if (e.key==='Tab' && !e.defaultPrevented && !e.isComposing && !e.shiftKey && !e.metaKey &&
      !e.altKey && !e.ctrlKey && !cue.hidden && !input.value && menu.hidden) {
    e.preventDefault();
    cue.click();
  }
});
