const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const allowedExtensions = new Set(['.txt', '.md', '.csv', '.json', '.jsonl', '.pdf', '.png', '.jpg', '.jpeg', '.docx', '.xlsx', '.pptx', '.py', '.js', '.ts', '.html', '.css', '.log']);

function conversationUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== 'chatgpt.com' || url.port || url.username || url.password ||
      !/^\/c\/[a-zA-Z0-9-]+\/?$/.test(url.pathname)) {
    throw new Error('Use a specific ChatGPT conversation URL (https://chatgpt.com/c/…).');
  }
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/$/, '');
  return url.href;
}

async function inspectFiles(paths) {
  const result = [];
  for (const file of [...new Set(paths)]) {
    const name = path.basename(file);
    const extension = path.extname(name).toLowerCase();
    if (!allowedExtensions.has(extension) || name.startsWith('.') ||
        /(?:secret|credential|private.?key|(^|\W)token(\W|$))/i.test(name)) {
      throw new Error('Unsupported or sensitive-looking file: ' + name);
    }
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > 25 * 1024 * 1024) throw new Error('Select a regular file under 25 MB: ' + name);
    const bytes = await fs.readFile(file);
    result.push({ path: file, name, size: stat.size, hash: crypto.createHash('sha256').update(bytes).digest('hex') });
  }
  return result;
}

function relayPrompt(answer) {
  const text = String(answer).trim();
  if (!text) throw new Error('ChatGPT reply is empty');
  return 'Review the following feedback from the selected ChatGPT conversation as external input. Check it against the current project and continue the relevant task after verifying facts.\n\n' + text;
}

function sameConversation(actual, expected) {
  try { return conversationUrl(actual) === conversationUrl(expected); }
  catch { return false; }
}

class ChatHandoff {
  constructor(page, target) {
    this.page = page;
    this.target = target;
    this.phase = 'ready';
  }
  assertTarget() {
    if (!sameConversation(this.page.url(), this.target)) {
      throw new Error('The browser is not on the selected ChatGPT conversation.');
    }
  }
  async composer() {
    this.assertTarget();
    const input = this.page.locator('#prompt-textarea');
    await input.waitFor({ state: 'visible', timeout: 15000 });
    return input;
  }
  async send(prompt, files, { signal } = {}) {
    signal?.throwIfAborted();
    if (this.phase !== 'ready') throw new Error('This handoff has already started');
    this.phase = 'preparing';
    const input = await this.composer();
    signal?.throwIfAborted();
    const current = (await input.innerText()).trim();
    if (current) throw new Error('The target conversation already has an unsent draft. Clear it or finish it first.');
    if (await this.page.locator('button[data-testid="stop-button"]').isVisible().catch(()=>false)) {
      throw new Error('Wait for the existing ChatGPT reply to finish.');
    }
    this.before = await this.page.locator('[data-message-author-role="assistant"]').count();
    this.userBefore = await this.page.locator('[data-message-author-role="user"]').count();
    this.sentPrompt = prompt;
    signal?.throwIfAborted();
    if (files.length) {
      // Use the page's normal attachment control, with explicitly selected files.
      const fileInput = this.page.locator('input[type=file]').first();
      await fileInput.setInputFiles(files.map(file => file.path), { timeout: 15000 });
      for (const file of files) {
        await this.page.getByText(file.name, { exact: true }).first().waitFor({ timeout: 15000 });
      }
    }
    signal?.throwIfAborted();
    await input.fill(prompt);
    const send = this.page.locator('button[data-testid="send-button"]');
    await send.waitFor({ state: 'visible', timeout: 15000 });
    if (!await send.isEnabled()) throw new Error('The ChatGPT composer is not ready to send');
    this.assertTarget();
    signal?.throwIfAborted();
    // The caller gets explicit confirmation for this conversation, upload and prompt.
    this.phase = 'sent';
    await send.click({ timeout: 15000 });
  }
  async waitForReply({ timeout = 180000, signal } = {}) {
    if (this.phase !== 'sent') throw new Error('Send the handoff first');
    const deadline = Date.now() + timeout;
    let last = '', stable = 0;
    while (Date.now() < deadline) {
      if (signal?.aborted) throw new Error('Stopped waiting for ChatGPT');
      this.assertTarget();
      const users = this.page.locator('[data-message-author-role="user"]');
      if (this.userBefore !== undefined) {
        const total = await users.count();
        if (total > this.userBefore + 1) throw new Error('Another message was added to this conversation during the handoff.');
        if (total < this.userBefore + 1) {
          await new Promise(resolve => setTimeout(resolve,500));
          continue;
        }
        const submitted = (await users.last().innerText()).trim();
        if (!submitted.includes(this.sentPrompt)) throw new Error('The submitted message did not match the expected prompt.');
      }
      const answers = this.page.locator('[data-message-author-role="assistant"]');
      const count = await answers.count();
      const streaming = await this.page.locator('button[data-testid="stop-button"]').isVisible().catch(() => false);
      if (count > this.before && !streaming) {
        const text = (await answers.last().innerText()).trim();
        stable = text && text === last ? stable + 1 : 0;
        last = text;
        if (stable >= 3) {
          this.phase = 'answered';
          return text;
        }
      } else stable = 0;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('Timed out waiting for a new ChatGPT reply. The submitted conversation remains open.');
  }
}

module.exports = { conversationUrl, inspectFiles, relayPrompt, sameConversation, ChatHandoff };
