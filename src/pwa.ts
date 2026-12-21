import { registerSW } from 'virtual:pwa-register';

/**
 * Keeping the installed app current. A new version downloads in the background;
 * on its own it would only take over once every copy of the app was closed, which
 * on iPhone can take several launches. So: just after opening, switch to it at once;
 * later, offer a Reload button rather than interrupting (a lookup may be running).
 * Checks again whenever the app comes back to the foreground.
 */
const launched = Date.now();
let ready = false;
const subs = new Set<() => void>();
let apply: () => void = () => location.reload();

export const updateReady = () => ready;
export const onUpdateReady = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const applyUpdate = () => apply();

export function startPwa() {
  if (!('serviceWorker' in navigator)) return;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (Date.now() - launched < 15000) { update(true); return; }
      ready = true;
      subs.forEach((f) => f());
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (navigator.onLine !== false) reg.update().catch(() => {}); };
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      window.setInterval(check, 30 * 60 * 1000);
    },
  });
  apply = () => { update(true); };
}
