const crypto = require('node:crypto');

/** True when the request carries the REMINDERS_SECRET header that n8n sends. */
function hasSecret(req) {
  const want = process.env.REMINDERS_SECRET || '';
  const got = String(req.headers['x-reminders-secret'] || '');
  if (want.length < 24 || got.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

module.exports = { hasSecret };
