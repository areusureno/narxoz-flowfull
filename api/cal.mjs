// Vercel Serverless Proxy: Живая подписка на календарь Narxoz Flow (webcal://narxoz-flow.vercel.app/api/cal?token=...)
// Проксирует в Supabase Edge Function `calendar-feed`, не требует секретов на Vercel!

const EDGE_CAL_URL = 'https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/calendar-feed';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const token = String(req.query?.token || '').trim();
  if (!token || token.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(token)) {
    return res.status(400).send('Invalid calendar token');
  }

  try {
    const upstream = await fetch(`${EDGE_CAL_URL}?token=${encodeURIComponent(token)}`, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
    });
    const text = req.method === 'HEAD' ? '' : await upstream.text();
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="narxoz-flow.ics"');
    res.setHeader('Cache-Control', 'public, max-age=900');
    return res.status(upstream.status).send(text);
  } catch (err) {
    return res.status(502).send(`Calendar feed unavailable: ${err?.message || 'upstream error'}`);
  }
}
