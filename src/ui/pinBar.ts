/**
 * Keep the tab bar on the bottom of the screen.
 *
 * iOS Home Screen apps sometimes come back from an overlay (the screenshot
 * editor, the share sheet) with a stale window size: anything fixed to the
 * bottom then sits where the smaller window's bottom was, partway up, and can
 * scroll with the page until the app is reopened. Here the bar's real position
 * is checked when the app returns, the window changes or the page scrolls; if
 * it isn't where it should be, it's nudged back. When nothing is wrong (almost
 * always) this changes nothing.
 */
export function pinTabBar(): () => void {
  const vv = window.visualViewport;
  let frame = 0;
  let probe: HTMLDivElement | null = null;

  const typing = () => {
    const a = document.activeElement;
    return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); // the keyboard is meant to cover the bar
  };

  const check = (refresh: boolean) => {
    const bar = document.querySelector<HTMLElement>('.tabbar');
    if (!bar) return;
    if (refresh) {
      // Make WebKit lay the bar out afresh against the current window first.
      bar.style.setProperty('--bar-shift', '0px');
      bar.style.display = 'none';
      void bar.offsetHeight;
      bar.style.display = '';
    }
    if (typing()) { bar.style.setProperty('--bar-shift', '0px'); return; }
    // The gap the bar should leave (home indicator + 12px), measured on its own so a misplaced bar can't skew it.
    if (!probe) {
      probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:0;padding-bottom:calc(var(--safe-bottom) + 12px)';
      document.body.append(probe);
    }
    const bottomGap = parseFloat(getComputedStyle(probe).paddingBottom) || 12;
    const screenBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const shift = parseFloat(bar.style.getPropertyValue('--bar-shift')) || 0;
    const off = screenBottom - bottomGap - (bar.getBoundingClientRect().bottom - shift);
    bar.style.setProperty('--bar-shift', Math.abs(off) > 2 ? `${Math.round(off)}px` : '0px');
  };

  const soon = (refresh: boolean) => () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => check(refresh));
  };
  const onReturn = soon(true), onScroll = soon(false);
  const onVisible = () => { if (document.visibilityState === 'visible') { onReturn(); window.setTimeout(onReturn, 400); } };

  window.addEventListener('resize', onReturn);
  window.addEventListener('orientationchange', onReturn);
  window.addEventListener('pageshow', onReturn);
  window.addEventListener('focus', onReturn);
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onVisible);
  vv?.addEventListener('resize', onReturn);
  vv?.addEventListener('scroll', onScroll);
  onReturn();
  return () => {
    cancelAnimationFrame(frame);
    probe?.remove();
    window.removeEventListener('resize', onReturn);
    window.removeEventListener('orientationchange', onReturn);
    window.removeEventListener('pageshow', onReturn);
    window.removeEventListener('focus', onReturn);
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', onVisible);
    vv?.removeEventListener('resize', onReturn);
    vv?.removeEventListener('scroll', onScroll);
  };
}
