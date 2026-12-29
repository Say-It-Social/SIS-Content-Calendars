import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadReport, type ReportData } from '../data/reports';
import ReportView from './ReportView';

/** The client's report on their calendar page, the same numbers as on Reports. Changes are made on Reports. */
export default function ClientReport({ slug, name, canEdit }: { slug: string; name: string; canEdit: boolean }) {
  const [data, setData] = useState<ReportData | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { setData(null); loadReport(slug).then(setData, (e: Error) => setErr(e.message)); }, [slug]);
  if (err) return <div className="error" role="alert">{err}</div>;
  if (!data) return <p className="muted">Loading the report…</p>;
  const link = <Link className="btn" to={`/reports/${slug}`}>{canEdit ? 'Import or edit on Reports' : 'Open on Reports'}</Link>;
  if (!Object.keys(data.months).length) return (
    <div className="card stack"><p style={{ margin: 0 }}>No report numbers for {name} yet.</p><div>{link}</div></div>
  );
  return <ReportView data={data} clientName={name} actions={() => <div className="row no-print">{link}</div>} />;
}
