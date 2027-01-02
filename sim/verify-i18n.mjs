import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_LOCALE,
  formatNumber,
  getActiveLocale,
  getLocaleDir,
  getSupportedLocales,
  registerLocale,
  resolveLocale,
  setActiveLocale,
  t,
  tKey,
  tp,
  unregisterLocale
} from '../src/i18n/core.ts';
import { HEARTH_TIERS, RESOURCE_META, TIER_INFO } from '../src/core/constants.ts';
import { RECIPES } from '../src/core/recipes.ts';
import { ISLAND_DEFS } from '../src/core/islands.ts';
import { BIOME_DEFS } from '../src/data/biomes.ts';
import {
  DIALOGUES,
  JOURNAL_ENTRIES,
  LORE_POI_SPECS,
  NPC_SPECS,
  STORY_QUESTS
} from '../src/data/story.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const LOCALES_DIR = path.join(ROOT, 'src/locales');
const SRC_DIR = path.join(ROOT, 'src');

const PLURAL_SUFFIXES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

function getPlaceholders(str) {
  const out = new Set();
  const re = /\{([a-zA-Z0-9_]+)\}/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    out.add(m[1]);
  }
  return Array.from(out).sort();
}

function listSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listSourceFiles(abs));
    } else if (entry.isFile() && /\.(ts|svelte)$/.test(entry.name)) {
      out.push(abs);
    }
  }
  return out;
}

console.log('Running i18n/l10n verification...');

// 1. Validate all locale JSON files
const localeFiles = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).sort();
assert.ok(localeFiles.includes('en.json'), 'Expected src/locales/en.json to exist');

const locales = new Map();
for (const file of localeFiles) {
  const code = file.replace(/\.json$/, '');
  const raw = fs.readFileSync(path.join(LOCALES_DIR, file), 'utf8');
  const data = JSON.parse(raw);
  assert.ok(data && typeof data === 'object' && !Array.isArray(data), `${file} must be a JSON object`);
  for (const [k, v] of Object.entries(data)) {
    assert.equal(typeof v, 'string', `${file} key "${k}" must map to a string`);
    assert.ok(v.trim().length > 0, `${file} key "${k}" must not be empty`);
  }
  locales.set(code, data);
}
const en = locales.get('en');
console.log(`  PASS  Parsed ${locales.size} locale file(s), ${Object.keys(en).length} keys in en.json`);

// 2. Secondary locale key & placeholder parity
const enKeys = Object.keys(en);
for (const [code, dict] of locales.entries()) {
  if (code === 'en') continue;
  for (const key of enKeys) {
    assert.ok(Object.prototype.hasOwnProperty.call(dict, key), `Locale "${code}" missing key "${key}"`);
    assert.deepEqual(
      getPlaceholders(dict[key]),
      getPlaceholders(en[key]),
      `Locale "${code}" placeholder mismatch on "${key}"`
    );
  }
  for (const key of Object.keys(dict)) {
    if (Object.prototype.hasOwnProperty.call(en, key)) continue;
    const dot = key.lastIndexOf('.');
    const base = dot > 0 ? key.slice(0, dot) : '';
    const suffix = dot > 0 ? key.slice(dot + 1) : '';
    const isPluralSibling =
      PLURAL_SUFFIXES.has(suffix) &&
      Object.prototype.hasOwnProperty.call(en, `${base}.one`) &&
      Object.prototype.hasOwnProperty.call(en, `${base}.other`);
    assert.ok(isPluralSibling, `Locale "${code}" has unexpected extra key "${key}"`);
    assert.deepEqual(
      getPlaceholders(dict[key]),
      getPlaceholders(en[`${base}.other`]),
      `Locale "${code}" plural placeholder mismatch on "${key}"`
    );
  }
}
console.log('  PASS  Locale key and placeholder parity checks passed');

// 3. Plural form completeness in en.json
let pluralBases = 0;
for (const key of enKeys) {
  if (!key.endsWith('.one')) continue;
  const base = key.slice(0, -4);
  pluralBases++;
  assert.ok(
    Object.prototype.hasOwnProperty.call(en, `${base}.other`),
    `Plural base "${base}" has ".one" but is missing ".other"`
  );
  assert.deepEqual(
    getPlaceholders(en[`${base}.one`]),
    getPlaceholders(en[`${base}.other`]),
    `Plural placeholder mismatch between "${base}.one" and "${base}.other"`
  );
}
assert.ok(pluralBases >= 4, 'Expected at least 4 plural bases in en.json');
console.log(`  PASS  Verified ${pluralBases} plural base key pairs in en.json`);

