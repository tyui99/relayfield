const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
(async()=>{
 const data = await fs.mkdtemp(path.join(os.tmpdir(), 'relayfield-model-'));
 const instance=await electron.launch({args:[path.join(__dirname,'..'), '--user-data-dir=' + data]});
 try {
  const page=await instance.firstWindow();
  await page.locator('#message').fill('What is seven plus eight? Answer with only the number.');
  await page.locator('#send').click();
  await page.locator('#local-result').waitFor({timeout:30000});
  const text=await page.locator('#local-answer').innerText();
  assert.match(text,/15/);
  assert.match(await page.locator('#result-metrics').innerText(), /ms|s/);
  await page.locator('[data-view=activity]').click();
  await page.getByText('完成', {exact:true}).waitFor();
  await page.locator('[data-view=home]').click();
  console.log('Native UI to local model and task journal passed');
  const red = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 384; canvas.height = 256;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ff0000'; context.fillRect(0, 0, 384, 256);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#visual-file').setInputFiles({name:'red-fixture.png',mimeType:'image/png',buffer:Buffer.from(red,'base64')});
  await page.locator('#visual-selection').waitFor();
  await page.locator('#message').fill('What is the dominant color of this image? Answer in one word.');
  await page.locator('#send').click();
  await page.locator('#local-result').waitFor({timeout:90000});
  assert.match(await page.locator('#local-answer').textContent(), /red/i);
  await page.locator('[data-view=activity]').click();
  await page.getByText('视觉分析',{exact:true}).waitFor();
  await page.locator('[data-view=home]').click();
  await page.locator('#clear-visual').click();
  console.log('Native UI to real vision model passed');
  await page.locator('#message').fill('把 Codex 产物交给 ChatGPT review 并回传');
  await page.locator('#send').click();
  await page.locator('#handoff.active').waitFor();
  assert.match(await page.locator('#review-prompt').inputValue(),/Codex/);
  console.log('Typed handoff task routed to the workflow');
 } finally { await instance.close(); await fs.rm(data, { recursive: true, force: true }); }
})().catch(error=>{console.error(error.message);process.exitCode=1});
