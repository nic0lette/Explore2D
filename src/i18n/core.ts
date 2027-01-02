/**
 * Framework-free internationalization & localization runtime.
 * Safe to import from Node.js simulations, canvas renderers, and browser UI.
 */

import en from '../locales/en.json' with { type: 'json' };

export type MessageKey = keyof typeof en;
export type PluralBaseKey = {
  [K in MessageKey]: K extends `${infer Base}.one` ? Base : never;
}[MessageKey];
export type MessageParams = Record<string, string | number>;

export interface LocaleMeta {
  readonly code: string;
  readonly name: string;
  readonly nativeName: string;
  readonly dir: 'ltr' | 'rtl';
}

export const DEFAULT_LOCALE = 'en';

const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv']);

interface RegisteredLocale {
  meta: LocaleMeta;
  messages: Record<string, string>;
}

const registry = new Map<string, RegisteredLocale>();
const pluralRulesCache = new Map<string, Intl.PluralRules>();
const numberFormatCache = new Map<string, Intl.NumberFormat>();

let activeLocale = DEFAULT_LOCALE;

registry.set(DEFAULT_LOCALE, {
  meta: {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    dir: 'ltr'
  },
  messages: en as Record<string, string>
});

function normalizeTag(tag: string): string {
  return tag.trim().replace(/_/g, '-');
}

function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    if (Object.prototype.hasOwnProperty.call(params, name)) {
      return String(params[name]);
    }
    return match;
  });
}

function getPluralRules(locale: string): Intl.PluralRules {
  let pr = pluralRulesCache.get(locale);
  if (!pr) {
    try {
      pr = new Intl.PluralRules(locale);
    } catch {
      pr = new Intl.PluralRules(DEFAULT_LOCALE);
    }
    pluralRulesCache.set(locale, pr);
  }
  return pr;
}

export function registerLocale(meta: LocaleMeta, messages: Record<string, string>): void {
  const code = normalizeTag(meta.code);
  registry.set(code, {
    meta: { ...meta, code },
    messages
  });
}

export function unregisterLocale(code: string): void {
  const normalized = normalizeTag(code);
  if (normalized === DEFAULT_LOCALE) return;
  registry.delete(normalized);
  if (activeLocale === normalized) {
    activeLocale = DEFAULT_LOCALE;
  }
}

export function getSupportedLocales(): readonly LocaleMeta[] {
  return Array.from(registry.values(), (entry) => entry.meta);
}

export function getActiveLocale(): string {
  return activeLocale;
}

export function resolveLocale(preferred?: string | readonly string[] | null): string {
  if (!preferred) return DEFAULT_LOCALE;
  const list = typeof preferred === 'string' ? [preferred] : preferred;
  for (const raw of list) {
    if (!raw || typeof raw !== 'string') continue;
    const tag = normalizeTag(raw);
    if (!tag) continue;

    // Exact match (case-insensitive)
    for (const key of registry.keys()) {
      if (key.toLowerCase() === tag.toLowerCase()) return key;
    }

    // Primary language subtag fallback (e.g. en-GB -> en)
    const primary = tag.split('-')[0].toLowerCase();
    for (const key of registry.keys()) {
      if (key.split('-')[0].toLowerCase() === primary) return key;
    }
  }
  return DEFAULT_LOCALE;
}

export function setActiveLocale(code: string): string {
  activeLocale = resolveLocale(code);
  return activeLocale;
}

export function getLocaleDir(locale?: string): 'ltr' | 'rtl' {
  const tag = normalizeTag(locale || activeLocale);
  const entry = registry.get(tag);
  if (entry) return entry.meta.dir;
  const primary = tag.split('-')[0].toLowerCase();
  for (const [key, reg] of registry.entries()) {
    if (key.split('-')[0].toLowerCase() === primary) return reg.meta.dir;
  }
  return RTL_LANGS.has(primary) ? 'rtl' : 'ltr';
}

export function formatNumber(
  value: number,
  locale?: string,
  options?: Intl.NumberFormatOptions
): string {
  const loc = normalizeTag(locale || activeLocale);
  if (!options) {
    let nf = numberFormatCache.get(loc);
    if (!nf) {
      try {
        nf = new Intl.NumberFormat(loc);
      } catch {
        nf = new Intl.NumberFormat(DEFAULT_LOCALE);
      }
      numberFormatCache.set(loc, nf);
    }
    return nf.format(value);
  }
  try {
    return new Intl.NumberFormat(loc, options).format(value);
  } catch {
    return new Intl.NumberFormat(DEFAULT_LOCALE, options).format(value);
  }
}

export function tKey(key: string, params?: MessageParams, locale?: string): string {
  const loc = locale ? resolveLocale(locale) : activeLocale;
  const localized = registry.get(loc)?.messages[key];
  const template = localized !== undefined ? localized : registry.get(DEFAULT_LOCALE)?.messages[key];
  if (template === undefined) return key;
  return interpolate(template, params);
}

export function t(key: MessageKey, params?: MessageParams, locale?: string): string {
  return tKey(key, params, locale);
}

function lookupPlural(
  messages: Record<string, string> | undefined,
  baseKey: string,
  category: string,
  count: number
): string | undefined {
  if (!messages) return undefined;
  if (count === 0 && messages[`${baseKey}.zero`] !== undefined) {
    return messages[`${baseKey}.zero`];
  }
  if (messages[`${baseKey}.${category}`] !== undefined) {
    return messages[`${baseKey}.${category}`];
  }
  return messages[`${baseKey}.other`];
}

export function tp(
  baseKey: PluralBaseKey,
  count: number,
  params?: MessageParams,
  locale?: string
): string {
  const loc = locale ? resolveLocale(locale) : activeLocale;
  const category = getPluralRules(loc).select(count);
  const template =
    lookupPlural(registry.get(loc)?.messages, baseKey, category, count) ??
    lookupPlural(
      registry.get(DEFAULT_LOCALE)?.messages,
      baseKey,
      getPluralRules(DEFAULT_LOCALE).select(count),
      count
    ) ??
    baseKey;
  return interpolate(template, {
    count: formatNumber(count, loc),
    ...params
  });
}
