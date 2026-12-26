/**
 * Vercel Serverless Function: serves public Firebase Web SDK configuration
 * strictly from server-side environment variables so zero keys are hardcoded in source.
 */
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ configured: false });
    return;
  }

  const apiKey = process.env.FIREBASE_API_KEY || '';
  const projectId = process.env.FIREBASE_PROJECT_ID || '';
  const appId = process.env.FIREBASE_APP_ID || '';

  if (!apiKey || !projectId || !appId) {
    res.status(200).json({ configured: false });
    return;
  }

  res.status(200).json({
    configured: true,
    databaseId: process.env.FIREBASE_DATABASE_ID || 'default',
    config: {
      apiKey,
      authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
      projectId,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
      messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
      appId
    }
  });
}
