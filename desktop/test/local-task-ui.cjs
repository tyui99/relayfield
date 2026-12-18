const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
(async()=>{
 const instance=await electron.launch({args:[path.join(__dirname,'..')]});
 try {
  const page=await instance.firstWindow();
  await page.locator('#message').fill('What is seven plus eight? Answer with only the number.');
  await page.locator('#send').click();
  await page.locator('#local-result').waitFor({timeout:30000});
  const text=await page.locator('#local-answer').innerText();
  assert.match(text,/15/);
  console.log('Native UI to local model passed');
  await page.locator('#message').fill('把 Codex 产物交给 ChatGPT review 并回传');
  await page.locator('#send').click();
  await page.locator('#handoff.active').waitFor();
  assert.match(await page.locator('#review-prompt').inputValue(),/Codex/);
  console.log('Typed handoff task routed to the workflow');
 } finally { await instance.close(); }
})().catch(error=>{console.error(error.message);process.exitCode=1});
