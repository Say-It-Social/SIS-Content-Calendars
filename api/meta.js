// GET /api/meta?action=accounts            the Facebook Pages (and linked Instagram accounts) the token can read
// GET /api/meta?action=pull&p=ig&ig=ID&month=YYYY-MM
// GET /api/meta?action=pull&p=fb&page=ID&month=YYYY-MM
// Only for people on the hub's Team page: the request carries their Firebase sign-in, which is checked by
// reading their own members record from Firestore with it (the database rules do the checking).
// It returns numbers for the Type numbers form to fill; the person checks them and presses Save there.
const { accounts, pullInstagram, pullFacebook, MetaError } = require('./_lib/meta');

const PROJECT = process.env.FIREBASE_PROJECT_ID || 'sayitsocial-calendar';

function emailOf(idToken) {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'));
    return payload.email_verified === true && typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
  } catch { return null; }
}

/** True when the sign-in is real and the person is on the Team page. Firestore rejects a forged or expired sign-in. */
async function isTeamMember(req) {
  const auth = String(req.headers.authorization || '');
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const email = idToken && emailOf(idToken);
  if (!email) return false;
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/members/${encodeURIComponent(email)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
  return res.ok;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'GET') throw new MetaError('Only GET is allowed.', 405);
    if (!(await isTeamMember(req))) throw new MetaError('Sign in to the hub as someone on the Team page to pull from Meta.', 401);
    const q = req.query || {};
    let body;
    if (q.action === 'accounts') body = { accounts: await accounts() };
    else if (q.action === 'pull' && q.p === 'ig') body = await pullInstagram(q.ig, String(q.month || ''));
    else if (q.action === 'pull' && q.p === 'fb') body = await pullFacebook(q.page, String(q.month || ''));
    else throw new MetaError('Unknown request.', 400);
    res.status(200).json(body);
  } catch (e) {
    const status = e instanceof MetaError ? e.status : 500;
    res.status(status).json({ error: e instanceof MetaError ? e.message : 'Something went wrong while asking Meta. Try again in a minute.' });
  }
};
