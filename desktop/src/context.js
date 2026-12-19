const target = byId('target');
const map = byId('map');
const picker = byId('windows');
let hover = 0;

function labelWindow(item) {
  return item.app + ' · ' + (item.title || '#' + item.id);
}
function refreshTarget() {
  target.textContent = currentTask.window ? labelWindow(currentTask.window) : '定位窗口';
  target.title = target.textContent;
  byId('arm').hidden = byId('insert-target').hidden = !currentTask.window;
  byId('snapshot').hidden = !currentTask.window;
  byId('to-target').hidden = !currentTask.window;
  hideMap();
}
function hideMap() {
  hover++;
  map.hidden = true;
}
function drawMap(displays, item) {
  const left = Math.min(...displays.map(d => d.x));
  const top = Math.min(...displays.map(d => d.y));
  const width = Math.max(...displays.map(d => d.x + d.width)) - left;
  const height = Math.max(...displays.map(d => d.y + d.height)) - top;
  const scale = Math.min(528 / width, 268 / height);
  const ctx = map.getContext('2d');
  ctx.resetTransform();
  ctx.clearRect(0, 0, 560, 300);
  ctx.translate(280 - width * scale / 2, 150 - height * scale / 2);
  ctx.scale(scale, scale);
  ctx.translate(-left, -top);
  ctx.lineWidth = 3 / scale;
  ctx.strokeStyle = '#778398';
  for (const d of displays) ctx.strokeRect(d.x, d.y, d.width, d.height);
  const {X, Y, Width, Height} = item.bounds;
  ctx.fillStyle = '#8af1c855';
  ctx.strokeStyle = '#9df4cc';
  ctx.fillRect(X, Y, Width, Height);
  ctx.strokeRect(X, Y, Width, Height);
  map.hidden = false;
}
target.onmouseenter = async () => {
  const bound = currentTask.window;
  if (!bound) return;
  const version = ++hover;
  const result = await api.windows();
  if (version !== hover || !result.ok) return;
  const item = result.data.windows.find(w => w.id === bound.id && w.pid === bound.pid);
  if (!item) {
    target.textContent = '窗口不可见 · 重选';
    return;
  }
  currentTask.window = item;
  target.textContent = labelWindow(item);
  drawMap(result.data.displays, item);
};
target.onmouseleave = () => { if (!picker.open) hideMap(); };
target.onclick = () => run(target, async () => {
  const {windows, displays} = check(await api.windows());
  hideMap();
  if (!windows.length) return notify('没有可定位的窗口', true);
  const list = byId('window-list');
  list.replaceChildren();
  picker.insertBefore(map, list);
  for (const item of windows) {
    const row = document.createElement('button');
    row.textContent = labelWindow(item);
    row.onmouseenter = row.onfocus = () => drawMap(displays, item);
    row.onclick = () => {
      currentTask.window = item;
      picker.close();
      api.showHint(item.id, item.pid, '已绑定 · ' + item.app);
      notify('已绑定 ' + item.app + '，点击「附上窗口」可预览并发送截图。');
    };
    list.append(row);
  }
  byId('auto-offer').checked = Boolean(currentTask.autoOffer);
  picker.showModal();
  drawMap(displays, windows[0]);
});
byId('unbind').onclick = () => { delete currentTask.window; picker.close(); };
byId('close-windows').onclick = () => picker.close();
picker.onclose = () => {
  document.querySelector('.topbar').after(map);
  currentTask.autoOffer = Boolean(currentTask.window && byId('auto-offer').checked);
  refreshTarget();
};
byId('snapshot').onclick = event => run(event.currentTarget, async () => {
  const task = currentTask;
  const bound = task.window;
  if (!bound || byId('send').disabled) return;
  const {bytes,text} = check(await api.snapshot(bound.id, bound.pid));
  if (task !== currentTask || bound.id !== task.window?.id || bound.pid !== task.window.pid) return;
  selectImage(new File([bytes], bound.app + '.jpg', {type:'image/jpeg'}));
  visualFile.ocr = text;
  byId('read-screen').hidden = !text;
  notify(text ? '点击缩略图放大，或选「转成文字」核对原文并移除图片。' : '已附上单帧，请检查画面再发送。');
});
const memoryUrl = byId('memory-url');
const chatInfo = byId('chat-info');
memoryUrl.oninput = () => { byId('ask-memory').disabled = true; };
byId('open-memory').onclick = () => run(byId('open-memory'), async () => {
  byId('ask-memory').disabled = true;
  byId('memory-reply').hidden = byId('use-memory').hidden = true;
  byId('memory-reply').value = '';
  chatInfo.textContent = '正在打开…';
  const result = await api.openMemory(memoryUrl.value.trim());
  if (!result.ok) { chatInfo.textContent = result.error; return; }
  memoryUrl.value = result.data;
  byId('ask-memory').disabled = false;
  chatInfo.textContent = '请核对浏览器中的登录状态和会话。只发送上方问题。';
});
byId('ask-memory').onclick = async () => {
  byId('ask-memory').disabled = true;
  byId('open-memory').disabled = true;
  memoryUrl.disabled = true;
  chatInfo.textContent = '等待确认和回复…';
  try {
    const reply = check(await api.askMemory(memoryUrl.value, byId('question').value.trim()));
    if (!reply) {
      chatInfo.textContent = '已取消';
      byId('ask-memory').disabled = false;
      return;
    }
    byId('memory-reply').value = reply;
    byId('memory-reply').hidden = byId('use-memory').hidden = false;
    chatInfo.textContent = '可选中部分文字，再点下方按钮。保存前请核对。';
  } catch (error) { chatInfo.textContent = error.message; }
  finally { byId('open-memory').disabled = memoryUrl.disabled = false; }
};
byId('use-memory').onclick = () => {
  const reply = byId('memory-reply');
  previewNote('ChatGPT · 工作偏好', reply.value.slice(reply.selectionStart, reply.selectionEnd) || reply.value);
};

