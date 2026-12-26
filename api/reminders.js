// GET /api/reminders?kind=tasks  -> each team member's morning task reminder, for n8n to send.
// Optional: &only=<email> to build one person's only (for a first test), &at=YYYY-MM-DD to try another day.
// This function only reads the hub's records and sends nothing; n8n sends the WhatsApp messages.
const { listCollection } = require('./_lib/firestore');
const { hasSecret } = require('./_lib/secret');
const { buildTaskDigest } = require('./_lib/taskDigest');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET.' });
  if (!process.env.REMINDERS_SECRET) return res.status(503).json({ error: 'REMINDERS_SECRET is not set in Vercel.' });
  if (!hasSecret(req)) return res.status(401).json({ error: 'Missing or wrong x-reminders-secret header.' });
  const kind = String(req.query.kind || '');
  try {
    if (kind === 'tasks') {
      const [tasks, members, clients] = await Promise.all([listCollection('tasks'), listCollection('members'), listCollection('clients')]);
      const at = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.at || '')) ? new Date(`${req.query.at}T06:00:00+05:30`) : new Date();
      return res.status(200).json(buildTaskDigest({ tasks, members, clients, now: at, only: String(req.query.only || '') }));
    }
    return res.status(400).json({ error: 'Unknown kind. Use kind=tasks.' });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message || 'Something went wrong.' });
  }
};
