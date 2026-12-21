/**
 * Keeping the installed app current. A new version takes over as soon as it has
 * downloaded (it doesn't wait for every copy of the app to close, which on iPhone
 * can take many launches). The page then reloads into it straight away if the app
 * was only just opened or is in the background; otherwise a banner offers Reload,
 * so a lookup that's running isn't cut off. Checks on launch, whenever the app
 * comes back to the foreground, and every half hour.
 */
const launched = Date.now();
let ready = false;
const subs = new Set<() => void>();

export const updateReady = () => ready;
export const onUpdateReady = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const applyUpdate = () => location.reload();

export function startPwa() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first install taking control isn't an update.
    if (!hadController || reloading) return;
    if (Date.now() - launched < 15000 || document.visibilityState === 'hidden') { reloading = true; location.reload(); return; }
    ready = true;
    subs.forEach((f) => f());
  });
  // A banner left waiting while the app was in the background: take the update on return.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ready && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).then((reg) => {
    const check = () => { if (navigator.onLine !== false) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    window.setInterval(check, 30 * 60 * 1000);
  }).catch(() => {});
}
