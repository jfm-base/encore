import { useEffect, useRef, useState } from 'react';
import { applyUpdate, onUpdateReady, updateReady } from './pwa';
import type { Kind } from './core/types';
import { OfflineError } from './core/github';
import { backupToGitHub } from './state/backup';
import { fxNeeds, useFxStore } from './state/fx';
import { useStore } from './state/store';
import { applyTheme, followSystem } from './state/theme';
import { PromptHost, ToastHost, toast } from './ui/common';
import { ArtistScreen, ArtistsScreen } from './ui/ArtistScreen';
import { ChecklistScreen } from './ui/Checklists';
import { EventForm } from './ui/EventForm';
import { ToursScreen } from './ui/ToursScreen';
import { useFolding } from './ui/fold';
import { pinTabBar } from './ui/pinBar';
import { autoCheckTours } from './state/tour';
import { PersonScreen } from './ui/PersonScreen';
import { ReviewScreen } from './ui/ReviewScreen';
import { EventScreen } from './ui/EventScreen';
import { EventsScreen, VenueScreen } from './ui/EventsScreen';
import { TokenExpiryBanner } from './ui/GitHubBackup';
import { Icon } from './ui/icons';
import { MapScreen } from './ui/MapScreen';
import { PassportScreen } from './ui/PassportScreen';
import { SettingsScreen } from './ui/SettingsScreen';

type Route =
  | { name: 'map' } | { name: 'events'; q?: string } | { name: 'passport' } | { name: 'settings' }
  | { name: 'event'; id: string; day?: string } | { name: 'venue'; id: string }
  | { name: 'artist'; id: string } | { name: 'artists' } | { name: 'review'; year: string } | { name: 'checklist'; id: string } | { name: 'person'; id: string } | { name: 'tours' };

