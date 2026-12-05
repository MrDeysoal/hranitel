module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Groq-Key');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const apiKey = (req.headers['x-groq-key'] || process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(400).json({ error: 'Не задан GROQ_API_KEY в Environment Variables на Vercel' });
  }

  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, status: 'Groq Proxy Ready' });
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
        temperature: 0.5,
        max_tokens: 1400
      })
    });
    const d = await r.json();
    return { ok: r.ok, status: r.status, data: d };
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const messages = body.messages || [];
    let model = body.model || 'qwen/qwen3-32b';

    let result = await askGroq(model, messages);

    // Если модель устарела или недоступна — автоматически берём актуальную модель из аккаунта Groq
    const errMsg = String(result.data?.error?.message || '');
    if (!result.ok && /does not exist|decommissioned|not found|access/i.test(errMsg)) {
      const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` }
      });
      const modelsData = await modelsRes.json();
      const list = (modelsData.data || [])
        .map(m => m.id)
        .filter(id => !/whisper|guard|tts|embed|vision|orpheus/i.test(id));

      const preferred =
        list.find(id => /qwen/i.test(id)) ||
        list.find(id => /gpt-oss-120b/i.test(id)) ||
        list.find(id => /llama.*70b|llama-4/i.test(id)) ||
        list[0];

      if (preferred) {
        result = await askGroq(preferred, messages);
      }
    }

    if (!result.ok) {
      return res.status(result.status).json({ error: result.data?.error?.message || 'Ошибка Groq API' });
    }

    return res.status(200).json(result.data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Внутренняя ошибка сервера' });
  }
};