// 4. Runtime content registry key audit
const registryChecks = [];
for (const def of Object.values(BIOME_DEFS)) {
  registryChecks.push(['BIOME_DEFS', def.nameKey]);
}
for (const meta of Object.values(RESOURCE_META)) {
  registryChecks.push(['RESOURCE_META', meta.labelKey]);
  registryChecks.push(['RESOURCE_META', meta.shortKey]);
}
for (const h of Object.values(HEARTH_TIERS)) {
  registryChecks.push(['HEARTH_TIERS', h.nameKey]);
  registryChecks.push(['HEARTH_TIERS', h.descKey]);
}
for (const tier of Object.values(TIER_INFO)) {
  registryChecks.push(['TIER_INFO', tier.nameKey]);
  registryChecks.push(['TIER_INFO', tier.recommendedKey]);
}
for (const r of RECIPES) {
  registryChecks.push(['RECIPES', r.nameKey]);
  registryChecks.push(['RECIPES', r.descKey]);
}
for (const isl of Object.values(ISLAND_DEFS)) {
  registryChecks.push(['ISLAND_DEFS', isl.nameKey]);
  registryChecks.push(['ISLAND_DEFS', isl.shortNameKey]);
  registryChecks.push(['ISLAND_DEFS', isl.climateKey]);
  registryChecks.push(['ISLAND_DEFS', isl.taglineKey]);
  registryChecks.push(['ISLAND_DEFS', isl.unlockHintKey]);
}
for (const npc of NPC_SPECS) {
  registryChecks.push(['NPC_SPECS', npc.nameKey]);
  registryChecks.push(['NPC_SPECS', npc.titleKey]);
}
for (const poi of LORE_POI_SPECS) {
  registryChecks.push(['LORE_POI_SPECS', poi.titleKey]);
}
for (const entry of JOURNAL_ENTRIES) {
  registryChecks.push(['JOURNAL_ENTRIES', entry.titleKey]);
  registryChecks.push(['JOURNAL_ENTRIES', entry.subtitleKey]);
  registryChecks.push(['JOURNAL_ENTRIES', entry.bodyKey]);
}
for (const quest of STORY_QUESTS) {
  registryChecks.push(['STORY_QUESTS', quest.titleKey]);
  registryChecks.push(['STORY_QUESTS', quest.summaryKey]);
  for (const step of quest.steps) {
    registryChecks.push(['STORY_QUESTS', step.textKey]);
  }
}
for (const script of Object.values(DIALOGUES)) {
  for (const node of Object.values(script.nodes)) {
    registryChecks.push(['DIALOGUES', node.speakerKey]);
    if (node.speakerTitleKey) registryChecks.push(['DIALOGUES', node.speakerTitleKey]);
    registryChecks.push(['DIALOGUES', node.textKey]);
    if (node.choices) {
      for (const ch of node.choices) {
        registryChecks.push(['DIALOGUES', ch.labelKey]);
      }
    }
  }
}
for (const [source, key] of registryChecks) {
  assert.ok(
    Object.prototype.hasOwnProperty.call(en, key),
    `${source} references missing i18n key "${key}"`
  );
}
console.log(`  PASS  All ${registryChecks.length} content registry i18n keys exist in en.json`);

// 5. Static source scan for literal t('...'), tKey('...'), tp('...') calls
const srcFiles = listSourceFiles(SRC_DIR);
const tRe = /\b(?:t|tKey|translate)\(\s*'([^']+)'/g;
const tpRe = /\btp\(\s*'([^']+)'/g;
let staticCalls = 0;
for (const file of srcFiles) {
  const rel = path.relative(ROOT, file);
  const txt = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = tRe.exec(txt)) !== null) {
    const key = m[1];
    staticCalls++;
    assert.ok(
      Object.prototype.hasOwnProperty.call(en, key),
      `${rel} references missing i18n key "${key}"`
    );
  }
  while ((m = tpRe.exec(txt)) !== null) {
    const base = m[1];
    staticCalls++;
    assert.ok(
      Object.prototype.hasOwnProperty.call(en, `${base}.one`) &&
        Object.prototype.hasOwnProperty.call(en, `${base}.other`),
      `${rel} references missing plural base "${base}"`
    );
  }
}
console.log(`  PASS  All ${staticCalls} static t/tKey/tp call sites exist in en.json`);

