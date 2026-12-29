import { useState } from 'react';
import { fmtMonth } from '../data/reports';
import { listMetaAccounts, pullFromMeta, saveClientMeta, type MetaAccount, type MetaPull } from '../data/metaPull';
import type { Client } from '../data/clients';

/**
 * The "Fill from Meta" bar at the top of Type numbers. The first time, the team picks which Facebook Page
 * (and its Instagram account) is this client's. After that one press fills the form; nothing is saved
 * until the person checks the boxes and presses Save.
 */
export default function MetaFill({ me, client, month, p, onFilled }: {
  me: string; client: Client; month: string; p: 'ig' | 'fb'; onFilled: (pull: MetaPull) => Promise<void>;
}) {
  const [choosing, setChoosing] = useState(false);
  const [accounts, setAccounts] = useState<MetaAccount[] | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const meta = client.meta ?? null;
  const linked = p === 'ig' ? meta?.igId : meta?.pageId;
  const name = p === 'ig' ? 'Instagram' : 'Facebook';

  const choose = async () => {
    setChoosing(true); setErr('');
    if (accounts) return;
    setBusy('Asking Meta for your Pages…');
    try {
      const list = await listMetaAccounts();
      setAccounts(list);
      const guess = list.find((a) => a.pageId === meta?.pageId) ?? list.find((a) => a.pageName?.toLowerCase().includes(client.name.toLowerCase().split(' ')[0]!));
      setPick(guess?.pageId ?? '');
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy('');
  };
  const saveChoice = async () => {
    const a = accounts?.find((x) => x.pageId === pick);
    if (!a) return;
    setBusy('Saving…'); setErr('');
    try { await saveClientMeta(me, client.id, a); setChoosing(false); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy('');
  };
  const fill = async () => {
    if (!meta) return;
    setBusy(`Reading ${fmtMonth(month)} from ${name}…`); setErr('');
    try { await onFilled(await pullFromMeta(meta, month, p)); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy('');
  };

  return (
    <section className="mf card" aria-label="Fill from Meta">
      {choosing ? (
        <div className="stack" style={{ gap: 8 }}>
          <strong>Which Facebook Page is {client.name}?</strong>
          {accounts && !accounts.length && <p className="small" style={{ margin: 0 }}>Meta shows no Pages for the hub's token. Assign the client's Page and Instagram account to the system user in Meta's business settings, then try again.</p>}
          {accounts && accounts.length > 0 && (
            <>
              <select className="input" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Facebook Page">
                <option value="">Pick a Page</option>
                {accounts.map((a) => <option key={a.pageId} value={a.pageId!}>{a.pageName}{a.igUsername ? ` · Instagram @${a.igUsername}` : ' · no Instagram linked'}</option>)}
              </select>
              <div className="row">
                <button type="button" className="btn btn-primary" disabled={!pick || !!busy} onClick={() => void saveChoice()}>Use this Page</button>
                <button type="button" className="btn" onClick={() => setChoosing(false)}>Cancel</button>
              </div>
            </>
          )}
        </div>
      ) : linked ? (
        <div className="mf-row">
          <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void fill()}>Fill from {name}</button>
          <span className="small muted">
            {p === 'ig' ? `@${meta!.igUsername}` : meta!.pageName}, {fmtMonth(month)}. You check the boxes, then press Save.
            {' '}<button type="button" className="btn-link small" onClick={() => void choose()}>Change account</button>
          </span>
        </div>
      ) : (
        <div className="mf-row">
          <button type="button" className="btn" disabled={!!busy} onClick={() => void choose()}>Link {client.name} to Meta</button>
          <span className="small muted">
            {meta && p === 'ig' ? `${meta.pageName} has no Instagram account linked in Meta.` : `Pick the client's Facebook Page once, and the numbers can come from ${name}.`}
          </span>
        </div>
      )}
      {busy && <p className="small muted" style={{ margin: '6px 0 0' }} role="status">{busy}</p>}
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    </section>
  );
}
