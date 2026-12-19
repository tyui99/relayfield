const { BrowserWindow, screen } = require('electron');

module.exports = function hints(owner, windowList) {
  let overlay;
  let serial = 0;
  let timer;
  function hideHint() {
    serial++;
    clearTimeout(timer);
    overlay?.destroy();
    overlay = null;
  }
  owner.on('hide', hideHint);
  owner.on('closed', hideHint);

  async function showHint(id, pid, label) {
    hideHint();
    const request = serial;
    const find = async () => (await windowList()).windows.find(w => w.id === id && w.pid === pid);
    const item = await find();
    if (!item || request !== serial) return false;
    const { X:x, Y:y, Width:width, Height:height } = item.bounds;
    const area = screen.getDisplayMatching({x,y,width,height}).workArea;
    const left = Math.max(area.x, x);
    const top = Math.max(area.y, y);
    const bounds = {x:left,y:top,width:Math.min(x+width,area.x+area.width)-left,
      height:Math.min(y+height,area.y+area.height)-top};
    if (bounds.width < 120 || bounds.height < 60) return false;
    const frame = new BrowserWindow({...bounds, frame:false, transparent:true, focusable:false,
      alwaysOnTop:true, skipTaskbar:true, show:false, hasShadow:false, resizable:false,
      webPreferences:{sandbox:true, contextIsolation:true,nodeIntegration:false}});
    overlay = frame;
    frame.setIgnoreMouseEvents(true);
    const safe = String(label).slice(0,50).replaceAll('&','&amp;').replaceAll('<','&lt;');
    const html = `<meta charset="utf-8"><style>body{margin:0;border:2px solid #85e6c8cc;
      border-radius:12px;box-sizing:border-box;height:100vh;display:flex;align-items:end;
      justify-content:center;padding:12px}span{font:14px system-ui;color:#dadfe5;
      background:#17252fed;padding:7px 14px;border-radius:12px;white-space:nowrap;
      overflow:hidden;text-overflow:ellipsis}</style><span>${safe}</span>`;
    await frame.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    if (request !== serial) return false;
    frame.showInactive();
    timer = setTimeout(hideHint, 3000);
    return true;
  }
  return {showHint, hideHint};
};
