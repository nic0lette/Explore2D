import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { HEARTH_TIERS, RESOURCE_META, TIER_INFO } from '../../src/core/constants.ts';
import { ISLAND_DEFS } from '../../src/core/islands.ts';
import { RECIPES } from '../../src/core/recipes.ts';
import { BIOME_DEFS } from '../../src/data/biomes.ts';
import { DIALOGUES, JOURNAL_ENTRIES, LORE_POI_SPECS, NPC_SPECS, STORY_QUESTS } from '../../src/data/story.ts';
import * as i18nCore from '../../src/i18n/core.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const LOCALES_DIR = path.join(ROOT, 'src/locales');
const SRC_DIR = path.join(ROOT, 'src');
const PLURAL_SUFFIXES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

function getPlaceholders(str) {
  const out = new Set();
  const re = /\{([a-zA-Z0-9_]+)\}/g;
  let m;
  while ((m = re.exec(str)) !== null) out.add(m[1]);
  return Array.from(out).sort();
}

function listSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(abs));
    else if (entry.isFile() && /\.(ts|svelte)$/.test(entry.name)) out.push(abs);
  }
  return out;
}

test('i18n tKey blocks Object.prototype keys via Object.hasOwn', () => {
  assert.equal(i18nCore.tKey('toString'), 'toString');
  assert.equal(i18nCore.tKey('constructor'), 'constructor');
  assert.equal(i18nCore.tKey('__proto__'), '__proto__');
  assert.equal(i18nCore.tKey('hasOwnProperty'), 'hasOwnProperty');
});

test('i18n resolveLocale performs progressive BCP-47 subtag stripping', () => {
  i18nCore.registerLocale(
    { code: 'zh', name: 'Chinese', nativeName: '中文', dir: 'ltr' },
    { 'app.title': 'ZH' }
  );
  i18nCore.registerLocale(
    { code: 'zh-Hant', name: 'Traditional Chinese', nativeName: '繁體中文', dir: 'ltr' },
    { 'app.title': 'ZH-HANT' }
  );
  try {
    assert.equal(i18nCore.resolveLocale('zh-Hant-TW'), 'zh-Hant');
    assert.equal(i18nCore.resolveLocale('zh-Hant-HK'), 'zh-Hant');
    assert.equal(i18nCore.resolveLocale('zh-Hans-CN'), 'zh');
  } finally {
    i18nCore.unregisterLocale('zh-Hant');
    i18nCore.unregisterLocale('zh');
  }
});

test('i18n exports formatList and lazy locale loader helpers', async () => {
  assert.equal(typeof i18nCore.formatList, 'function', 'formatList must be exported');
  const formatted = i18nCore.formatList(['Wood', 'Stone', 'Berry'], 'en');
  assert.ok(formatted.includes('Wood') && formatted.includes('Stone') && formatted.includes('Berry'));

  assert.equal(typeof i18nCore.registerLocaleLoader, 'function', 'registerLocaleLoader must be exported');
  assert.equal(typeof i18nCore.ensureLocaleLoaded, 'function', 'ensureLocaleLoaded must be exported');
  let loads = 0;
  i18nCore.registerLocaleLoader(
    { code: 'eo-test', name: 'Esperanto Test', nativeName: 'Esperanto', dir: 'ltr' },
    async () => {
      loads++;
      return { 'app.title': 'Esploru2D' };
    }
  );
  try {
    const ok = await i18nCore.ensureLocaleLoaded('eo-test');
    assert.equal(ok, true);
    assert.equal(loads, 1);
    assert.equal(i18nCore.tKey('app.title', undefined, 'eo-test'), 'Esploru2D');
  } finally {
    i18nCore.unregisterLocale('eo-test');
  }
});

