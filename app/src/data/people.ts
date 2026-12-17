import type { Member } from './members';

/** A team member's name from their email, or a readable stand-in for someone not on the team list. */
export function personName(email: string | undefined, members: Member[]) {
  if (!email) return '';
  const m = members.find((x) => x.email === email.trim().toLowerCase());
  if (m?.name) return m.name;
  const local = email.split('@')[0] ?? email;
  return local.replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export const sameEmail = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export const fmtDay = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
export const fmtWhen = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
};

/** Readable text on a status colour. */
export const textOn = (bg: string) => (bg === 'var(--navy-fill)' ? 'var(--on-navy-fill)' : bg.toLowerCase() === '#0d1b3d' ? '#ffffff' : '#0d1b3d');

/** True on phone-width screens. */
export const isNarrow = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 820px)').matches;
