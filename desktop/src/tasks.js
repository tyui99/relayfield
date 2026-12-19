const tabs = JSON.parse(localStorage.getItem('pinnedTasks') || '[]');
if (!tabs.length) tabs.push({name:'随手记', hint:''});
let currentTask = tabs[0];
const defaultHint = input.placeholder;
const taskEditor = byId('task-editor');
const sources = byId('sources');
const notes = JSON.parse(localStorage.getItem('notes') || '[]');

function persistTabs() {
  const pinned = tabs.filter(task => task.pinned).map(({name,hint}) => ({name,hint,pinned:true}));
  localStorage.setItem('pinnedTasks', JSON.stringify(pinned));
}

function renderTabs() {
  byId('task-title').textContent = currentTask.name;
  const bar = byId('tabs');
  bar.replaceChildren();
  for (const task of tabs) {
    const button = document.createElement('button');
    button.textContent = (task.pinned ? '• ' : '') + task.name;
    button.classList.toggle('active', task === currentTask);
    const hasAnswer = task === currentTask ? !byId('local-result').hidden : task.answer;
    if (hasAnswer) button.append(task.original ? '  ·  Codex' : '  ·  本地');
    button.title = task.name + ' · 双击编辑';
    button.onclick = () => { if (task !== currentTask) switchTask(task); };
    button.ondblclick = () => { if (task === currentTask) byId('manage-task').click(); };
    bar.append(button);
  }
  bar.querySelector('.active').scrollIntoView({block:'nearest',inline:'nearest'});
  input.placeholder = currentTask.hint ? currentTask.hint + '   ⇥ Tab' : defaultHint;
}

function busy() {
  return byId('snapshot').disabled || recording || byId('mic').disabled || byId('send').disabled;
}

function switchTask(task) {
  if (busy()) return notify('当前任务结束后再切换。');
  currentTask.draft = input.value;
  currentTask.image = visualFile;
  currentTask.answer = byId('local-result').hidden ? '' : byId('local-answer').textContent;
  currentTask.metrics = byId('result-metrics').textContent;
  currentTask = task;
  refreshTarget();
  dismissMenu();
  input.value = task.draft || '';
  byId('clear-visual').click();
  if (task.image) selectImage(task.image);
  byId('local-answer').textContent = task.answer || '';
  byId('result-metrics').textContent = task.metrics || '';
  byId('local-result').hidden = !task.answer;
  byId('notification').hidden = true;
  showSource();
  matchFiles();
  detectPaper(input.value);
  updateCue();
  input.focus();
}
renderTabs();
byId('new-task').onclick = () => {
  if (busy()) return notify('当前任务结束后再新建。');
  const task = {name:'任务 ' + (tabs.length + 1), hint:''};
  tabs.push(task);
  switchTask(task);
};
byId('manage-task').onclick = () => {
  byId('task-name').value = currentTask.name;
  byId('task-hint').value = currentTask.hint;
  byId('pin-task').checked = Boolean(currentTask.pinned);
  taskEditor.showModal();
};
byId('task-form').onsubmit = event => {
  event.preventDefault();
  currentTask.name = byId('task-name').value.trim() || '随手记';
  currentTask.hint = byId('task-hint').value.trim();
  currentTask.pinned = byId('pin-task').checked;
  persistTabs();
  taskEditor.close();
  renderTabs();
  updateCue();
  input.focus();
};
byId('close-task').onclick = () => {
  if (busy() || !confirm('关闭此标签并移除固定记录和当前草稿？')) return;
  tabs.splice(tabs.indexOf(currentTask), 1);
  if (!tabs.length) tabs.push({name:'随手记', hint:''});
  taskEditor.close();
  switchTask(tabs[0]);
  persistTabs();
};
input.addEventListener('keydown', event => {
  if (event.isComposing || event.key !== 'Tab' || event.defaultPrevented) return;
  if (event.ctrlKey) {
    event.preventDefault();
    const next = tabs.indexOf(currentTask) + (event.shiftKey ? -1 : 1);
    switchTask(tabs[(next + tabs.length) % tabs.length]);
  } else if (!event.shiftKey && !event.metaKey && !event.altKey && !input.value && currentTask.hint) {
    event.preventDefault();
    input.value = currentTask.hint + '\n'; updateCue(); matchFiles();
  }
});

function renderNotes() {
  const list = byId('notes');
  list.replaceChildren();
  for (const note of notes) {
    const row = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = note.origin;
    const excerpt = document.createElement('pre');
    excerpt.textContent = note.text;
    const use = document.createElement('button');
    use.className = 'secondary';
    use.textContent = '插入当前草稿';
    use.onclick = () => {
      input.value += '\n【' + note.origin + '】\n' + note.text + '\n';
      sources.close();
      input.focus();
    };
    const remove = document.createElement('button');
    remove.className = 'text-btn';
    remove.textContent = '删除';
    remove.onclick = () => {
      if (!confirm('删除这条本地摘录？')) return;
      notes.splice(notes.indexOf(note), 1);
      localStorage.setItem('notes', JSON.stringify(notes));
      renderNotes();
    };
    row.append(title, excerpt, use, remove);
    list.append(row);
  }
}
byId('memory').onclick = () => { renderNotes(); sources.showModal(); };
byId('done-note').onclick = () => sources.close();
byId('pick-note').onclick = () => byId('note-file').click();
function previewNote(origin, text) {
  byId('origin').value = origin.slice(0,80);
  byId('excerpt').value = text.slice(0,4000);
  byId('note-info').textContent = text.length > 4000 ? '已截取前 4000 字，请编辑后保存。' : '请核对后保存。';
}
byId('note-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 256000 || !/\.(md|txt)$/i.test(file.name)) throw new Error();
    previewNote(file.name, await file.text());
  } catch {
    previewNote('', '');
    byId('note-info').textContent = '请选择 256 KB 以内的 Markdown 或文本文件。';
  }
};
byId('pick-codex').onclick = () => {
  if (selected?.latest) previewNote('Codex · ' + selected.title, selected.latest);
  else byId('note-info').textContent = '请先在跨会话交接页选择 Codex 来源。';
};
byId('store-note').onclick = () => {
  const origin = byId('origin').value.trim();
  const text = byId('excerpt').value.trim();
  if (!origin || !text) return;
  notes.unshift({origin,text});
  localStorage.setItem('notes', JSON.stringify(notes));
  previewNote('', '');
  byId('note-info').textContent = '已保存。展开来源即可插入草稿。';
  renderNotes();
};

byId('hide-app').onclick = () => api.hideQuick();
let idleTimer;
function resetIdle() {
  clearTimeout(idleTimer);
  if (!document.body.classList.contains('compact')) return;
  idleTimer = setTimeout(() => {
    if (busy() || document.querySelector('dialog[open]')) return resetIdle();
    if (!document.body.classList.contains('preview')) api.hideQuick(false);
  }, 20000);
}
for (const type of ['pointerdown','keydown','input','wheel']) {
  document.addEventListener(type, resetIdle, {passive:true});
}
api.onActivity(event => {
  if (event.type === 'compact' || event.type === 'quick-focus') resetIdle();
  if (event.type === 'hide') clearTimeout(idleTimer);
});
