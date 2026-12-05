module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Groq-Key');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const apiKey = (req.headers['x-groq-key'] || process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(400).json({ error: 'Не задан GROQ_API_KEY в Environment Variables на Vercel' });
  }

  async function getAvailableModels() {
    const r = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { 'Authorization': `Bearer ${apiKey}` }
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      throw new Error(d.error?.message || `Ошибка списка моделей (HTTP ${r.status})`);
    }
    const allIds = (d.data || []).map(m => m.id);
    const chatIds = allIds.filter(
      id => !/whisper|guard|tts|embed|vision|orpheus|audio|speech|safeguard/i.test(id)
    );
    chatIds.sort((a, b) => {
      const score = (id) => {
        if (/70b|120b|llama-4|gpt-oss|kimi/i.test(id)) return 1;
        if (/qwen|32b|27b|17b|gemma/i.test(id)) return 2;
        return 3;
      };
      return score(a) - score(b);
    });
    return { allIds, chatIds };
  }

  if (req.method === 'GET') {
    try {
      const { chatIds } = await getAvailableModels();
      return res.status(200).json({
        ok: true,
        status: 'Groq Proxy Ready',
        models: chatIds
      });
    } catch (err) {
      return res.status(502).json({ error: err.message });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  async function askGroq(modelName, messages) {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: modelName,
        messages,
        temperature: 0.45,
        max_tokens: 2800
      })
    });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data: d };
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const messages = Array.isArray(body.messages) ? body.messages : [];

    const { allIds, chatIds } = await getAvailableModels();
    if (!chatIds.length) {
      return res.status(400).json({
        error: `В вашем аккаунте Groq нет доступных чат-моделей (найдено: ${allIds.join(', ') || 'пусто'}).`
      });
    }

    const candidates = [];
    if (body.model && body.model !== 'auto' && chatIds.includes(body.model)) {
      candidates.push(body.model);
    }
    for (const id of chatIds) {
      if (!candidates.includes(id)) candidates.push(id);
      if (candidates.length >= 4) break;
    }

    let lastResult = null;
    for (const candidate of candidates) {
      lastResult = await askGroq(candidate, messages);
      if (lastResult.ok) {
        return res.status(200).json(lastResult.data);
      }
    }

    return res.status(lastResult?.status || 400).json({
      error: `${lastResult?.data?.error?.message || 'Ошибка Groq API'} (проверены: ${candidates.join(', ')})`
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Внутренняя ошибка сервера' });
  }
};
