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

export type LocaleLoader = () => Promise<Record<string, string>>;

export const DEFAULT_LOCALE = 'en';

const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv']);

interface RegisteredLocale {
  meta: LocaleMeta;
  messages: Record<string, string>;
}

const registry = new Map<string, RegisteredLocale>();
const loaders = new Map<string, { meta: LocaleMeta; loader: LocaleLoader }>();
const pluralRulesCache = new Map<string, Intl.PluralRules>();
const numberFormatCache = new Map<string, Intl.NumberFormat>();
const listFormatCache = new Map<string, Intl.ListFormat>();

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
    if (Object.hasOwn(params, name)) {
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

export function registerLocaleLoader(meta: LocaleMeta, loader: LocaleLoader): void {
  const code = normalizeTag(meta.code);
  loaders.set(code, {
    meta: { ...meta, code },
    loader
  });
}

export async function ensureLocaleLoaded(code: string): Promise<boolean> {
  const normalized = normalizeTag(code);
  for (const key of registry.keys()) {
    if (key.toLowerCase() === normalized.toLowerCase()) return true;
  }
  let entry: { meta: LocaleMeta; loader: LocaleLoader } | undefined;
  for (const [k, v] of loaders.entries()) {
    if (k.toLowerCase() === normalized.toLowerCase()) {
      entry = v;
      break;
    }
  }
  if (!entry) return false;
  const messages = await entry.loader();
  registerLocale(entry.meta, messages);
  return true;
}

export function unregisterLocale(code: string): void {
  const normalized = normalizeTag(code);
  if (normalized === DEFAULT_LOCALE) return;
  registry.delete(normalized);
  loaders.delete(normalized);
  if (activeLocale === normalized) {
    activeLocale = DEFAULT_LOCALE;
  }
}

export function getSupportedLocales(): readonly LocaleMeta[] {
  const out = new Map<string, LocaleMeta>();
  for (const [code, entry] of registry.entries()) {
    out.set(code, entry.meta);
  }
  for (const [code, entry] of loaders.entries()) {
    if (!out.has(code)) out.set(code, entry.meta);
  }
  return Array.from(out.values());
}

export function getActiveLocale(): string {
  return activeLocale;
}

export function resolveLocale(preferred?: string | readonly string[] | null): string {
  if (!preferred) return DEFAULT_LOCALE;
  const list = typeof preferred === 'string' ? [preferred] : preferred;
  const keys = Array.from(registry.keys());
  for (const raw of list) {
    if (!raw || typeof raw !== 'string') continue;
    const tag = normalizeTag(raw);
    if (!tag) continue;

    // Progressive BCP-47 subtag stripping (e.g. zh-Hant-TW -> zh-Hant -> zh)
    const parts = tag.split('-').filter(Boolean);
    for (let len = parts.length; len >= 1; len--) {
      const candidate = parts.slice(0, len).join('-').toLowerCase();
      for (const key of keys) {
        if (key.toLowerCase() === candidate) return key;
      }
    }

    // Fallback: match same primary language subtag if no prefix matched
    const primary = parts[0]?.toLowerCase();
    if (primary) {
      for (const key of keys) {
        if (key.split('-')[0].toLowerCase() === primary) return key;
      }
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
  const entry = registry.get(tag) ?? loaders.get(tag);
  if (entry) return entry.meta.dir;
  const primary = tag.split('-')[0].toLowerCase();
  for (const [key, reg] of registry.entries()) {
    if (key.split('-')[0].toLowerCase() === primary) return reg.meta.dir;
  }
  return RTL_LANGS.has(primary) ? 'rtl' : 'ltr';
}

export function formatNumber(value: number, locale?: string, options?: Intl.NumberFormatOptions): string {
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

export function formatList(items: readonly string[], locale?: string): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  const loc = normalizeTag(locale || activeLocale);
  let lf = listFormatCache.get(loc);
  if (!lf && typeof Intl !== 'undefined' && typeof Intl.ListFormat === 'function') {
    try {
      lf = new Intl.ListFormat(loc, { style: 'long', type: 'conjunction' });
    } catch {
      lf = new Intl.ListFormat(DEFAULT_LOCALE, { style: 'long', type: 'conjunction' });
    }
    listFormatCache.set(loc, lf);
  }
  return lf ? lf.format(items) : items.join(', ');
}

function getOwnMessage(messages: Record<string, string> | undefined, key: string): string | undefined {
  if (!messages || !Object.hasOwn(messages, key)) return undefined;
  return messages[key];
}

export function tKey(key: string, params?: MessageParams, locale?: string): string {
  const loc = locale ? resolveLocale(locale) : activeLocale;
  const localized = getOwnMessage(registry.get(loc)?.messages, key);
  const template =
    localized !== undefined ? localized : getOwnMessage(registry.get(DEFAULT_LOCALE)?.messages, key);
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
  if (count === 0) {
    const zero = getOwnMessage(messages, `${baseKey}.zero`);
    if (zero !== undefined) return zero;
  }
  const cat = getOwnMessage(messages, `${baseKey}.${category}`);
  if (cat !== undefined) return cat;
  return getOwnMessage(messages, `${baseKey}.other`);
}

export function tp(baseKey: PluralBaseKey, count: number, params?: MessageParams, locale?: string): string {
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

export function formatCaveName(
  nameKey: string,
  nameParams?: Record<string, string | number>,
  locale?: string
): string {
  const baseName = tKey(nameKey, undefined, locale);
  if (!nameParams) return baseName;
  const suffix =
    typeof nameParams.dirKey === 'string'
      ? tKey(nameParams.dirKey, undefined, locale)
      : nameParams.numeral !== undefined
        ? String(nameParams.numeral)
        : '';
  if (!suffix) return baseName;
  return t('cave.namedWithSuffix', { name: baseName, suffix }, locale);
}