test('i18n locale JSONs, registries, static single/double-quote scan, zero orphans, and length budgets', () => {
  const localeFiles = fs
    .readdirSync(LOCALES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
  assert.ok(localeFiles.includes('en.json'));

  const locales = new Map();
  for (const file of localeFiles) {
    const code = file.replace(/\.json$/, '');
    const data = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, file), 'utf8'));
    for (const [k, v] of Object.entries(data)) {
      assert.equal(typeof v, 'string', `${file} key "${k}" must be a string`);
      assert.ok(v.trim().length > 0, `${file} key "${k}" must not be empty`);
    }
    locales.set(code, data);
  }
  const en = locales.get('en');
  const enKeys = Object.keys(en);

  // Secondary locale parity
  for (const [code, dict] of locales.entries()) {
    if (code === 'en') continue;
    for (const key of enKeys) {
      assert.ok(Object.hasOwn(dict, key), `Locale "${code}" missing key "${key}"`);
      assert.deepEqual(
        getPlaceholders(dict[key]),
        getPlaceholders(en[key]),
        `Placeholder mismatch in ${code}:${key}`
      );
    }
  }

  // Plural completeness
  for (const key of enKeys) {
    if (!key.endsWith('.one')) continue;
    const base = key.slice(0, -4);
    assert.ok(Object.hasOwn(en, `${base}.other`), `Missing plural .other for "${base}"`);
  }

  // Registry keys (also mark them as referenced for orphan detection)
  const referenced = new Set();
  const requireKey = (k, ctx) => {
    assert.ok(Object.hasOwn(en, k), `Missing en.json key "${k}" (${ctx})`);
    referenced.add(k);
  };

  for (const b of Object.values(BIOME_DEFS)) requireKey(b.nameKey, `biome:${b.key}`);
  for (const [id, m] of Object.entries(RESOURCE_META)) {
    requireKey(m.labelKey, `resource:${id}`);
    requireKey(m.shortKey, `resource:${id}`);
  }
  for (const [lvl, h] of Object.entries(HEARTH_TIERS)) {
    requireKey(h.nameKey, `hearth:${lvl}`);
    requireKey(h.descKey, `hearth:${lvl}`);
  }
  for (const [tier, info] of Object.entries(TIER_INFO)) {
    requireKey(info.nameKey, `tier:${tier}`);
    requireKey(info.recommendedKey, `tier:${tier}`);
  }
  for (const r of RECIPES) {
    requireKey(r.nameKey, `recipe:${r.id}`);
    requireKey(r.descKey, `recipe:${r.id}`);
  }
  for (const isl of Object.values(ISLAND_DEFS)) {
    requireKey(isl.nameKey, `island:${isl.id}`);
    requireKey(isl.shortNameKey, `island:${isl.id}`);
    requireKey(isl.climateKey, `island:${isl.id}`);
    requireKey(isl.taglineKey, `island:${isl.id}`);
    requireKey(isl.unlockHintKey, `island:${isl.id}`);
  }
  for (const npc of NPC_SPECS) {
    requireKey(npc.nameKey, `npc:${npc.id}`);
    requireKey(npc.titleKey, `npc:${npc.id}`);
  }
  for (const poi of LORE_POI_SPECS) requireKey(poi.titleKey, `poi:${poi.id}`);
  for (const q of STORY_QUESTS) {
    requireKey(q.titleKey, `quest:${q.id}`);
    requireKey(q.summaryKey, `quest:${q.id}`);
    for (const step of q.steps) requireKey(step.textKey, `quest:${q.id}`);
  }
  for (const je of JOURNAL_ENTRIES) {
    requireKey(je.titleKey, `journal:${je.id}`);
    requireKey(je.subtitleKey, `journal:${je.id}`);
    requireKey(je.bodyKey, `journal:${je.id}`);
  }
  for (const dlg of Object.values(DIALOGUES)) {
    for (const node of Object.values(dlg.nodes)) {
      requireKey(node.speakerKey, `dialogue:${dlg.id}:${node.id}:speaker`);
      if (node.speakerTitleKey)
        requireKey(node.speakerTitleKey, `dialogue:${dlg.id}:${node.id}:speakerTitle`);
      requireKey(node.textKey, `dialogue:${dlg.id}:${node.id}`);
      if (node.choices) {
        for (const ch of node.choices) requireKey(ch.labelKey, `dialogue:${dlg.id}:${node.id}:${ch.id}`);
      }
    }
  }

  // Static scan matching both single and double quotes across src/
  const callRe = /\b(?:i18n\.)?(t|tp|tKey|translate|tCore|tpCore|tKeyCore)\(\s*(['"])([a-zA-Z0-9_.-]+)\2/g;
  const anyKeyPropRe = /(['"])([a-z][a-zA-Z0-9_]*\.[a-zA-Z0-9_.-]+)\1/g;
  const files = listSourceFiles(SRC_DIR);
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    let m;
    callRe.lastIndex = 0;
    while ((m = callRe.exec(text)) !== null) {
      const fn = m[1];
      const key = m[3];
      if (fn === 'tp' || fn === 'tpCore') {
        requireKey(`${key}.one`, `${rel}:${fn}`);
        requireKey(`${key}.other`, `${rel}:${fn}`);
      } else {
        requireKey(key, `${rel}:${fn}`);
      }
    }
    anyKeyPropRe.lastIndex = 0;
    while ((m = anyKeyPropRe.exec(text)) !== null) {
      if (Object.hasOwn(en, m[2])) referenced.add(m[2]);
    }
  }

  // Dynamic key prefixes constructed at runtime (e.g. `phase.${p}`, `cave.dir.${d}`)
  const dynamicPrefixes = ['phase.', 'cave.dir.', 'portal.', 'toast.weather.', 'stats.', 'weather.'];
  const orphans = enKeys.filter((k) => {
    if (referenced.has(k)) return false;
    if (dynamicPrefixes.some((p) => k.startsWith(p))) return false;
    const dot = k.lastIndexOf('.');
    if (dot > 0 && PLURAL_SUFFIXES.has(k.slice(dot + 1)) && referenced.has(`${k.slice(0, dot)}.one`))
      return false;
    return true;
  });
  assert.deepEqual(orphans, [], `Found orphan en.json keys: ${orphans.join(', ')}`);

  // Mobile length budgets across all locales
  const budgets = [
    ['hud.dash', 10],
    ['hud.pulse', 10],
    ['action.act', 10],
    ['action.gather', 12],
    ['common.close', 12]
  ];
  for (const [code, dict] of locales.entries()) {
    for (const [key, maxLen] of budgets) {
      assert.ok(dict[key].length <= maxLen, `${code}:${key} "${dict[key]}" exceeds mobile budget ${maxLen}`);
    }
  }
});
