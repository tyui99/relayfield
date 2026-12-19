const {BrowserWindow, session} = require('electron');
const origin = 'http://127.0.0.1:8780';

module.exports = async function openStudio(title,cards) {
  if (typeof title !== 'string' || !Array.isArray(cards) || !cards.length || cards.length>12 ||
      cards.some(c=>typeof c?.title !== 'string' || typeof c.text !== 'string' || c.text.length>8000))
    throw new Error('请提供 1–12 张卡片，每张最多 8000 字');
  const isolated = session.fromPartition('relayfield-studio');
  isolated.setPermissionRequestHandler((_,__,reply)=>reply(false));
  isolated.setPermissionCheckHandler(()=>false);
  isolated.webRequest.onBeforeRequest(({url},done)=>done({cancel:new URL(url).origin !== origin}));
  async function request(route, body) {
    const response = await isolated.fetch(origin+route,{
      method:body?'POST':'GET',credentials:'include',redirect:'error',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:body && JSON.stringify(body),
      signal:AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error('Glimiboo Studio 请求失败 · '+response.status);
    return body ? response.json() : response.text();
  }
  await request('/').catch(()=>{ throw new Error('请先在本机 127.0.0.1:8780 启动 Glimiboo'); });
  const doc = await request('/api/doc',{title:title.slice(0,120),kind:'cards'});
  if (!/^doc-[a-f0-9]+$/.test(doc.doc_id)) throw new Error('Studio 文档格式不兼容');
  const edited = await request('/api/doc/'+doc.doc_id+'/edit',{
    base_revision:doc.revision,
    ops:cards.map(({title,text})=>({op:'add_node',node:{type:'text',title,text}}))
  });
  if (edited.current?.nodes?.length !== cards.length) throw new Error('请核对 Studio 版本');
  const studio = new BrowserWindow({width:1080,height:780,title:'Glimiboo Studio',
    webPreferences:{session:isolated,sandbox:true,nodeIntegration:false,contextIsolation:true}});
  studio.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  studio.webContents.on('will-navigate',event=>event.preventDefault());
  await studio.loadURL(origin+'/studio?doc='+doc.doc_id);
  return cards.length;
};
