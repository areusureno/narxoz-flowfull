// Vercel Serverless Function: /api/du-status — Live DU Up-Detector (быстрый пинг du.narxoz.kz с замером мс)
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method === 'OPTIONS') return res.status(200).json({ ok: true });

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const r = await fetch('https://du.narxoz.kz/', {
      method: 'HEAD',
      redirect: 'manual',
      signal: controller.signal,
      headers: { 'User-Agent': 'NarxozFlow-Monitor/4.0' },
    });
    clearTimeout(timer);
    const latencyMs = Date.now() - started;
    const ok = r.status >= 200 && r.status < 500;
    const status = !ok ? 'down' : latencyMs > 2200 ? 'slow' : 'up';
    return res.status(200).json({ ok, status, httpStatus: r.status, latencyMs, checkedAt: Date.now() });
  } catch (err) {
    clearTimeout(timer);
    return res.status(200).json({
      ok: false,
      status: 'down',
      httpStatus: 0,
      latencyMs: Date.now() - started,
      error: String(err?.name === 'AbortError' ? 'Timeout' : (err?.message || 'Unreachable')),
      checkedAt: Date.now(),
    });
  }
}
