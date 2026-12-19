const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
(async () => {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), 'relayfield-ui-'));
  const instance = await electron.launch({ args: [path.join(__dirname,'..'), '--user-data-dir=' + data], timeout: 30000 });
  try {
    const page = await instance.firstWindow();
    await page.getByRole('heading', { name: '今天，想推进什么？' }).waitFor();
    await page.waitForFunction(() => document.querySelector('#llm-status').textContent !== '待检测');
    await page.screenshot({ path: 'test-output/home.png' });
    await page.getByRole('button', { name: '跨会话交接' }).click();
    await page.getByRole('heading', { name: '跨会话交接' }).waitFor();
    await page.screenshot({ path: 'test-output/handoff.png' });
    assert.equal(await page.getByRole('button', {name:'确认上传并发送'}).isEnabled(), false);
    await page.getByRole('button',{name:'任务记录'}).click();
    await page.getByRole('heading',{name:'任务记录'}).waitFor();
    await page.screenshot({path:'test-output/activity.png'});
    await page.getByRole('button',{name:'跨会话交接'}).click();
    await page.getByRole('button',{name:'读取会话'}).click();
    await page.waitForFunction(() => document.querySelector('#thread-select').options.length>1);
    await page.getByRole('button',{name:'设置',exact:true}).click();
    await page.getByRole('heading',{name:'设置',exact:true}).waitFor();
    await page.screenshot({path:'test-output/settings.png'});
    console.log('Native Electron windows, navigation, Codex listing and screenshots passed');
  } finally { await instance.close(); await fs.rm(data, { recursive: true, force: true }); }
})().catch(error=>{console.error(error.message);process.exitCode=1});
