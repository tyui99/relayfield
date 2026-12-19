const studioDialog = byId('studio');
const studioCopy = byId('studio-copy');
const studioFormat = byId('format');
const studioState = byId('studio-state');
const outlines = {
  study:['核心概念','举一个反例','换个条件再试一次'],
  code:['输入与输出','逐步跟踪变量','边界条件与测试'],
  image:['画面主题','构图与视角','光线与配色'],
  video:['开场 · 展示问题','过程 · 关键动作','收尾 · 验证效果'],
  music:['主题动机','节拍与配器','段落与情绪变化']
};
function flowPlan() {
  const canvas = byId('diagram');
  const steps = studioCopy.value.split(/→|->|\n/).map(s=>s.trim()).filter(Boolean);
  const invalid = !steps.length || steps.length>12 || steps.some(s=>Array.from(s).length>24);
  byId('plan').textContent = '';
  canvas.hidden = invalid;
  byId('export-flow').disabled = byId('open-studio').disabled = invalid;
  studioState.textContent = invalid ? '输入 1–12 步，每步不超过 24 字。例如 录音 → 识别 → 回填' :
    '图片在本机生成。也可将每一步作为一张卡片交给 Studio。';
  if (invalid) return [];
  canvas.width = 1120;
  canvas.height = 145 + 124*steps.length;
  const g = canvas.getContext('2d');
  g.fillStyle='#101924'; g.fillRect(0,0,canvas.width,canvas.height);
  g.font='600 24px system-ui'; g.fillStyle='#a4e9d1';
  g.fillText('RELAYFIELD    /    PROCESS',64,65);
  g.textAlign='right'; g.fillText(steps.length+' STEPS',1056,65); g.textAlign='left';
  steps.forEach((text,i)=>{
    const y=100+124*i;
    g.fillStyle='#1c2d39'; g.beginPath(); g.roundRect(64,y,992,88,18); g.fill();
    g.fillStyle='#96f1d1'; g.font='600 28px monospace'; g.fillText(String(i+1).padStart(2,'0'),98,y+54);
    if (i<steps.length-1) g.fillText('↓',108,y+115);
    g.fillStyle='#f2f6fb'; g.font='500 34px system-ui'; g.fillText(text,178,y+56,830);
  });
  return steps.map((text,i)=>({title:'步骤 '+(i+1),text}));
}
byId('export-flow').onclick = e => run(e.currentTarget,async()=>{
  const blob = await new Promise(resolve=>byId('diagram').toBlob(resolve));
  const res = await api.saveDiagram(await blob.arrayBuffer());
  studioState.textContent = !res.ok ? res.error : res.data ? '已保存 PNG' : '已取消';
});
function studioPlan() {
  const flow = studioFormat.value === 'flow';
  byId('export-flow').hidden = !flow;
  byId('diagram').hidden = true;
  if (flow) return flowPlan();
  const names = outlines[studioFormat.value];
  const parts = studioFormat.value === 'code' ? [studioCopy.value.trim()] : studioCopy.value.trim().split(/\n\s*\n/);
  const cards = Array.from({length:Math.max(names.length,parts.length)},(_,i)=>({
    title:names[i] || '补充 '+(i+1),text:parts[i] || ''
  }));
  byId('plan').textContent = names.join('　→　');
  const invalid = !parts[0] || cards.length>12 || parts.some(part=>part.length>8000);
  byId('open-studio').disabled = invalid;
  studioState.textContent = invalid ? '请输入 1–12 段，每段最多 8000 字' :
    cards.length+' 张卡片，未填写的步骤留空。这里只制作创作草稿，不调用媒体模型。';
  return cards;
}
function studioSource(result) {
  studioCopy.value = result ? byId('local-answer').textContent : input.value;
  studioPlan();
}
byId('create-studio').onclick = () => {
  byId('use-answer').disabled = byId('local-result').hidden;
  studioSource(!byId('local-result').hidden);
  studioDialog.showModal();
};
byId('use-draft').onclick = () => studioSource(false);
byId('use-answer').onclick = () => studioSource(true);
studioCopy.oninput = studioFormat.onchange = studioPlan;
byId('close-studio').onclick = () => studioDialog.close();
studioDialog.onclose = () => { studioCopy.value=''; byId('diagram').width=1; };
byId('open-studio').onclick = async event => {
  const button = event.currentTarget;
  const cards = studioPlan();
  if (button.disabled) return;
  button.disabled = true;
  try {
    const result = check(await api.openStudio(studioFormat.selectedOptions[0].textContent,cards));
    studioDialog.close();
    notify('已在本机 Studio 创建 '+result+' 张卡片。请在服务关闭前保存内容。');
  } catch(error) { studioState.textContent=error.message; }
  finally { button.disabled=false; }
};
