const menu = byId('suggestions');
let choices = [];
let cursor = 0;
let start = 0;
let end = 0;

function insertText(text) {
  input.setRangeText(text, start, end, 'end');
  input.focus();
}

function dismissMenu() {
  menu.hidden = true;
  menu.replaceChildren();
  choices = [];
}

async function acceptChoice(index) {
  const choice = choices[index];
  if (!choice) return;
  dismissMenu();
  try {
    await choice.apply();
    if (choice.remember) rememberAction(choice.name);
  } catch (error) {
    notify(error.message, true);
  }
}

function highlight(index) {
  cursor = (index + choices.length) % choices.length;
  for (const [i, row] of Array.from(menu.children).entries()) {
    row.classList.toggle('current', i === cursor);
    row.lastElementChild.textContent = i === cursor ? 'Tab' : '';
  }
  menu.children[cursor].scrollIntoView({block:'nearest'});
}

function showChoices(items, query) {
  dismissMenu();
  const history = recentActions();
  choices = items.filter(item => item.note || item.name.toLowerCase().includes(query.toLowerCase()));
  choices.sort((a, b) => history.lastIndexOf(b.name) - history.lastIndexOf(a.name));
  if (!choices.length && items[0]?.name === '引用文本文件') choices = [{...items[0], detail:'选择文件 · ' + query}];
  if (!choices.length) return;
  choices.forEach((choice, i) => {
    const row = document.createElement('button');
    row.tabIndex = -1;
    const detail = document.createElement('small');
    detail.textContent = choice.detail;
    row.append(choice.name, detail, document.createElement('kbd'));
    row.onmousedown = event => event.preventDefault();
    row.onclick = () => acceptChoice(i);
    menu.append(row);
  });
  menu.hidden = false;
  highlight(0);
}

function filesMenu(query) {
  showChoices([
    {name:'引用文本文件', detail:'将内容插入草稿，可编辑', apply:() => byId('text-file').click()},
    {name:'附加图片', detail:'预览后交给本地模型', apply:() => {
      if (byId('send').disabled) return;
      insertText('');
      byId('visual-file').click();
    }},
    {name:'窗口截图', detail:currentTask.window ? '截取已绑定窗口，发送前预览' : '先定位，再点附上窗口', apply:() => {
      insertText('');
      byId(currentTask.window ? 'snapshot' : 'target').click();
    }},
    ...notes.map(note => ({name:'记忆 · ' + note.origin, detail:'将摘录插入草稿',
      apply:() => insertText('\n【' + note.origin + '】\n' + note.text + '\n')})),
    ...tabs.filter(t => t !== currentTask && t.answer).map(t => ({
      name:'任务 · ' + t.name, detail:'引用该任务最近一次回复', apply:() => insertText('\n' + t.answer + '\n')
    })),
    {name:'交接文件', detail:'选择附件，进入交接页', apply:async () => {
      const files = check(await api.chooseFiles());
      if (!files.length) return;
      insertText('');
      showFiles(files);
      byId('quick-relay').click();
    }}
  ], query);
}

function commandsMenu(query) {
  const commands = Array.from(document.querySelectorAll('[data-action]'), button => ({
    name:button.textContent, prompt:button.dataset.action
  })).concat(readActions());
  const items = commands.map(({name, prompt}) => ({
    name, remember:true, detail:prompt, apply:() => insertText(prompt + '\n')
  }));
  items.push(
    {name:'粘贴', detail:'插入剪贴板文字', apply:async () => {
      const text = check(await api.pasteText());
      if (text) insertText(text);
      else notify('剪贴板里没有文字');
    }},
    {name:'复制原文', detail:'复制当前草稿', apply:() => {
      insertText('');
      return copy(byId('copy-input'), input.value);
    }}
  );
  if (!byId('local-result').hidden) {
    items.push({name:'复制结果', detail:'复制模型回复', apply:() => {
      insertText('');
      byId('copy-local').click();
    }});
  }
  if (query) {
    for (const note of notes) {
      if (!note.origin.toLowerCase().includes(query.toLowerCase()) && !note.text.toLowerCase().includes(query.toLowerCase())) continue;
      items.push({name:note.origin, detail:'本地摘录 · 插入草稿', note:true,
        apply:() => insertText('【' + note.origin + '】\n' + note.text + '\n')});
    }
  }
  showChoices(items, query);
}

