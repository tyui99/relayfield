const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { TaskJournal } = require('../src/journal.cjs');
const { probe, complete } = require('../src/models.cjs');

test('journal persists only task metadata, recognizes interruption and preserves running work on clear', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'relayfield-journal-'));
  try {
    const file = path.join(dir, 'tasks.json');
    const journal = new TaskJournal(file);
    await journal.load();
    const [finished, active] = await Promise.all([journal.start('local'), journal.start('voice')]);
    await journal.finish(finished, 'succeeded');
    const restart = new TaskJournal(file);
    await restart.load();
    assert.equal(restart.list().find(row => row.id === active).status, 'interrupted');
    assert.equal(restart.list().find(row => row.id === finished).status, 'succeeded');
    assert.deepEqual(Object.keys(restart.list()[0]).sort(), ['endedAt','id','kind','startedAt','status']);
    await journal.clear();
    assert.deepEqual(journal.list().map(row => row.id), [active]);
    await journal.finish(active, 'cancelled');
    assert.equal(journal.list()[0].status, 'cancelled');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('model probe and completion use local endpoints, return timing and support abort', async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'fixture-model' }] }));
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      if (JSON.parse(body).messages[0].content === 'cancel') return;
      res.end(JSON.stringify({ choices: [{ message: { content: '15' } }], usage: { completion_tokens: 1 } }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const llm = `http://127.0.0.1:${server.address().port}/v1`;
  try {
    assert.equal((await probe(llm)).count, 1);
    assert.equal((await probe('https://example.com/v1')).available, false);
    const result = await complete({ llm, llmModel: '' }, 'seven plus eight', new AbortController().signal);
    assert.equal(result.answer, '15');
    assert.equal(result.tokens, 1);
    assert.ok(result.elapsedMs >= 0);
    const abort = new AbortController();
    const pending = complete({ llm, llmModel: '' }, 'cancel', abort.signal);
    abort.abort();
    await assert.rejects(pending, { name: 'AbortError' });
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
