const $ = id => document.getElementById(id);
const g = $('chart').getContext('2d');
g.scale(2,2);
function box(x,y,w,h,color) {
  g.beginPath();g.roundRect(x,y,w,h,10);g.fillStyle=color;g.fill();
}
function text(x,y,label,size=17,color='#21423d') {
  g.fillStyle=color;g.font='500 '+size+'px system-ui';g.fillText(label,x,y);
}
function render() {
  const score=+$('s').value, dim=16*2**+$('d').value;
  const divisor=$('scale').checked?Math.sqrt(dim):1;
  const scores=[score,4,0];
  const logits=scores.map(s=>s/divisor);
  const exps=logits.map(s=>Math.exp(s-Math.max(...logits)));
  const weights=exps.map(e=>e/exps.reduce((a,b)=>a+b,0));
  const out=weights[0]-weights[2];
  $('score').value=score;$('dim').value=dim;
  $('out').textContent='y = '+out.toFixed(4);
  $('why').textContent='第一个值占 '+(weights[0]*100).toFixed(1)+'%，第三个值占 '+(weights[2]*100).toFixed(1)+'%。两者之差就是输出。';
  g.fillStyle='white';g.fillRect(0,0,950,267);
  text(12,30,'Attention(Q, K, V) = softmax(QKᵀ'+($('scale').checked?' / √dₖ':'')+') V',23);
  text(717,30,'dₖ = '+dim+'   ·   y = '+out.toFixed(4),17,'#11745d');
  for (const [x,label] of [[12,'01  点积'],[194,'02  '+($('scale').checked?'缩放':'原值')],[384,'03  Softmax 权重'],[773,'04  乘 V 并求和']]) text(x,72,label,16,'#617970');
  weights.forEach((w,i)=>{
    const y=90+i*57;
    box(12,y,127,44,'#f1f3f1');text(29,y+29,'k'+(i+1)+'     '+scores[i]);
    text(151,y+29,'→');box(194,y,132,44,'#f1f3f1');text(214,y+29,logits[i].toFixed(3));
    text(342,y+29,'→');box(384,y,287,44,'#eaf1ee');
    box(384,y,287*w,44,['#80d9bd','#b8b7ec','#f7c49a'][i]);
    text(397,y+29,(w*100).toFixed(2)+'%');text(690,y+29,'× '+[1,0,'−1'][i]);
    box(773,y,156,44,'#eaf5ee');text(792,y+29,(w*(1-i)).toFixed(4));
  });
}
for(const id of ['s','d','scale']) $(id).oninput=render;
$('reset').onclick=()=>{$('s').value=8;$('d').value=2;$('scale').checked=true;render();};
$('cards').onclick=async()=>{
  $('cards').disabled=true;
  try {
    const ok=await window.paperExport.cards(+$('s').value,16*2**+$('d').value,$('scale').checked);
    $('status').textContent=ok?'已打开三张实验卡片':'请先启动本机 Glimiboo 服务';
  } finally { $('cards').disabled=false; }
};
$('save').onclick=async()=>{
  const blob=await new Promise(resolve=>$('chart').toBlob(resolve));
  const res=await window.paperExport.save(await blob.arrayBuffer());
  $('save').textContent=!res.ok?'保存失败 · 请换个名称':res.data?'已保存 PNG':'保存算法图 PNG ↓';
};
render();
