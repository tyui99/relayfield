const { chromium } = require('playwright-core');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ChatHandoff, inspectFiles, relayPrompt } = require('../src/handoff.cjs');

test('browser attachment, send, delayed answer and relay', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route('https://chatgpt.com/c/fixture', route => route.fulfill({
      status: 200, contentType: 'text/html',
      body: `<div data-message-author-role="assistant">Old response</div>
      <input type="file" multiple id="files"><div id="attachments"></div>
      <div id="prompt-textarea" contenteditable="true" style="min-height:40px;border:1px solid"></div>
      <button data-testid="send-button">Send</button>
      <script>
      const f=document.getElementById('files');
      f.onchange=()=>{document.getElementById('attachments').textContent=f.files[0].name};
      document.querySelector('[data-testid=send-button]').onclick=()=>{
        const message=document.createElement('div');message.dataset.messageAuthorRole='user';message.textContent=document.getElementById('prompt-textarea').innerText;document.body.append(message);
        const stop=document.createElement('button');stop.dataset.testid='stop-button';stop.textContent='Stop';document.body.append(stop);
        const answer=document.createElement('div');answer.dataset.messageAuthorRole='assistant';answer.textContent='Reviewing…';document.body.append(answer);
        setTimeout(()=>{answer.textContent='Verify the regression and update the test.';stop.remove()},700);
      };
      </script>`
    }));
    await page.goto('https://chatgpt.com/c/fixture');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'adaptive-e2e-'));
    const file = path.join(dir,'synthetic-report.md');
    await fs.writeFile(file,'# Synthetic test\nTest result: pass');
    const handoff = new ChatHandoff(page,'https://chatgpt.com/c/fixture');
    await handoff.send('Review this fixture',await inspectFiles([file]));
    assert.equal(await page.locator('#attachments').innerText(),'synthetic-report.md');
    assert.equal(await page.locator('#prompt-textarea').innerText(),'Review this fixture');
    const text = await handoff.waitForReply({timeout:10000});
    assert.equal(text,'Verify the regression and update the test.');
    assert.match(relayPrompt(text), /Verify the regression/);
    assert.equal(handoff.phase,'answered');
    await page.reload();
    const memory = new ChatHandoff(page, 'https://chatgpt.com/c/fixture');
    await memory.send('Summarize my preferences', []);
    assert.equal(await page.locator('#attachments').innerText(), '');
    assert.match(await memory.waitForReply({timeout:10000}), /Verify the regression/);
  } finally { await browser.close(); }
});
