const target = byId('target');
const map = byId('map');
const picker = byId('windows');
let hover = 0;

function labelWindow(item) {
  return item.app + ' · ' + (item.title || '#' + item.id);
}
function refreshTarget() {
  target.textContent = currentTask.window ? labelWindow(currentTask.window) : '选择窗口';
  target.title = target.textContent;
  byId('arm').hidden = !currentTask.window || !!currentTask.window.paper;
  byId('insert-target').hidden = !currentTask.window || !!currentTask.window.paper || currentTask.window.key !== currentTask.resultKey;
  byId('snapshot').hidden = !currentTask.window;
  byId('to-target').hidden = byId('insert-target').hidden;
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
  Object.assign(bound,item);
  target.textContent = labelWindow(item);
  drawMap(result.data.displays, item);
};
target.onmouseleave = () => { if (!picker.open) hideMap(); };
const scene = byId('scene');
const info = byId('pick-info');
let candidate, picture, region, anchor, drawing, mode, generation = 0;
function paint() {
  const ctx = scene.getContext('2d');
  const {width:w,height:h} = scene;
  ctx.drawImage(picture,0,0,w,h);
  for (const [box,color] of [[region,'#5cf0c5'],[anchor,'#ffc15c']]) {
    if (!box) continue;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2,w/300);
    ctx.fillStyle = color+'22';
    const args = [box.x*w,box.y*h,box.w*w,box.h*h];
    ctx.fillRect(...args);
    ctx.strokeRect(...args);
  }
}
function chooseMode(name) {
  mode = name;
  for (const key of ['region','anchor']) byId(key).classList.toggle('chosen',key===mode);
  info.textContent = name === 'region' ? '拖选聊天内容，包含底部输入框。其他区域不会交给模型。' :
    '框住唯一、静止的聊天名称，避开时间和在线状态。标题变化将阻止回填。';
}
function point(e) {
  const r = scene.getBoundingClientRect();
  const clamp = n => Math.max(0,Math.min(1,n));
  return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)};
}
byId('page-mode').onclick = () => {
  if (!candidate || !picture) return;
  candidate.paper = true;
  region = {x:0,y:0,w:1,h:1};
  anchor = {x:.25,y:.12,w:.5,h:.14};
  paint();
  info.textContent='读取本页，金框用于检查页面变化。论文模式不允许回填。';
  byId('bind').disabled=false;
};
scene.onpointerdown = e => {
  if (candidate?.paper) {
    candidate.paper=false;
    region=anchor=null;
    chooseMode('region');
  }
  scene.setPointerCapture(e.pointerId);
  drawing = point(e);
  byId('bind').disabled = true;
};
scene.onpointermove = e => {
  if (!drawing) return;
  const {x,y} = point(e);
  const box = {x:Math.min(x,drawing.x),y:Math.min(y,drawing.y),w:Math.abs(x-drawing.x),h:Math.abs(y-drawing.y)};
  if (mode === 'region') region = box; else anchor = box;
  paint();
};
scene.onpointerup = e => {
  if (!drawing) return;
  scene.onpointermove(e);
  drawing = null;
  if (![region,anchor].every(b => b && b.w>=.02 && b.h>=.02)) {
    chooseMode(region && region.w>=.02 && region.h>=.02 ? 'anchor':'region');
    return;
  }
  info.textContent = '绿色为工作范围，金色为会话校验。确认后才会读取所选区域。';
  byId('bind').disabled = false;
};
scene.onpointercancel = () => { drawing = null; };
byId('region').onclick = () => chooseMode('region');
byId('anchor').onclick = () => chooseMode('anchor');
function resetPicker() {
  generation++;
  picture?.close();
  candidate = picture = region = anchor = drawing = null;
  scene.hidden = byId('bind').disabled = true;
  scene.width = 1;
  api.releaseWindow();
}
async function previewWindow(item,row) {
  resetPicker();
  const version = generation;
  info.textContent = '正在读取此窗口…';
  for (const node of row.parentNode.children) node.classList.toggle('chosen',node===row);
  try {
    const {bytes,key,suggestion} = check(await api.previewWindow(item.id,item.pid));
    const img = await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
    if (version !== generation) return img.close();
    candidate = {...item,key};
    picture = img;
    scene.width = img.width; scene.height = img.height;
    scene.hidden = false;
    region = suggestion;
    chooseMode(region ? 'anchor' : 'region');
    if (region) info.textContent = '已根据输入框预选绿色区域，检查后请框选会话标题。点击①可重画。';
    paint();
  } catch (error) { if (version===generation) info.textContent = error.message; }
}
byId('filter-window').oninput = e => {
  for (const row of byId('window-list').children)
    row.hidden = !row.textContent.toLowerCase().includes(e.target.value.toLowerCase());
};
target.onclick = () => run(target, async () => {
  if (busy()) return notify('请先结束当前任务');
  if (document.body.classList.contains('compact')) await api.toggleQuick();
  const {windows} = check(await api.windows());
  hideMap();
  if (!windows.length) return notify('没有可定位的窗口',true);
  const list = byId('window-list');
  list.replaceChildren();
  byId('filter-window').value = '';
  info.textContent = '点选窗口查看本机预览。只截取你点击的窗口。';
  windows.forEach((item,i) => {
    const row = document.createElement('button');
    row.textContent = (i===0 ? '当前 · ' : '') + labelWindow(item);
    row.onclick = () => previewWindow(item,row);
    list.append(row);
  });
  byId('auto-offer').checked = Boolean(currentTask.autoOffer);
  picker.showModal();
});
byId('bind').onclick = async () => {
  const item = candidate;
  const res = await api.bindWindow(item.key,region,anchor,!!item.paper);
  if (candidate !== item) return;
  if (!res.ok) { info.textContent=res.error; return; }
  if (currentTask.window || currentTask.detached) {
    const task = {name:item.app, hint:''};
    tabs.push(task);
    switchTask(task);
    byId('auto-offer').checked = false;
  }
  currentTask.resultKey = null;
  currentTask.window = item;
  updateCue();
  picker.close();
  if (item.paper) return notify('已绑定论文。按 ⌘⇧Y 说「根据当前论文画算法图和交互演示」。');
  notify('已绑定 '+item.app+'。点「读取会话」获取当前区域，或用语音输入。');
};
byId('unbind').onclick = () => {
  if (currentTask.window) currentTask.detached = true;
  delete currentTask.window;
  updateCue();
  picker.close();
};
byId('close-windows').onclick = () => picker.close();
picker.onclose = () => {
  resetPicker();
  currentTask.autoOffer = Boolean(currentTask.window && !currentTask.window.paper && byId('auto-offer').checked);
  refreshTarget();
};
byId('snapshot').onclick = event => run(event.currentTarget, async () => {
  const task = currentTask;
  const bound = task.window;
  if (!bound || byId('send').disabled) return;
  const {bytes,text} = check(await api.snapshot(bound.id, bound.pid,bound.key));
  if (task !== currentTask || bound.key !== task.window?.key) return;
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
  if (!bound || currentTask.resultKey !== bound.key) return;
  await navigator.clipboard.writeText(byId('local-answer').textContent);
  check(await api.focusTarget(bound.id, bound.pid,bound.key));
  notify('已复制，请在目标窗口粘贴。');
});

