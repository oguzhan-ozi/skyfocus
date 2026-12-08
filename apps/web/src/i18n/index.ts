import { useSyncExternalStore } from 'react';
import { en } from './en';
import { tr } from './tr';

export type Lang = 'tr' | 'en';
export type Dict = typeof tr;
const DICTS: Record<Lang, Dict> = { tr, en };
/** localStorage, not IndexedDB: the language must be known before the first paint. */
const KEY = 'skyfocus.lang';

/** The saved choice, else the browser's language (Turkish browsers get Turkish, the rest English). */
function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'tr' || saved === 'en') return saved;
  } catch {
    // storage blocked (privacy mode) or absent (unit tests): fall back to the browser language
  }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('tr')
    ? 'tr'
    : 'en';
}

let lang: Lang = detect();
const listeners = new Set<() => void>();
const markDocument = () => {
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
};
markDocument();

export const getLang = (): Lang => lang;
/** BCP 47 tag for Intl formatting. */
export const locale = (): string => (lang === 'tr' ? 'tr-TR' : 'en-US');
/** Strings outside React (notifications, dialogs, formatters). */
export const t = (): Dict => DICTS[lang];

export function setLang(next: Lang): void {
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // not persisted; still switches for this visit
  }
  markDocument();
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Strings for a component; it re-renders when the language changes. */
export const useT = (): Dict => DICTS[useSyncExternalStore(subscribe, getLang, getLang)];