// 6. Mobile short-label length budgets
const budgetIssues = [];
for (const key of enKeys) {
  const val = en[key];
  if (key.startsWith('resource.') && key.endsWith('.short') && val.length > 6) {
    budgetIssues.push(`${key}="${val}" (${val.length} > 6)`);
  }
  if ((key === 'hud.dash' || key === 'hud.pulse') && val.length > 12) {
    budgetIssues.push(`${key}="${val}" (${val.length} > 12)`);
  }
  if (key.startsWith('action.') && val.length > 16) {
    budgetIssues.push(`${key}="${val}" (${val.length} > 16)`);
  }
  if (/^canvas\.waypoint\.(exit|crown|relic|bell)$/.test(key) && val.length > 12) {
    budgetIssues.push(`${key}="${val}" (${val.length} > 12)`);
  }
}
assert.deepEqual(budgetIssues, [], `Mobile HUD length budget exceeded: ${budgetIssues.join(', ')}`);
console.log('  PASS  Mobile short-label length budgets satisfied');

// 7. Unit tests for src/i18n/core.ts
assert.equal(getActiveLocale(), DEFAULT_LOCALE);
assert.equal(t('hud.dayPhase', { day: 3, phase: t('phase.dusk') }), 'Day 3 · Dusk');
assert.equal(tKey('nonexistent.sample.key'), 'nonexistent.sample.key');
assert.equal(tp('stats.vaults', 0), '0 Vaults');
assert.equal(tp('stats.vaults', 1), '1 Vault');
assert.equal(tp('stats.vaults', 4), '4 Vaults');

// BCP-47 resolution & RTL detection
assert.equal(resolveLocale('en-GB'), 'en');
assert.equal(resolveLocale(['xx-YY', 'en-US']), 'en');
assert.equal(resolveLocale('fr-FR'), 'en');
assert.equal(getLocaleDir('en'), 'ltr');
assert.equal(getLocaleDir('ja'), 'ltr');
assert.equal(getLocaleDir('ar'), 'rtl');
assert.equal(getLocaleDir('ar-EG'), 'rtl');
assert.equal(getLocaleDir('he'), 'rtl');

// Number formatting across locales
assert.equal(formatNumber(12345, 'en'), '12,345');
assert.equal(formatNumber(12345, 'de'), '12.345');

// Synthetic multi-locale registration: Polish plurals (one/few/many) + fallback to en
registerLocale(
  { code: 'pl', name: 'Polish', nativeName: 'Polski', dir: 'ltr' },
  {
    'stats.vaults.one': '{count} krypta',
    'stats.vaults.few': '{count} krypty',
    'stats.vaults.many': '{count} krypt',
    'stats.vaults.other': '{count} krypty',
    'hud.dash': 'Zryw'
  }
);
try {
  assert.ok(getSupportedLocales().some((l) => l.code === 'pl'));
  assert.equal(setActiveLocale('pl-PL'), 'pl');
  assert.equal(t('hud.dash'), 'Zryw');
  assert.equal(t('hud.pulse'), 'Pulse'); // falls back to en
  assert.equal(tp('stats.vaults', 1), '1 krypta');
  assert.equal(tp('stats.vaults', 2), '2 krypty');
  assert.equal(tp('stats.vaults', 5), '5 krypt');
} finally {
  unregisterLocale('pl');
}

// Synthetic RTL locale registration check
registerLocale(
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl' },
  { 'hud.dash': 'اندفاع' }
);
try {
  assert.equal(getLocaleDir('ar'), 'rtl');
  assert.equal(setActiveLocale('ar'), 'ar');
  assert.equal(getLocaleDir(), 'rtl');
} finally {
  unregisterLocale('ar');
}

assert.equal(getActiveLocale(), DEFAULT_LOCALE);
console.log('  PASS  i18n core runtime tests (interpolation, fallback, plurals, BCP-47, RTL, Intl.NumberFormat)');

console.log('\ni18n/l10n verification passed!');
