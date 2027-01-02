/**
 * Reactive Svelte 5 locale store synced to localStorage and document attributes.
 */

import {
  DEFAULT_LOCALE,
  formatNumber as formatNumCore,
  getLocaleDir,
  getSupportedLocales,
  resolveLocale,
  setActiveLocale,
  t as tCore,
  tKey as tKeyCore,
  tp as tpCore,
  type LocaleMeta,
  type MessageKey,
  type MessageParams,
  type PluralBaseKey
} from './core.ts';

const LOCALE_KEY = 'explore2d_locale_v1';

function detectInitialLocale(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LOCALE_KEY);
      if (saved) return resolveLocale(saved);
    } catch {}
    if (typeof navigator !== 'undefined') {
      const prefs = navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : [];
      if (prefs.length > 0) return resolveLocale(prefs);
    }
  }
  return DEFAULT_LOCALE;
}

function applyDocumentLocale(code: string): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = code;
  document.documentElement.dir = getLocaleDir(code);
  document.title = tCore('app.documentTitle', undefined, code);
}

const initialCode = setActiveLocale(detectInitialLocale());
applyDocumentLocale(initialCode);

let currentLocale = $state(initialCode);

export const i18n = {
  get locale(): string {
    return currentLocale;
  },
  get dir(): 'ltr' | 'rtl' {
    return getLocaleDir(currentLocale);
  },
  get locales(): readonly LocaleMeta[] {
    return getSupportedLocales();
  },
  setLocale(code: string): string {
    const resolved = setActiveLocale(code);
    currentLocale = resolved;
    applyDocumentLocale(resolved);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCALE_KEY, resolved);
      } catch {}
    }
    return resolved;
  },
  t(key: MessageKey, params?: MessageParams): string {
    return tCore(key, params, currentLocale);
  },
  tKey(key: string, params?: MessageParams): string {
    return tKeyCore(key, params, currentLocale);
  },
  tp(baseKey: PluralBaseKey, count: number, params?: MessageParams): string {
    return tpCore(baseKey, count, params, currentLocale);
  },
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
    return formatNumCore(value, currentLocale, options);
  }
};
