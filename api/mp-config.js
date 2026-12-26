/**
 * Vercel Serverless Function: serves the configured multiplayer WebSocket endpoint
 * from server-side environment variables (zero hardcoded URLs or secrets in client code).
 */
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ configured: false, endpoint: '' });
    return;
  }

  const raw = String(process.env.MP_WS_ENDPOINT || '').trim();
  const valid = raw.startsWith('wss://') || raw.startsWith('ws://');

  if (!valid) {
    res.status(200).json({ configured: false, endpoint: '' });
    return;
  }

  res.status(200).json({
    configured: true,
    endpoint: raw.replace(/\/$/, '')
  });
};
