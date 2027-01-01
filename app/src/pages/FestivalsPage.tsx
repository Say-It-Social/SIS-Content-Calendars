import { useState } from 'react';
import { addDays, todayStr } from '../data/tasks';
import { FESTIVALS, FESTIVAL_YEARS, type Festival } from '../data/festivals';
import './leaves.css';
import './festivals.css';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const at = (d: string) => new Date(`${d}T00:00:00`);
const monthName = (ym: string) => at(`${ym}-01`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const shiftMonth = (ym: string, n: number) => { const d = at(`${ym}-01`); d.setMonth(d.getMonth() + n); return todayStr(d).slice(0, 7); };
const shortDay = (d: string) => at(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const longDay = (d: string) => at(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const FIRST = `${FESTIVAL_YEARS[0]}-01`;
const LAST = `${FESTIVAL_YEARS[FESTIVAL_YEARS.length - 1]}-12`;

function daysLeft(date: string, today: string) {
  const n = Math.round((at(date).getTime() - at(today).getTime()) / 86400000);
  return n < 0 ? 'Past' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days`;
}

/** The month from the Monday on or before the 1st, in whole weeks. */
function monthDays(ym: string) {
  const first = `${ym}-01`;
  const lead = (at(first).getDay() + 6) % 7;
  const count = Number(addDays(`${shiftMonth(ym, 1)}-01`, -1).slice(8));
  return Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) => addDays(first, i - lead));
}

const about = (f: Festival) => [f.kind === 'day' ? 'National or brand day' : 'Festival', f.holiday && 'Gujarat public holiday', f.moon && 'can move by a day with the moon'].filter(Boolean).join(' · ');

function Row({ f, today }: { f: Festival; today: string }) {
  return (
    <li className={`fv-row${f.date < today ? ' past' : ''}`}>
      <span className={`fv-date k-${f.kind}`}>{shortDay(f.date)}</span>
      <span className="fv-main"><span className="fv-name">{f.name}</span><span className="small muted">{about(f)}</span></span>
      <span className="small fv-left">{daysLeft(f.date, today)}</span>
    </li>
  );
}

/** Festivals and days worth posting for, month by month, so calendars are planned ahead of them. */
export default function FestivalsPage() {
  const today = todayStr();
  const clamp = (ym: string) => (ym < FIRST ? FIRST : ym > LAST ? LAST : ym);
  const thisMonth = clamp(today.slice(0, 7));
  const [month, setMonth] = useState(thisMonth);
  const [show, setShow] = useState<'all' | 'festival'>('all');
  const list = FESTIVALS.filter((f) => show === 'all' || f.kind === 'festival');
  const inMonth = list.filter((f) => f.date.startsWith(month));
  // On this month's view the list beside it already names this month's dates, so this one starts after it.
  const onNow = month === thisMonth;
  const next = list.filter((f) => f.date >= today && !(onNow && f.date.startsWith(month))).slice(0, 5);
  return (
    <>
      <div className="row between">
        <div>
          <h1 style={{ fontSize: 28 }}>Festivals</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>Festivals, national days and brand days to plan posts around.</p>
        </div>
        <label className="field" style={{ minWidth: 220 }}><span>Show</span>
          <select className="input" value={show} onChange={(e) => setShow(e.target.value as 'all' | 'festival')}>
            <option value="all">Festivals and special days</option>
            <option value="festival">Festivals only</option>
          </select>
        </label>
      </div>

      <div className="fv-two">
        <section className="card stack">
          <div className="row" style={{ gap: 6 }}>
            <button className="lv-arrow" disabled={month <= FIRST} onClick={() => setMonth(shiftMonth(month, -1))} aria-label="The month before">‹</button>
            <h2 className="lv-month" aria-live="polite">{monthName(month)}</h2>
            <button className="lv-arrow" disabled={month >= LAST} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="The month after">›</button>
            {month !== thisMonth && <button className="btn" onClick={() => setMonth(thisMonth)}>This month</button>}
          </div>
          <div className="lv-key small">
            <span><i className="lv-dot fv-dot k-festival" />Festival</span>
            {show === 'all' && <span><i className="lv-dot fv-dot k-day" />National or brand day</span>}
          </div>
          <div className="lv-grid" role="group" aria-label={`Festivals in ${monthName(month)}`}>
            {WEEK.map((w) => <div key={w} className="lv-wd" aria-hidden="true">{w}</div>)}
            {monthDays(month).map((d) => {
              if (!d.startsWith(month)) return <div key={d} className="fv-out" />;
              const here = inMonth.filter((f) => f.date === d);
              const kind = here.length ? (here.some((f) => f.kind === 'festival') ? ' k-festival' : ' k-day') : '';
              return (
                <div key={d} className={`lv-day fv-day${kind}${d === today ? ' today' : ''}`} {...(here.length ? { role: 'img', 'aria-label': `${longDay(d)}: ${here.map((f) => f.name).join(', ')}` } : {})}>
                  <span className="lv-num">{Number(d.slice(8))}</span>
                  {here.map((f) => <span key={f.name} className={`fv-chip k-${f.kind}`} title={about(f)}>{f.name}</span>)}
                </div>
              );
            })}
          </div>
        </section>

        <div className="stack fv-side">
          <section className="card stack" style={{ gap: 10 }}>
            <h2 style={{ fontSize: 18 }}>{monthName(month)} ({inMonth.length})</h2>
            <ul className="fv-list">{inMonth.map((f) => <Row key={f.date + f.name} f={f} today={today} />)}</ul>
          </section>
          <section className="card stack" style={{ gap: 10 }}>
            <h2 style={{ fontSize: 18 }}>{onNow ? 'After this month' : 'Coming up'}</h2>
            {next.length ? <ul className="fv-list">{next.map((f) => <Row key={f.date + f.name} f={f} today={today} />)}</ul> : <p className="muted" style={{ margin: 0 }}>No more dates on file.</p>}
          </section>
        </div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Festival dates follow the Gujarat 2027 holiday list, which is tentative. Other states can differ by a day, so check before scheduling.</p>
    </>
  );
}
