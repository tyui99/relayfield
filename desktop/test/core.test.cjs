const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { conversationUrl, inspectFiles, relayPrompt, sameConversation, ChatHandoff } = require('../src/handoff.cjs');
const { endpoint } = require('../src/audio.cjs');

test('selected conversation is canonical and cannot be replaced by a lookalike', () => {
  assert.equal(conversationUrl('https://chatgpt.com/c/test-123?x=1'), 'https://chatgpt.com/c/test-123');
  assert.equal(sameConversation('https://chatgpt.com/c/test-123', 'https://chatgpt.com/c/test-123'), true);
  assert.equal(sameConversation('https://chatgpt.com/c/other', 'https://chatgpt.com/c/test-123'), false);
  for (const bad of ['https://chatgpt.com.evil.test/c/a', 'http://chatgpt.com/c/a', 'https://chatgpt.com/', 'https://x@chatgpt.com/c/a']) {
    assert.throws(() => conversationUrl(bad));
  }
});
test('only explicit regular files are inspected and changes alter hash', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'adaptive-files-'));
  const p = path.join(dir, 'public-result.md');
  await fs.writeFile(p, 'first');
  const first = await inspectFiles([p,p]);
  assert.equal(first.length, 1);
  assert.equal(first[0].size, 5);
  await fs.writeFile(p, 'second');
  assert.notEqual((await inspectFiles([p]))[0].hash, first[0].hash);
  const link = path.join(dir, 'link.md');
  await fs.symlink(p,link);
  await assert.rejects(() => inspectFiles([link]));
  await assert.rejects(() => inspectFiles([path.join(dir,'.env')]));
});
test('reply is forwarded as feedback and local ASR rejects arbitrary remote endpoints', () => {
  assert.match(relayPrompt('Fix test'), /external input[\s\S]*Fix test/);
  assert.throws(() => relayPrompt(''));
  assert.equal(endpoint('http://127.0.0.1:8999/v1','/audio/transcriptions'),'http://127.0.0.1:8999/v1/audio/transcriptions');
  assert.throws(() => endpoint('https://example.com/v1','/audio/transcriptions'));
});
test('handoff never accepts old assistant text or a different conversation', async () => {
  let count=1, streaming=true;
  const page={
    url: () => 'https://chatgpt.com/c/a',
    locator: selector => ({
      count: async () => count,
      isVisible: async () => streaming,
      last: () => ({ innerText: async () => 'new response' })
    })
  };
  const handoff=new ChatHandoff(page,'https://chatgpt.com/c/a');
  handoff.phase='sent';handoff.before=1;
  setTimeout(()=> {count=2;streaming=false},200);
  assert.equal(await handoff.waitForReply({timeout:5000}), 'new response');
  page.url=()=> 'https://chatgpt.com/c/b';
  assert.throws(()=>handoff.assertTarget());
});

test('linked artifacts are constrained to the selected workspace and explicit selection', async () => {
  const { linkedArtifacts, chooseArtifact } = require('../src/artifacts.cjs');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'adaptive-links-'));
  const child = path.join(dir,'result.md');
  await fs.writeFile(child,'safe');
  const list = await linkedArtifacts('[result](result.md) [external](../outside.md) [web](https://example.com/a.md)',dir);
  assert.equal(list.length,1);
  assert.equal(list[0].name,'result.md');
  assert.equal((await chooseArtifact(list,'0'))[0].name,'result.md');
  await assert.rejects(()=>chooseArtifact(list,'1'));
});

test('Codex return checks thread status and preserves the exact thread ID', async () => {
  const { CodexSession } = require('../src/codex.cjs');
  const calls=[];
  const stub={
    read: async id=>({id,active:false}),
    request: async (method,params)=>{calls.push({method,params});return {turn:{id:'fixture-turn'}}}
  };
  await CodexSession.prototype.send.call(stub,'fixture-id','Review feedback');
  assert.deepEqual(calls,[
    {method:'thread/resume',params:{threadId:'fixture-id'}},
    {method:'turn/start',params:{threadId:'fixture-id',input:[{type:'text',text:'Review feedback'}]}}
  ]);
  stub.read=async()=>({active:true});
  await assert.rejects(()=>CodexSession.prototype.send.call(stub,'fixture-id','Review feedback'));
  assert.equal(calls.length,2);
});
