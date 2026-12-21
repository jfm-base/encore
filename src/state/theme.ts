import type { Theme } from '../core/types';

/**
 * Light/dark appearance. The resolved theme is set as data-theme on <html>; the
 * choice is also kept in localStorage so index.html can apply it before the app
 * loads (no flash of the wrong theme).
 */
export const THEME_KEY = 'encore-theme';
const mq = () => window.matchMedia?.('(prefers-color-scheme: dark)');

export const resolveTheme = (t: Theme | undefined): 'light' | 'dark' =>
  t === 'light' || t === 'dark' ? t : mq()?.matches ? 'dark' : 'light';

export const isDark = () => document.documentElement.dataset.theme === 'dark';

const BAR = { light: '#f4f4f1', dark: '#0e0e0e' };

export function applyTheme(t: Theme | undefined) {
  const r = resolveTheme(t);
  const root = document.documentElement;
  if (root.dataset.theme !== r) root.dataset.theme = r;
  try { localStorage.setItem(THEME_KEY, t ?? 'system'); } catch { /* private mode */ }
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = BAR[r];
}

/** Keep "System" in step with the phone's appearance. Returns a cleanup function. */
export function followSystem(get: () => Theme | undefined): () => void {
  const m = mq();
  const on = () => { if ((get() ?? 'system') === 'system') applyTheme('system'); };
  m?.addEventListener?.('change', on);
  return () => m?.removeEventListener?.('change', on);
}