target.addEventListener('mouseenter', () => {
  const bound = currentTask.window;
  if (!bound) return;
  const suggestion = currentTask.hint || recentActions().at(-1) || '按快捷键打开小窗';
  api.showHint(bound.id, bound.pid, currentTask.name + ' · ' + suggestion);
});
target.addEventListener('mouseleave', () => api.hideHint());

byId('to-target').onclick = event => run(event.currentTarget, async () => {
  const bound = currentTask.window;
  if (!bound) return;
  await navigator.clipboard.writeText(byId('local-answer').textContent);
  check(await api.focusTarget(bound.id, bound.pid));
  notify('已复制，请在目标窗口粘贴。');
});

function offer(button, immediate) {
  const bound = currentTask.window;
  if (!bound) return;
  const memory = notes.find(note => note.origin === bound.app);
  const text = immediate ? byId('local-answer').textContent : currentTask.hint || memory?.text;
  if (!text) return notify('在「管理」里设置灰色提示，或添加来源为 ' + bound.app + ' 的记忆。');
  if (!immediate && !confirm('在 ' + labelWindow(bound) + ' 的空白输入框提示以下内容？按 Tab 将填入全文。\n\n' + text)) return;
  return run(button, async () => {
    const inserted = check(await api.insertTarget(bound.id, bound.pid, text, immediate));
    notify(inserted ? '已填入目标输入框' : '建议已取消');
  });
}
byId('arm').onclick = event => offer(event.currentTarget, false);
byId('insert-target').onclick = event => offer(event.currentTarget, true);

api.onActivity(event => {
  if (event.type !== 'hide' || event.value !== 'manual' || busy()) return;
  const bound = currentTask.window;
  if (currentTask.autoOffer && bound && currentTask.hint) {
    api.insertTarget(bound.id, bound.pid, currentTask.hint, false);
  }
});
