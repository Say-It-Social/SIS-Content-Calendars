// Reads the hub's Firestore from a Vercel function with a Google service account,
// using only Node's own crypto and fetch (the repo installs no packages at its root).
// Env: FIREBASE_SERVICE_ACCOUNT holds a JSON key for a Google Cloud service account that has only
// the "Cloud Datastore Viewer" role, so the key can read the hub's records but never change them.
const crypto = require('node:crypto');

let cached = null; // { token, exp, projectId }
let pending = null; // one sign-in shared by reads that start together

function serviceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw Object.assign(new Error('FIREBASE_SERVICE_ACCOUNT is not set in Vercel.'), { status: 503 });
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key || !sa.project_id) throw Object.assign(new Error('FIREBASE_SERVICE_ACCOUNT is not a service account key.'), { status: 503 });
  return sa;
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return cached;
  if (!pending) pending = signIn(now).finally(() => { pending = null; });
  return pending;
}

async function signIn(now) {
  const sa = serviceAccount();
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  // Firestore has no read-only scope; the account's Viewer role is what keeps it read-only.
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = b64url(crypto.createSign('RSA-SHA256').update(`${header}.${claim}`).sign(sa.private_key));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claim}.${sig}` }),
  });
  if (!res.ok) throw new Error(`Google sign-in for the service account failed (${res.status}).`);
  const j = await res.json();
  cached = { token: j.access_token, exp: now + (j.expires_in || 3600), projectId: sa.project_id };
  return cached;
}

/** Firestore's typed values to plain values. */
function plain(v) {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(plain);
  if ('mapValue' in v) return fields(v.mapValue.fields || {});
  return null;
}
const fields = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, plain(v)]));

/** Every document in a top-level collection, as { id, ...data }. */
async function listCollection(name) {
  const { token, projectId } = await accessToken();
  const out = [];
  let pageToken = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${name}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Reading ${name} failed (${res.status}).`);
    const j = await res.json();
    for (const d of j.documents || []) out.push({ id: d.name.split('/').pop(), ...fields(d.fields) });
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

module.exports = { listCollection, plain, fields };
