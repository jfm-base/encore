import { useEffect, type RefObject } from 'react';

/**
 * Tap a header to fold away what's under it (tap again to open), on every screen:
 *
 * - a section header (`.section-title` / `.section-head`) folds everything after it
 *   up to the next section header;
 * - a card's title (`.card-head`, or a `.card-title` first in a card) folds the rest
 *   of that card.
 *
 * Done on the page itself rather than in each screen, so every header works the
 * same. What's folded is remembered on this device, per screen and header (so
 * folding "Songs you've heard" applies to every artist page). React leaves the
 * data attributes used here alone, and a watcher re-applies them as content
 * appears (results loading, a list growing).
 */
const KEY = 'encore-folded';
const read = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { return new Set(); } };
const write = (s: Set<string>) => { try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* private mode */ } };

const SECTION = '.section-title, .section-head';
const HEADS = `${SECTION}, .card-head, .card > .card-title, .card-pad > .card-title`;

/** The header element that folds (a title inside a .section-head folds as the whole head). */
const headOf = (el: Element): Element | null => {
  const h = el.closest(HEADS);
  if (!h) return null;
  return h.classList.contains('section-title') && h.parentElement?.classList.contains('section-head') ? h.parentElement : h;
};
const isSection = (h: Element) => h.matches(SECTION);
const label = (h: Element) => ((h.matches('.section-title, .card-title') ? h : h.querySelector('.section-title, .card-title, h2')) ?? h).textContent?.trim().slice(0, 60) ?? '';

/** What a header folds: the rest of its card, or the rest of its section. */
function targets(h: Element): Element[] {
  const out: Element[] = [];
  for (let n = h.nextElementSibling; n; n = n.nextElementSibling) {
    if (isSection(h) && (n.matches(SECTION) || n.querySelector(':scope > .section-title'))) break;
    out.push(n);
  }
  return out;
}

/** `ready`: the screens are on the page (the app shows a loading screen until its data is read). */
export function useFolding(root: RefObject<HTMLElement | null>, screen: string, ready = true) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const key = (h: Element) => `${screen}|${label(h)}`;
    let folded = read();

    const apply = () => {
      el.querySelectorAll('[data-fold-hidden]').forEach((n) => n.removeAttribute('data-fold-hidden'));
      el.querySelectorAll(HEADS).forEach((raw) => {
        const h = headOf(raw);
        if (!h || h !== raw && raw.parentElement !== h) return;
        if (h.closest('a, .sheet, .modal')) return; // tappable cards and pop-up sheets keep their own taps
        const t = targets(h);
        if (!t.length) { h.removeAttribute('data-fold'); return; }
        const shut = folded.has(key(h));
        h.setAttribute('data-fold', shut ? 'closed' : 'open');
        if (shut) t.forEach((n) => n.setAttribute('data-fold-hidden', ''));
      });
    };

    let queued = 0;
    const later = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; apply(); }); };
    const watch = new MutationObserver(later);
    watch.observe(el, { childList: true, subtree: true });
    apply();

    const onClick = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest('a, button, input, select, textarea, label')) return; // a link or button in the header still works
      const h = headOf(target);
      if (!h || !el.contains(h) || !h.hasAttribute('data-fold')) return;
      folded = read();
      const k = key(h);
      if (folded.has(k)) folded.delete(k); else folded.add(k);
      write(folded);
      apply();
    };
    el.addEventListener('click', onClick);
    return () => { watch.disconnect(); cancelAnimationFrame(queued); el.removeEventListener('click', onClick); };
  }, [root, screen, ready]);
}
