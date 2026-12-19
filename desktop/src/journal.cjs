const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

class TaskJournal {
  constructor(file) {
    this.file = file;
    this.rows = [];
    this.pending = Promise.resolve();
  }
  async load() {
    try {
      const rows = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (Array.isArray(rows)) this.rows = rows.slice(0, 100).map(row => ({
        ...row, status: row.status === 'running' ? 'interrupted' : row.status
      }));
    } catch (error) {
      if (error.code === 'ENOENT') return;
      if (!(error instanceof SyntaxError)) throw error;
      await fs.rename(this.file, this.file + '.corrupt-' + Date.now());
    }
  }
  list() { return this.rows.map(row => ({ ...row })); }
  async save() {
    const snapshot = JSON.stringify(this.rows, null, 2);
    this.pending = this.pending.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const temp = this.file + '.tmp';
      await fs.writeFile(temp, snapshot, { mode: 0o600 });
      await fs.rename(temp, this.file);
    });
    await this.pending;
  }
  async start(kind) {
    const row = { id: randomUUID(), kind, status: 'running', startedAt: Date.now(), endedAt: null };
    this.rows.unshift(row);
    this.rows = this.rows.slice(0, 100);
    await this.save();
    return row.id;
  }
  async finish(id, status) {
    if (!['succeeded','failed','cancelled','interrupted'].includes(status)) throw new Error('Invalid task status');
    const row = this.rows.find(item => item.id === id);
    if (!row || row.status !== 'running') return;
    row.status = status;
    row.endedAt = Date.now();
    await this.save();
  }
  async clear() {
    this.rows = this.rows.filter(row => row.status === 'running');
    await this.save();
  }
}

module.exports = { TaskJournal };
