'use client';

import { useEffect, useState } from 'react';

/**
 * Back office theme: light, dark or the device's setting (`system`, the default), saved in localStorage
 * `bo.theme`. The choice lives as attributes on the back office root ([data-bo]): data-theme (what shows)
 * and data-theme-pref (what was chosen). THEME_SCRIPT sets them before the first paint, so there's no
 * flash; applyTheme changes them later. The same script restores the folded nav (`bo.nav.rail`).
 */
export type ThemePref = 'light' | 'dark' | 'system';

const THEME_KEY = 'bo.theme';
const RAIL_KEY = 'bo.nav.rail';

/** Runs inline as the first child of the back office root, before it paints. */
export const THEME_SCRIPT = `(function(){try{var r=document.currentScript&&document.currentScript.parentElement;if(!r)return;var p=localStorage.getItem('${THEME_KEY}');if(p!=='light'&&p!=='dark')p='system';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);r.setAttribute('data-theme',d?'dark':'light');r.setAttribute('data-theme-pref',p);if(localStorage.getItem('${RAIL_KEY}')==='true')r.setAttribute('data-nav-rail','true');}catch(e){}})();`;

const root = () => (typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('[data-bo]'));
const stored = (): ThemePref => {
  try {
    const p = localStorage.getItem(THEME_KEY);
    return p === 'light' || p === 'dark' ? p : 'system';
  } catch {
    return 'system';
  }
};

export function applyTheme(pref: ThemePref) {
  const r = root();
  if (!r) return;
  try { if (pref === 'system') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, pref); } catch { /* private mode: it still applies */ }
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  r.setAttribute('data-theme', dark ? 'dark' : 'light');
  r.setAttribute('data-theme-pref', pref);
  window.dispatchEvent(new Event('bo-theme'));
}

export function setRailAttr(rail: boolean) {
  root()?.setAttribute('data-nav-rail', rail ? 'true' : 'false');
}

/** The current theme, kept in step with the root and with the device setting. */
export function useBoTheme() {
  const [pref, setPref] = useState<ThemePref>('system');
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const sync = () => { const r = root(); setPref((r?.getAttribute('data-theme-pref') as ThemePref) ?? 'system'); setDark(r?.getAttribute('data-theme') === 'dark'); };
    sync();
    window.addEventListener('bo-theme', sync);
    return () => window.removeEventListener('bo-theme', sync);
  }, []);
  return { pref, dark, set: applyTheme };
}

/**
 * Mounted once in the back office layout: re-applies the saved theme and folded nav if the root was
 * re-created (after signing in), and follows the device when the choice is `system`.
 */
export function ThemeSync() {
  useEffect(() => {
    applyTheme(stored());
    try { setRailAttr(localStorage.getItem(RAIL_KEY) === 'true'); } catch { /* ignore */ }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if (stored() === 'system') applyTheme('system'); };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return null;
}
