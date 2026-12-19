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
  await page.locator('#message').fill('把 Codex 产物交给 ChatGPT review 并回传');
  await page.locator('#send').click();
  await page.locator('#handoff.active').waitFor();
  assert.match(await page.locator('#review-prompt').inputValue(),/Codex/);
  console.log('Typed handoff task routed to the workflow');
 } finally { await instance.close(); await fs.rm(data, { recursive: true, force: true }); }
})().catch(error=>{console.error(error.message);process.exitCode=1});
