const el = id => document.getElementById(id);
const limit = 16 * 1024 * 1024;
let peer, channel, approved = false, remoteApproved = false, incoming;
const urls = new Set();
function status(text) { el('notice').textContent = text; }
function action(id, work) {
  el(id).onclick = async () => {
    el(id).disabled = true;
    try { await work(); }
    catch (error) { status(error.message); }
    finally { el(id).disabled = false; }
  };
}
let capture, remoteVideo;
function endShare() {
  if (capture && channel?.readyState === 'open') channel.send(JSON.stringify({kind:'screen-off'}));
  capture?.getTracks().forEach(track => track.stop());
  capture = null;
  el('display').textContent = '共享画面 · 自选窗口';
}
window.addEventListener('pagehide', () => { endShare(); peer?.close(); });
action('display', async () => {
  const sender = peer.getTransceivers()[0].sender;
  if (capture) {
    endShare();
    return sender.replaceTrack(null);
  }
  capture = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
  if (channel.readyState !== 'open') return endShare();
  const track = capture.getVideoTracks()[0];
  track.onended = endShare;
  try { await sender.replaceTrack(track); }
  catch (error) { endShare(); throw error; }
  channel.send(JSON.stringify({kind:'screen-on'}));
  el('display').textContent = '停止共享';
});
function stop() {
  endShare();
  peer?.close();
  for (const url of urls) URL.revokeObjectURL(url);
  location.reload();
}
el('reset').onclick = stop;
function connect() {
  el('reset').hidden = false;
  el('create').hidden = true;
  peer = new RTCPeerConnection({iceServers:[]});
  peer.ontrack = ({track}) => {
    if (track.kind !== 'video') return;
    remoteVideo = track;
    track.onunmute = showVideo;
    track.onmute = () => { el('screen').hidden = true; };
  };
  peer.onconnectionstatechange = () => {
    if (['failed','disconnected','closed'].includes(peer.connectionState)) {
      endShare();
      el('status').textContent = '连接中断';
      el('sendbox').hidden = true;
      status('请断开并重新配对。检查网络是否允许设备间直连。');
      peer.close();
    }
  };
  peer.ondatachannel = event => bind(event.channel);
}
async function share(description) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 6000);
      peer.onicegatheringstatechange = () => {
        if (peer.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      };
    });
  }
  el('local').value = JSON.stringify(peer.localDescription);
  el('share').hidden = false;
  el('caption').textContent = description.type === 'offer' ? '把邀请发给另一台设备，然后在上方粘贴回信。' : '把回信发回发起端，保持本页打开。';
  status(el('caption').textContent);
}
action('create', async () => {
  connect();
  peer.addTransceiver('video',{direction:'sendrecv'});
  bind(peer.createDataChannel('relayfield'));
  await share(await peer.createOffer());
});
action('copy', async () => {
  el('local').select();
  await navigator.clipboard.writeText(el('local').value);
  status('已复制，请通过私聊发给另一台设备。');
});
action('accept', async () => {
  const raw = el('remote').value.trim();
  if (raw.length > 32000) throw new Error('配对信息过长');
  const data = JSON.parse(raw);
  const expected = peer ? 'answer' : 'offer';
  if (data.type !== expected || typeof data.sdp !== 'string') throw new Error('请检查配对信息的方向。');
  if (!peer) connect();
  await peer.setRemoteDescription(data);
  if (expected === 'offer') {
    const video = peer.getTransceivers()[0];
    if (video?.receiver.track.kind !== 'video') throw new Error('请两端刷新后重新配对。');
    video.direction = 'sendrecv';
    await share(await peer.createAnswer());
  }
  else status('正在连接…');
});
function showVideo() {
  if (!approved || !remoteApproved || !remoteVideo || remoteVideo.muted) return;
  el('screen').srcObject = new MediaStream([remoteVideo]);
  el('screen').hidden = false;
}
function ready() {
  if (approved && remoteApproved) {
    el('display').hidden = !navigator.mediaDevices?.getDisplayMedia;
    showVideo();
  }
  if (!approved || !remoteApproved) return;
  el('status').textContent = '已连接';
  el('verify').hidden = true;
  el('sendbox').hidden = false;
  status('文字、任务和文件将直接发到已配对设备。');
}
function bind(pipe) {
  if (channel) return pipe.close();
  channel = pipe;
  pipe.binaryType = 'arraybuffer';
  pipe.onopen = async () => {
    const fingerprints = [peer.localDescription, peer.remoteDescription].map(d =>
      d.sdp.match(/a=fingerprint:sha-256 ([a-f0-9:]+)/i)[1].toUpperCase()).sort();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fingerprints.join('|')));
    el('digits').textContent = String(new DataView(digest).getUint32(0) % 1000000).padStart(6,'0');
    el('pair').hidden = true;
    el('verify').hidden = false;
    status('请当面或通过已知联系方式核对数字。');
  };
  pipe.onclose = () => {
    endShare();
    el('display').hidden = el('screen').hidden = true;
    peer.close();
    el('status').textContent = '已断开';
    el('send').disabled = el('pick').disabled = true;
    status('连接已关闭。需要重新配对时，请断开并清空。');
  };
  pipe.onmessage = event => {
    try { receive(event.data); }
    catch { pipe.close(); incoming = null; }
  };
}
el('confirm').onclick = () => {
  channel.send(JSON.stringify({kind:'approve'}));
  approved = true;
  el('confirm').disabled = true;
  status('等待另一端确认。');
  ready();
};
function card(title) {
  const item = document.createElement('article');
  item.textContent = title;
  el('items').prepend(item);
  return item;
}
function translationButton(item, text) {
  if (!window.Translator) return;
  const direction = document.createElement('select');
  direction.setAttribute('aria-label','翻译方向');
  direction.add(new Option('英文 → 中文','en'));
  direction.add(new Option('中文 → 英文','zh'));
  direction.value = /[\u4e00-\u9fff]/.test(text) ? 'zh' : 'en';
  const button = document.createElement('button');
  button.className = 'soft';
  button.textContent = '本机翻译 · 首次可能下载语言包';
  const result = document.createElement('div');
  button.onclick = async () => {
    const sourceLanguage = direction.value;
    const targetLanguage = sourceLanguage === 'zh' ? 'en' : 'zh';
    button.disabled = direction.disabled = true;
    result.textContent = '正在准备本机翻译…';
    let translator;
    try {
      translator = await window.Translator.create({sourceLanguage,targetLanguage});
      const translated = await translator.translate(text);
      result.textContent = translated;
      const reply = document.createElement('button');
      reply.textContent = '放入草稿';
      reply.onclick = () => {
        const field = el('message');
        if (translated.length > field.maxLength || field.value.trim()) {
          status('草稿非空或译文过长，请手动复制。');
          return;
        }
        field.value = translated;
        field.focus();
      };
      result.append(reply);
    } catch {
      result.textContent = '本机翻译不可用，请复制原文到 Relayfield 翻译。';
    } finally {
      translator?.destroy();
      button.disabled = direction.disabled = false;
    }
  };
  item.append(direction,button,result);
}
function receive(data) {
  if (typeof data === 'string') {
    if (data.length > 16000) throw new Error();
    const info = JSON.parse(data);
    if (info.kind === 'approve') { remoteApproved = true; ready(); return; }
    if (!approved || !remoteApproved) throw new Error();
    if (info.kind === 'screen-off') {
      el('screen').hidden = true;
      el('screen').srcObject = null;
      return;
    }
    if (info.kind === 'screen-on') return showVideo();
    if (info.kind === 'file') {
      if (incoming || !Number.isSafeInteger(info.size) || info.size < 1 || info.size > limit ||
          typeof info.name !== 'string' || info.name.length > 255) throw new Error();
      incoming = {name:info.name,size:info.size,bytes:0,chunks:[]};
      return;
    }
    if (!['text','task'].includes(info.kind) || typeof info.text !== 'string' || info.text.length > 3000) throw new Error();
    const item = card((info.kind === 'task' ? '待办' : '收到') + '\n' + info.text);
    const copy = document.createElement('button');
    copy.textContent = '复制';
    copy.onclick = async () => { await navigator.clipboard.writeText(info.text); copy.textContent = '已复制'; };
    item.append(copy);
    translationButton(item, info.text);
    return;
  }
  if (!incoming || !data.byteLength || incoming.bytes + data.byteLength > incoming.size) throw new Error();
  incoming.chunks.push(data);
  incoming.bytes += data.byteLength;
  if (incoming.bytes === incoming.size) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(incoming.chunks,{type:'application/octet-stream'}));
    urls.add(link.href);
    link.download = incoming.name;
    link.textContent = '保存 ' + incoming.name;
    card('收到文件 · ' + incoming.size + ' B\n').append(link);
    incoming = null;
  }
}
action('send', () => {
  const text = el('message').value.trim();
  if (!text) return;
  channel.send(JSON.stringify({kind:el('kind').value,text}));
  card('已发出\n' + text);
  el('message').value = '';
});
el('pick').onclick = () => el('file').click();
el('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!file.size || file.size > limit) return status('请选择非空且不超过 16 MiB 的文件。');
  el('pick').disabled = true;
  const progress = el('progress');
  progress.hidden = false;
  progress.max = file.size;
  try {
    channel.send(JSON.stringify({kind:'file',name:file.name,size:file.size}));
    for (let offset = 0; offset < file.size; offset += 16384) {
      while (channel.bufferedAmount > 262144) {
        if (channel.readyState !== 'open') throw new Error();
        await new Promise(resolve => setTimeout(resolve,30));
      }
      const part = await file.slice(offset,offset+16384).arrayBuffer();
      channel.send(part);
      progress.value = offset + part.byteLength;
    }
    card('已发出 · ' + file.name);
  } catch { channel.close(); status('发送中断，请重新配对。'); }
  finally { progress.hidden = true; el('pick').disabled = false; }
};
