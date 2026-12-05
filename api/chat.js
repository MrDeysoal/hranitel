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

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const messages = body.messages || [];
    const model = body.model || 'llama-3.3-70b-versatile';

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.5,
        max_tokens: 600
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || 'Ошибка Groq API' });
    }

    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Внутренняя ошибка сервера' });
  }
};