function suggestEdits() {
  const original = input.value;
  if (!original.trim()) return;
  const edits = Array.from(document.querySelectorAll('[data-action]'), button => ({
    name: button.textContent, remember:true,
    detail: '添加到草稿开头',
    apply: () => {
      if (input.value !== original) return;
      input.setRangeText(button.dataset.action + '\n\n', 0, 0, 'end');
      input.focus();
    }
  }));
  showChoices(edits, '');
}

function suggest() {
  end = input.selectionEnd;
  const match = input.value.slice(0, end).match(/(?:^|[^a-zA-Z0-9_.+-])([@＠/])([^\s@＠/]*)$/u);
  if (!match || input.selectionStart !== end) return dismissMenu();
  start = end - match[2].length - 1;
  if (match[1] !== '/') filesMenu(match[2]);
  else commandsMenu(match[2]);
}

byId('mention').onclick = () => {
  start = end = input.selectionEnd;
  input.focus();
  filesMenu('');
};
byId('text-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 48000 || !/\.(txt|md|csv|json|py|js|ts)$/i.test(file.name) || file.name.startsWith('.')) {
    return notify('请选择 48 KB 以内的普通文本或代码文件。', true);
  }
  try {
    const content = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer());
    if (content.includes('\0')) throw new Error();
    insertText('\n【' + file.name + '】\n' + content + '\n');
    notify('文件内容已插入草稿，请检查后再发送。');
  } catch {
    notify('无法读取，请使用 UTF-8 文本文件。', true);
  }
};
input.addEventListener('input', event => {
  if (event.isComposing) return;
  if (event.inputType === 'insertFromPaste') suggestEdits();
  else suggest();
});
input.addEventListener('compositionstart', dismissMenu);
input.addEventListener('compositionend', suggest);
input.addEventListener('blur', dismissMenu);
input.addEventListener('click', suggest);
input.addEventListener('keydown', event => {
  if (menu.hidden || event.isComposing || event.keyCode === 229) return;
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return dismissMenu();
  if (event.key === 'Tab') {
    event.preventDefault();
    acceptChoice(cursor);
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    highlight(cursor + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key !== 'Backspace' && event.key.length !== 1) {
    if (event.key === 'Escape') event.preventDefault();
    dismissMenu();
  }
});

const remember = byId('remember');
remember.checked = localStorage.getItem('remember') !== 'off';
function recentActions() {
  return remember.checked ? JSON.parse(localStorage.getItem('recentActions') || '[]') : [];
}
function rememberAction(name) {
  if (!remember.checked) return;
  const recent = recentActions().filter(item => item !== name);
  localStorage.setItem('recentActions', JSON.stringify([...recent, name].slice(-12)));
}
remember.onchange = () => {
  localStorage.setItem('remember', remember.checked ? 'on' : 'off');
  if (!remember.checked) localStorage.removeItem('recentActions');
};
byId('forget').onclick = () => {
  localStorage.removeItem('recentActions');
  notify('已清除指令使用记忆');
};
byId('quick-toggle').onclick = () => api.toggleQuick();
api.onActivity(event => {
  if (event.type === 'compact') {
    document.body.classList.toggle('compact', Boolean(event.value));
    document.body.classList.toggle('preview', event.value === 'preview');
    byId('quick-toggle').textContent = event.value ? '展开' : '小窗';
    if (event.value) {
      navigate('home');
      byId('section-title').textContent = 'Relayfield';
      if (event.value === 'preview') requestAnimationFrame(() => requestAnimationFrame(() => api.quickReady()));
    } else {
      dismissMenu();
      byId('section-title').textContent = document.querySelector('.nav.selected').lastChild.textContent;
    }
  }
  if (event.type === 'quick-focus') {
    document.body.classList.remove('preview');
    input.focus();
    if (currentTask.hint || input.value.trim() || !byId('cue').hidden) dismissMenu();
    else {
      start = end = 0;
      commandsMenu('');
    }
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing || document.querySelector("dialog[open]") || !document.body.classList.contains('compact')) return;
  if (!event.defaultPrevented && menu.hidden) api.hideQuick();
});
