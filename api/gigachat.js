import https from 'node:https';
import crypto from 'node:crypto';

const agent = new https.Agent({ rejectUnauthorized: false });

function sberRequest(url, options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { ...options, agent }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve({ status: res.statusCode || 500, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const authKey = (req.headers['x-gigachat-key'] || process.env.GIGACHAT_KEY || '').trim();
  if (!authKey) {
    return res.status(400).json({ error: 'Не задан GIGACHAT_KEY в переменных окружения Vercel' });
  }

  try {
    const tokenRes = await sberRequest(
      'https://ngw.devices.sberbank.ru:9443/api/v2/oauth',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          RqUID: crypto.randomUUID(),
          Authorization: 'Basic ' + authKey,
        },
      },
      'scope=GIGACHAT_API_PERS'
    );

    const tokenData = JSON.parse(tokenRes.body || '{}');
    if (!tokenData.access_token) {
      return res.status(tokenRes.status).json({ error: 'Ошибка токена Сбера', details: tokenData });
    }

    if (req.method === 'GET') {
      return res.status(200).json({ ok: true, status: 'GigaChat Proxy Ready' });
    }

    const payload = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    const chatRes = await sberRequest(
      'https://gigachat.devices.sberbank.ru/api/v2/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: 'Bearer ' + tokenData.access_token,
        },
      },
      payload
    );

    res.status(chatRes.status).setHeader('Content-Type', 'application/json');
    return res.send(chatRes.body);
  } catch (err) {
    return res.status(502).json({ error: err.message || 'Ошибка соединения со Сбером' });
  }
}