const parse = (h: string): Route => {
  let m = h.match(/^#\/event\/([^?]+)(?:\?day=(\d{4}-\d{2}-\d{2}))?$/);
  if (m) return { name: 'event', id: decodeURIComponent(m[1]), day: m[2] };
  m = h.match(/^#\/artist\/(.+)$/);
  if (m) return { name: 'artist', id: decodeURIComponent(m[1]) };
  if (h === '#/artists') return { name: 'artists' };
  if (h === '#/tours') return { name: 'tours' };
  m = h.match(/^#\/person\/(.+)$/);
  if (m) return { name: 'person', id: decodeURIComponent(m[1]) };
  m = h.match(/^#\/checklist\/([a-z0-9]+)$/);
  if (m) return { name: 'checklist', id: m[1] };
  m = h.match(/^#\/review\/(\d{4})$/);
  if (m) return { name: 'review', year: m[1] };
  m = h.match(/^#\/venue\/(.+)$/);
  if (m) return { name: 'venue', id: decodeURIComponent(m[1]) };
  m = h.match(/^#\/events(?:\?q=(.*))?$/);
  if (m) return { name: 'events', q: m[1] !== undefined ? decodeURIComponent(m[1]) : undefined };
  if (h === '#/passport') return { name: 'passport' };
  if (h === '#/settings') return { name: 'settings' };
  return { name: 'map' };
};

const TITLES: Record<Route['name'], string> = { map: '', events: 'Events', passport: 'Passport', settings: 'Settings', event: '', venue: 'Venue', artist: '', artists: 'Artists', review: 'Year in review', checklist: 'Checklist', person: '', tours: 'Tour dates' };
/** Screens opened from another one: they get a back button, not a tab. */
const SUB: Route['name'][] = ['event', 'venue', 'artist', 'artists', 'review', 'checklist', 'person', 'tours'];

export default function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  const hydrated = useStore((s) => s.hydrated);
  const [adding, setAdding] = useState<null | { kind?: Kind }>(null);

  useEffect(() => {
    const on = () => { setRoute(parse(location.hash)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // GitHub sync: on launch, when you come back to the app, every few minutes while it's open,
  // ~20s after any change, and when the app goes to the background.
  useEffect(() => {
    if (!hydrated) return;
    navigator.storage?.persist?.().catch(() => {});
    let warned = false;
    let timer: number | undefined;
    const run = (): void => { backupToGitHub().catch((e) => {
      // No connection (a flight): the changes wait on this device; Settings says so. No alarm.
      if (e instanceof OfflineError) return;
      // GitHub busy with other commits (a lookup running): try again in a bit, without a fuss.
      const status = (e as { status?: number }).status;
      if (status === 409 || status === 422) { clearTimeout(timer); timer = window.setTimeout(run, 45000); return; }
      if (!warned) { warned = true; toast(`GitHub backup failed: ${(e as Error).message}`); }
    }); };
    run();
    const unsub = useStore.subscribe((s, prev) => {
      if (s.events !== prev.events || s.venues !== prev.venues || s.deleted !== prev.deleted || s.settings.sharedAt !== prev.settings.sharedAt) { clearTimeout(timer); timer = window.setTimeout(run, 20000); }
    });
    const onVis = () => { clearTimeout(timer); run(); };
    document.addEventListener('visibilitychange', onVis);
    // Back online: sync straight away.
    window.addEventListener('online', onVis);
    const every = window.setInterval(() => { if (document.visibilityState === 'visible') run(); }, 5 * 60 * 1000);
    return () => { unsub(); clearTimeout(timer); clearInterval(every); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onVis); };
  }, [hydrated]);

  // Tour dates: check by itself every few days, once it's set up.
  useEffect(() => { if (hydrated) { const t = window.setTimeout(() => autoCheckTours(), 15000); return () => clearTimeout(t); } }, [hydrated]);

  // iOS can leave the tab bar partway up the screen after a screenshot or the share sheet: put it back.
  useEffect(() => (hydrated ? pinTabBar() : undefined), [hydrated]);

  // Tap a header to fold what's under it, remembered per screen.
  const screenRef = useRef<HTMLDivElement>(null);
  useFolding(screenRef, route.name, hydrated);

  // Appearance: the chosen theme, or the phone's under System.
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => { if (hydrated) applyTheme(theme); }, [hydrated, theme]);
  useEffect(() => followSystem(() => useStore.getState().settings.theme), []);

  // Exchange rates for ticket totals: on launch, when currencies change, and when returning to the app.
  const ccyKey = useStore((s) => `${s.settings.currency ?? ''}|${[...new Set(s.events.map((e) => e.ticket.currency ?? ''))].sort().join(',')}`);
  useEffect(() => {
    if (!hydrated) return;
    const go = () => { const n = fxNeeds(); if (n) useFxStore.getState().ensure(n.currencies, n.from); };
    go();
    const onVis = () => document.visibilityState === 'visible' && go();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [hydrated, ccyKey]);

  if (!hydrated) return <div className="splash">Loading…</div>;

  const sub = SUB.includes(route.name);
  const tab = sub ? null : route.name;
  const home = route.name === 'map';

  return (
    <div className={`app ${home ? 'app-home' : ''}`}>
      {!home && (
        <header className="topbar">
          <div className="pill" style={{ visibility: sub ? 'visible' : 'hidden' }}>
            <button className="icon-btn" aria-label="Back" onClick={() => (history.length > 1 ? history.back() : (location.hash = '#/'))}><Icon.back /></button>
          </div>
          <h1>{TITLES[route.name]}</h1>
          <div className="pill" style={{ visibility: 'hidden' }}><span className="icon-btn" /></div>
        </header>
      )}
      <UpdateBanner />
      {route.name !== 'settings' && !home && <TokenExpiryBanner />}

      <div ref={screenRef} style={{ display: 'contents' }}>
      {route.name === 'map' && <MapScreen onAdd={() => setAdding({})} />}
      {route.name === 'events' && <EventsScreen query={route.q} />}
      {route.name === 'passport' && <PassportScreen />}
      {route.name === 'settings' && <SettingsScreen />}
      {route.name === 'event' && <EventScreen key={route.id} id={route.id} day={route.day} />}
      {route.name === 'venue' && <VenueScreen key={route.id} id={route.id} />}
      {route.name === 'artist' && <ArtistScreen key={route.id} name={route.id} />}
      {route.name === 'artists' && <ArtistsScreen />}
      {route.name === 'tours' && <ToursScreen />}
      {route.name === 'person' && <PersonScreen key={route.id} name={route.id} />}
      {route.name === 'checklist' && <ChecklistScreen key={route.id} id={route.id} />}
      {route.name === 'review' && <ReviewScreen key={route.year} year={route.year} />}
      </div>

      <nav className="tabbar">
        <div className="tabs">
          <a className={`tab ${tab === 'map' ? 'on' : ''}`} href="#/" aria-label="Map"><Icon.globe /></a>
          <a className={`tab ${tab === 'events' ? 'on' : ''}`} href="#/events" aria-label="Events"><Icon.list /></a>
          <a className={`tab ${tab === 'passport' ? 'on' : ''}`} href="#/passport" aria-label="Passport"><Icon.passport /></a>
          <a className={`tab ${tab === 'settings' ? 'on' : ''}`} href="#/settings" aria-label="Settings"><Icon.gear /></a>
        </div>
        <button className="fab" aria-label="Add event" onClick={() => setAdding({})}><Icon.plus /></button>
      </nav>

      {adding && <EventForm defaultKind={adding.kind} onClose={() => setAdding(null)} onSaved={(id) => (location.hash = `#/event/${encodeURIComponent(id)}`)} />}
      <ToastHost />
      <PromptHost />
    </div>
  );
}

/** "A new version is ready", with a Reload button, when one arrives while the app is open. */
function UpdateBanner() {
  const [ready, setReady] = useState(updateReady());
  useEffect(() => onUpdateReady(() => setReady(true)), []);
  if (!ready) return null;
  return (
    <div className="banner update-banner">
      <span>A new version of Encore is ready.</span>
      <button className="btn small primary" onClick={applyUpdate}>Reload</button>
    </div>
  );
}
