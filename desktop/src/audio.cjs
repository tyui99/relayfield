function endpoint(value, route) {
  const url = new URL(value);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Configure a local loopback model endpoint, such as http://127.0.0.1:38902/v1.');
  }
  return url.href.replace(/\/$/, '') + route;
}

async function transcribe(bytes, base, model) {
  if (bytes.byteLength < 44 || bytes.byteLength > 15 * 1024 * 1024) throw new Error('Invalid or oversized recording');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'recording.wav');
  form.append('model', model || 'Qwen/Qwen3-ASR-0.6B');
  const response = await fetch(endpoint(base, '/audio/transcriptions'), {
    method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error('Local ASR returned HTTP ' + response.status);
  const result = await response.json();
  if (typeof result.text !== 'string') throw new Error('ASR did not return text');
  return result.text.trim();
}

module.exports = { endpoint, transcribe };
