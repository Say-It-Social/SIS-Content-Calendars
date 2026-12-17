import { useEffect, useState } from 'react';

/**
 * Light or dark, chosen on this device. Until someone picks one, the hub follows the device's own setting.
 * Client links always stay light (they lock it while open), so clients see what they always saw.
 */
export type Theme = 'light' | 'dark';
const KEY = 'sis-hub-theme';
const dark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

export function savedTheme(): Theme | null {
  try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : null; } catch { return null; }
}
export const currentTheme = (): Theme => savedTheme() ?? (dark() ? 'dark' : 'light');

function apply(t: Theme) {
  const root = document.documentElement;
  if (root.dataset.themeLock) return;
  root.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0c1529' : '#e8f4f3');
}

/** The team's theme, with a switch. Follows the device until the switch is pressed. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  useEffect(() => { apply(theme); }, [theme]);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => { if (!savedTheme()) setTheme(mq.matches ? 'dark' : 'light'); };
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch { /* private mode: still switches for this visit */ }
    setTheme(next);
  };
  return [theme, toggle];
}

/** Keeps a page light while it's open (client links), whatever the team's theme is. */
export function useLightOnly() {
  useEffect(() => {
    const root = document.documentElement;
    const before = root.dataset.theme;
    root.dataset.themeLock = 'light';
    root.dataset.theme = 'light';
    return () => { delete root.dataset.themeLock; if (before) root.dataset.theme = before; else delete root.dataset.theme; };
  }, []);
}
