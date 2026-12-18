const fs = require('node:fs/promises');
const path = require('node:path');
const { inspectFiles } = require('./handoff.cjs');

async function linkedArtifacts(text, cwd) {
  if (!cwd || !path.isAbsolute(cwd)) return [];
  const root = await fs.realpath(cwd).catch(() => null);
  if (!root) return [];
  const results = [];
  const candidates = String(text).matchAll(/\[[^\]\n]+\]\(<?([^\)\n]+?)>?\)/g);
  for (const match of candidates) {
    let target = match[1].replace(/:\d+$/, '');
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    const absolute = path.resolve(root, target);
    const actual = await fs.realpath(absolute).catch(() => null);
    if (!actual || actual !== absolute || !actual.startsWith(root + path.sep)) continue;
    const stat = await fs.stat(actual).catch(() => null);
    if (!stat?.isFile() || results.some(item => item.path === actual)) continue;
    // Select again before reading or uploading any linked file.
    results.push({ id: String(results.length), name: path.relative(root,actual), path: actual });
    if (results.length >= 20) break;
  }
  return results;
}
async function chooseArtifact(artifacts, id) {
  const selected = artifacts.find(item => item.id === id);
  if (!selected) throw new Error('Select an artifact from the chosen Codex thread');
  return inspectFiles([selected.path]);
}

module.exports = { linkedArtifacts, chooseArtifact };
