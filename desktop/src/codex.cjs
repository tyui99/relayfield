const { spawn } = require('node:child_process');
const readline = require('node:readline');

class CodexSession {
  constructor(executable = 'codex') {
    this.child = spawn(executable, ['app-server', '--listen', 'stdio://'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    this.pending = new Map();
    this.nextId = 1;
    this.closed = false;
    this.ready = readline.createInterface({ input: this.child.stdout });
    this.ready.on('line', line => {
      let message;
      try { message = JSON.parse(line); } catch { return; }
      if (message.id !== undefined && this.pending.has(message.id)) {
        const entry = this.pending.get(message.id);
        this.pending.delete(message.id);
        clearTimeout(entry.timer);
        if (message.error) entry.reject(new Error(message.error.message || 'Codex request failed'));
        else entry.resolve(message.result);
      } else if (message.id !== undefined && message.method) {
        // This client never silently accepts server-side tool approval requests.
        this.child.stdin.write(JSON.stringify({ id: message.id, error: { code: -32601, message: 'Approval requires the Codex client' } }) + '\n');
      }
    });
    const fail = error => {
      this.closed = true;
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(error);
      }
      this.pending.clear();
    };
    this.child.on('error', () => fail(new Error('Codex executable unavailable. Configure the installed CLI in Settings.')));
    this.child.on('exit', () => fail(new Error('Codex App Server closed')));
    this.child.stdin.on('error', () => fail(new Error('Codex App Server communication failed')));
  }
  request(method, params) {
    if (this.closed) return Promise.reject(new Error('Codex connection closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Codex request timed out'));
      }, 30000);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
    });
  }
  async initialize() {
    await this.request('initialize', { clientInfo: { name: 'adaptive-desktop', version: '0.1.0' } });
    this.child.stdin.write('{"method":"initialized"}\n');
  }
  async list(searchTerm = '') {
    const result = await this.request('thread/list', { limit: 30, useStateDbOnly: true, searchTerm: searchTerm || undefined });
    return (result.data || []).map(thread => ({
      id: thread.id, title: thread.name || thread.preview || 'Untitled', status: thread.status?.type || 'unknown'
    }));
  }
  async read(threadId) {
    const { thread } = await this.request('thread/read', { threadId, includeTurns: true });
    const turns = thread.turns || [];
    const messages = turns.flatMap(turn => (turn.items || []).filter(item =>
      item.type === 'agentMessage' && typeof item.text === 'string').map(item => item.text));
    return { id: thread.id, title: thread.name || 'Codex thread', latest: messages.at(-1) || '', cwd: thread.cwd,
      active: thread.status?.type === 'active' || turns.at(-1)?.status === 'inProgress' };
  }
  async send(threadId, text) {
    const thread = await this.read(threadId);
    if (thread.active) throw new Error('The selected Codex thread is active. Wait for its current turn to finish.');
    await this.request('thread/resume', { threadId });
    return this.request('turn/start', { threadId, input: [{ type: 'text', text }] });
  }
  close() { if (!this.closed) this.child.kill(); }
}

module.exports = { CodexSession };
