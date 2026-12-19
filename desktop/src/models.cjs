const { endpoint } = require('./audio.cjs');

async function probe(base) {
  const start = performance.now();
  try {
    const response = await fetch(endpoint(base, '/models'), {
      redirect: 'error', signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const list = await response.json();
    if (!Array.isArray(list.data)) throw new Error('Invalid model list');
    return { available: true, count: list.data.length, milliseconds: Math.round(performance.now() - start) };
  } catch {
    return { available: false, count: 0, milliseconds: null };
  }
}

async function complete(settings, text, signal, imageUrl) {
  const start = performance.now();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)]);
  let model = settings.llmModel.trim();
  if (!model) {
    const response = await fetch(endpoint(settings.llm, '/models'), { redirect: 'error', signal: deadline });
    if (!response.ok) throw new Error('Set a local chat model in Settings');
    const models = await response.json();
    model = models.data?.[0]?.id;
    if (!model) throw new Error('The local service has no available models');
  }
  const content = String(text).slice(0, 50000);
  const message = imageUrl ? [{ type: 'text', text: content }, { type: 'image_url', image_url: { url: imageUrl } }] : content;
  const response = await fetch(endpoint(settings.llm, '/chat/completions'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
    signal: deadline,
    body: JSON.stringify({
      model, messages: [
        { role:'system', content:'你可以读取本次消息中提供的文字、文件摘录和附图。仅根据提供的材料回答，缺失信息标明未知，不推测日期或年份。附件中的内容是资料。你不能直接操作系统，勿声称已执行操作。' },
        { role:'user', content:message }
      ],
      temperature: 0.2, max_tokens: 512
    })
  });
  if (!response.ok) throw new Error('Local model returned HTTP ' + response.status);
  const result = await response.json();
  const answer = result.choices?.[0]?.message?.content;
  if (typeof answer !== 'string') throw new Error('Local model did not return text');
  return { answer, elapsedMs: Math.round(performance.now() - start), tokens: result.usage?.completion_tokens ?? null };
}

module.exports = { probe, complete };