function offer(button, immediate) {
  const bound = currentTask.window;
  if (!bound) return;
  if (busy()) return;
  if (immediate && bound.key !== currentTask.resultKey) return notify('结果与绑定会话不一致，请重新生成',true);
  const memory = notes.find(note => note.origin === bound.app);
  const text = immediate ? byId('local-answer').textContent : currentTask.hint || memory?.text;
  if (!text) return notify('在「管理」里设置灰色提示，或添加来源为 ' + bound.app + ' 的记忆。');
  if (!immediate && !confirm('在 ' + labelWindow(bound) + ' 的空白输入框提示以下内容？按 Tab 将填入全文。\n\n' + text)) return;
  return run(button, async () => {
    const inserted = check(await api.insertTarget(bound.id, bound.pid, text, immediate,bound.key));
    notify(inserted ? '已填入目标输入框' : '建议已取消');
  });
}
byId('arm').onclick = event => offer(event.currentTarget, false);
byId('insert-target').onclick = event => offer(event.currentTarget, true);

api.onActivity(event => {
  if (event.type !== 'hide' || event.value !== 'manual' || busy()) return;
  const bound = currentTask.window;
  if (currentTask.autoOffer && bound && currentTask.hint) {
    api.insertTarget(bound.id, bound.pid, currentTask.hint, false,bound.key).then(r => { if (!r.ok) notify(r.error,true); });
  }
});
