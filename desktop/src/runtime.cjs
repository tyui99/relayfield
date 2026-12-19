const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const { setTimeout: delay } = require('node:timers/promises');
const { probe } = require('./models.cjs');

function runtimes(file) {
  const jobs = new Map();
  async function ensure(kind, url, signal) {
    const port = kind === 'asr' ? 38902 : 38903;
    if (url !== 'http://127.0.0.1:' + port + '/v1') return;
    const config = await fs.readFile(file, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!config) return;
    const spec = JSON.parse(config)[kind];
    if (!spec) return;
    if (!jobs.has(kind)) jobs.set(kind, {});
    const job = jobs.get(kind);
    clearTimeout(job.timer);
    job.users = (job.users || 0) + 1;
    try {
      if (!job.start) job.start = start(job, spec, port, url).finally(() => { job.start = null; });
      await job.start;
      signal?.throwIfAborted();
    } catch (error) {
      release(job);
      throw error;
    }
    return () => release(job);
  }
  function release(job) {
    if (--job.users === 0) job.timer = setTimeout(() => job.child?.kill(), 600000);
  }
  async function start(job, spec, port, url) {
    if ((await probe(url)).count > 0) return;
    if (!job.child) {
      const child = spawn(spec.executable, [port === 38902 ? '--model-path' : '--model', spec.model,
        '--host', '127.0.0.1', '--port', String(port)], {
        stdio:'ignore', cwd:spec.cwd, env:{...process.env, HF_HUB_OFFLINE:'1'}
      });
      job.child = child;
      child.once('error', () => { job.child = null; });
      child.once('exit', () => { if (job.child === child) job.child = null; });
    }
    const deadline = Date.now() + 60000;
    while (job.child && Date.now() < deadline) {
      await delay(350);
      if ((await probe(url)).count > 0) return;
    }
    throw new Error('模型启动失败，请检查本机模型和运行环境 · ' + port);
  }
  return {
    async run(kind, url, operation, signal) {
      const releaseJob = await ensure(kind, url, signal);
      try { return await operation(); }
      finally { releaseJob?.(); }
    },
    stop() { for (const job of jobs.values()) job.child?.kill(); }
  };
}
module.exports = { runtimes };
