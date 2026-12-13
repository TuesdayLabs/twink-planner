// P-67 (a): "Copy for the addon" (account menu) puts the PlannerCompanion addon's /planner import string on the
// clipboard: PCP1:<adler32 of the UTF-8 JSON, 8 hex>:<base64 of the same bytes>. The addon's Plans.lua is the
// contract: it keeps only the fields it knows, with their types checked, and counts the rest as dropped. These tests
// mirror its checkers (PLANS below, copied from addons/PlannerCompanion/Plans.lua in the WoW repo, 2026-12-10) and
// require a page string to come through with nothing dropped, no "|" and no nulls. Set PCP_OUT to a file path to
// keep one real string, e.g. to import it through the addon's own Lua.
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { openPlanner, SCENARIOS, OWNER } from './helpers.mjs';

const SOULFORGE_FACEGUARD = 226989, SOULFORGE_GREATHELM = 226976;
const DARKSPEAR_PENDANT = 272072, SEAL_OF_THE_EXPEDITION = 271917;   // Horde-only and Alliance-only neck goals

// Faction and stats per client id, from the same data files the page reads.
const FACTION = new Map(), STATS = new Map();
for (const f of ['items.json', 'items-60.json']) {
  for (const it of JSON.parse(readFileSync(new URL(`../docs/data/${f}`, import.meta.url), 'utf8')).items) {
    FACTION.set(it.id, it.faction);
    STATS.set(it.id, it.stats || {});
  }
}

// ---- Plans.lua, mirrored: each checker returns the clean value or undefined (the addon drops it and counts it).
const SLOTS = new Set(['head', 'neck', 'shoulder', 'back', 'chest', 'shirt', 'tabard', 'wrist', 'hands', 'waist', 'legs',
  'feet', 'finger1', 'finger2', 'trinket1', 'trinket2', 'mainhand', 'offhand', 'ranged']);
const FAMILIES = new Set(['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'finger',
  'trinket', 'mainhand', 'offhand', 'ranged']);
const oneOf = (...vals) => v => (typeof v === 'string' && vals.includes(v) ? v : undefined);
const text = () => v => (typeof v === 'string' && v.replace(/\|/g, '') !== '' ? v : undefined);
const int = (lo, hi) => v => (Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);
const num = (lo, hi) => v => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);
const bool = v => (typeof v === 'boolean' ? v : undefined);
const icon = v => (typeof v === 'number' ? int(1, 99999999)(v) : typeof v === 'string' && /^[A-Za-z0-9_]+$/.test(v) && v.length <= 80 ? v : undefined);
const ITEM = int(1, 9999999), LEVEL = int(0, 80);
const ENTRY = {
  item: ITEM, name: text(), quality: oneOf('poor', 'common', 'uncommon', 'rare', 'epic', 'legendary'), icon, ilvl: LEVEL,
  req: LEVEL, tier: oneOf('T0', 'T0.5'), source: text(), label: text(), where: text(), note: text(),
};
const TARGET = { ...ENTRY, slot: v => (SLOTS.has(v) ? v : undefined), have: bool, step: int(1, 99), worn: int(0, 9999999),
  worn_ilvl: LEVEL, goal: bool, upto: ITEM, after: ITEM, after_ilvl: LEVEL, unverified: bool };
const ALT = { ...ENTRY, score: num(-100000, 100000), faction: oneOf('horde', 'alliance'), two_hand: bool };
const BUILD = {
  id: v => (typeof v === 'string' && /^[A-Za-z0-9_-]{2,40}$/.test(v) ? v : undefined), name: text(), level: int(1, 60),
  mode: oneOf('twink', 'levelling', 'main'), class: oneOf('warrior', 'paladin', 'hunter', 'rogue', 'priest', 'shaman', 'mage', 'warlock', 'druid'),
  race: text(), spec: text(), mine: bool, from: text(), plans: bool, alts_spec: text(),
  faction: v => (typeof v === 'string' && ['horde', 'alliance'].includes(v.toLowerCase()) ? v : undefined),
};
const TOP = new Set(['format', 'schema', 'exported', 'client_build', 'builds']);

// Every field Plans.lua would drop, as "path: reason" lines (empty when the addon keeps everything).
function dropped(doc) {
  const out = [];
  const check = (obj, spec, path) => {
    for (const [k, v] of Object.entries(obj)) {
      if (!(k in spec)) out.push(`${path}.${k}: not in Plans.lua`);
      else if (spec[k](v) === undefined) out.push(`${path}.${k}: ${JSON.stringify(v)} fails its check`);
    }
  };
  for (const k of Object.keys(doc)) if (!TOP.has(k)) out.push(`${k}: not a top-level field`);
  if (doc.builds.length > 40) out.push('more than 40 builds');
  doc.builds.forEach((b, i) => {
    const { targets, alts, ...rest } = b;
    check(rest, BUILD, `builds[${i}]`);
    if (targets.length > 60) out.push(`builds[${i}]: more than 60 targets`);
    targets.forEach((t, j) => check(t, TARGET, `builds[${i}].targets[${j}]`));
    for (const [fam, list] of Object.entries(alts || {})) {
      if (!FAMILIES.has(fam)) out.push(`builds[${i}].alts.${fam}: not a slot family`);
      if (list.length > 12) out.push(`builds[${i}].alts.${fam}: more than 12`);
      list.forEach((a, j) => { check(a, ALT, `builds[${i}].alts.${fam}[${j}]`); if (!ITEM(a.item)) out.push(`builds[${i}].alts.${fam}[${j}]: no item`); });
    }
  });
  return out;
}

function adler32(buf) {
  let a = 1, b = 0;
  for (const x of buf) { a = (a + x) % 65521; b = (b + a) % 65521; }
  return b.toString(16).padStart(4, '0') + a.toString(16).padStart(4, '0');
}
// The addon's Codec.decodeString, in Node: prefix, checksum, base64, JSON.
function decode(s) {
  const m = s.match(/^PCP1:([0-9a-f]{8}):([A-Za-z0-9+/]+={0,2})$/);
  expect(m, 'PCP1:<8 hex>:<base64>').toBeTruthy();
  expect(m[2].length % 4).toBe(0);
  const bytes = Buffer.from(m[2], 'base64');
  expect(bytes.toString('base64')).toBe(m[2]);   // standard alphabet with padding, nothing lost
  expect(adler32(bytes)).toBe(m[1]);
  return { doc: JSON.parse(bytes.toString('utf8')), json: bytes.toString('utf8') };
}
// Every string and every null anywhere in the document.
function walk(v, fn, path = '') {
  fn(v, path);
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, fn, `${path}.${k}`);
}
// The script's where_from_text.
function whereFromText(t) {
  if (!t) return null;
  for (const sep of [' — ', ' - ', ': ']) if (t.includes(sep)) { t = t.split(sep)[0]; break; }
  return t.trim().replace(/ drop$/, '');
}

const scenario = () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.owned = [{ char_id: 'priest', item_id: 'battle_healers_cloak' }];
  s.tables.characters[0].name = 'Pastor|cffff0000 Bedtime|r';   // a colour code in a build name: never reaches the game
  s.tables.characters.push(
    { id: 'c-prot01', name: 'Darker Tuesday', class: 'paladin', race: 'undead', profile: 'Tank', level: 60,
      spec: 'protection', offspec: null, owner_id: OWNER },
    { id: 'c-prot02', name: 'Light Tuesday', class: 'paladin', race: 'human', profile: 'Tank', level: 60,
      spec: 'protection', offspec: null, owner_id: OWNER },
    { id: 'c-lvl01', name: 'Slow Tuesday', class: 'paladin', race: 'undead', profile: null, level: 40, mode: 'levelling',
      spec: 'protection', offspec: null, owner_id: OWNER });
  s.tables.slots = [{ char_id: 'c-prot01', slot: 'head', equipped_item: String(SOULFORGE_GREATHELM), enchant: null, worn_item: null }];
  return s;
};

async function pageString(page) {
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS);
  return page.evaluate(async () => { await addonPasteReady(); return addonPasteString(); });
}

test('P-67: the copy string decodes like the addon reads it, and Plans.lua would keep every field', async ({ page }) => {
  const { errors } = await openPlanner(page, scenario);
  const s = await pageString(page);
  if (process.env.PCP_OUT) writeFileSync(process.env.PCP_OUT, s + '\n', 'ascii');
  // The same builds as the download, to compare with the WoW repo's build-companion-data.py --addon ... --paste.
  if (process.env.PCP_ADDON_JSON_OUT) writeFileSync(process.env.PCP_ADDON_JSON_OUT, JSON.stringify(await page.evaluate(() => addonExport())), 'utf8');
  const { doc, json } = decode(s);
  expect(doc).toMatchObject({ format: 'planner-companion', schema: 1 });
  expect(doc.client_build).toMatch(/^1\.\d+/);
  expect(doc.builds.map(b => b.id)).toEqual(['c-lvl01', 'c-prot01', 'c-prot02', 'priest', 'warrior']);   // sorted, as the script
  expect(dropped(doc)).toEqual([]);
  const bad = [];
  walk(doc, (v, p) => {
    if (v === null) bad.push(`${p}: null`);
    if (typeof v === 'string' && /[|\u0000-\u001f]/.test(v)) bad.push(`${p}: ${JSON.stringify(v)}`);
  });
  expect(bad).toEqual([]);
  expect(doc.builds.find(b => b.id === 'priest').name).toBe('Pastorcffff0000 Bedtimer');
  expect(json).not.toMatch(/u-owner|u-friend|@/);   // build names only: no member ids or emails
  expect(errors).toEqual([]);
});

test('P-67: the priest twink: client facts, derived where, mark from the page, alts per family by the page ranking', async ({ page }) => {
  await openPlanner(page, scenario);
  const { doc } = decode(await pageString(page));
  const priest = doc.builds.find(b => b.id === 'priest');
  expect(priest).toMatchObject({ level: 18, mode: 'twink', class: 'priest', race: 'undead', faction: 'horde', mine: true });
  expect(priest.from).toMatch(/^page copy \d{4}-\d\d-\d\d$/);
  expect(priest).not.toHaveProperty('plans');
  const verified = priest.targets.filter(t => !t.unverified);
  expect(verified.length).toBeGreaterThan(10);
  for (const t of verified) {
    expect(Number.isInteger(t.item), t.name).toBe(true);
    expect(t.quality, t.name).toMatch(/^(poor|common|uncommon|rare|epic|legendary)$/);
    expect(typeof t.icon, t.name).toBe('string');
    expect(Number.isInteger(t.ilvl) && Number.isInteger(t.req), t.name).toBe(true);
  }
  for (const t of priest.targets) {
    expect(typeof t.item === 'number').toBe(!t.unverified);
    // where: the fact overlay's dungeon (or Quests), else from the page's source text, else "Unknown source".
    if (t.label === 'page') expect(t.where, t.slot).toBe(whereFromText(t.source) || 'Unknown source');
    else if (t.source) expect(t.where === 'Quests' || t.source.endsWith(', ' + t.where) || t.source === t.where, t.slot).toBe(true);
    else expect(t.where).toBe('Unknown source');
  }
  expect(priest.targets.some(t => t.label === 'page' && t.where !== t.source)).toBe(true);   // derived, not copied
  expect(priest.targets.find(t => t.slot === 'back')).toMatchObject({ name: "Battle Healer's Cloak", have: true });
  expect(priest.targets.find(t => t.slot === 'head').have).toBe(false);

  // Alternatives: every family the class wears, at most 5, best first, wearable at the bracket cap (19).
  expect(priest.alts_spec).toBeTruthy();
  for (const fam of ['head', 'neck', 'back', 'chest', 'finger', 'trinket', 'mainhand', 'ranged']) expect(priest.alts[fam], fam).toBeTruthy();
  for (const [fam, list] of Object.entries(priest.alts)) {
    expect(list.length, fam).toBeGreaterThan(0);
    expect(list.length, fam).toBeLessThanOrEqual(5);
    for (let i = 1; i < list.length; i++) expect(list[i - 1].score, fam).toBeGreaterThanOrEqual(list[i].score);
    for (const a of list) {
      expect(a.req, a.name).toBeLessThanOrEqual(19);
      expect(FACTION.get(a.item), a.name).not.toBe('alliance');
      expect(Object.keys(STATS.get(a.item)).length, `${a.name} has stats (no costume masks)`).toBeGreaterThan(0);
      expect(a.source && a.label && a.quality, a.name).toBeTruthy();
    }
  }
  // Where an alternative comes from: the fact overlay, else our pick's hand-typed source (where derived from it).
  const all = Object.values(priest.alts).flat();
  expect(all.some(a => a.label === 'draft')).toBe(true);
  for (const a of all) {
    if (a.label === 'draft') expect(a.where, a.name).toBe(whereFromText(a.source));
    if (a.label === 'client') expect(a).not.toHaveProperty('where');
  }
  // The same order the page's own ranking gives (rankScore for this character, its spec when set).
  const pageTop = await page.evaluate(ids => ids.map(id => rankScore(INV.get(String(id)), 'priest')), priest.alts.head.map(a => a.item));
  expect([...pageTop].sort((a, b) => b - a)).toEqual(pageTop);
});

test('P-67: a Main lists the plan step before the goal; alternatives come from goals-60 for its faction', async ({ page }) => {
  await openPlanner(page, scenario);
  const { doc } = decode(await pageString(page));
  const main = doc.builds.find(b => b.id === 'c-prot01');
  expect(main).toMatchObject({ mode: 'main', level: 60, class: 'paladin', spec: 'Protection', faction: 'horde', plans: true, alts_spec: 'Protection' });
  const heads = main.targets.filter(t => t.slot === 'head');
  expect(heads.map(t => t.item)).toEqual([SOULFORGE_GREATHELM, SOULFORGE_FACEGUARD]);   // Now, then Then
  const [plan, goal] = heads;
  expect(plan).toMatchObject({ upto: SOULFORGE_FACEGUARD, have: false, name: 'Soulforge Greathelm', tier: 'T0.5' });
  expect(plan).not.toHaveProperty('goal');
  expect(goal).toMatchObject({ goal: true, after: SOULFORGE_GREATHELM, after_ilvl: plan.ilvl, tier: 'T0.5' });
  expect(typeof goal.ilvl).toBe('number');
  // Slots with nothing planned carry the goal alone.
  expect(main.targets.filter(t => t.slot === 'neck')).toEqual([expect.objectContaining({ item: DARKSPEAR_PENDANT, goal: true })]);
  expect(main.targets.some(t => 'upto' in t && t.slot !== 'head')).toBe(false);

  // Alternatives from goals-60: top 5 plus tier pieces below the cut; never the other faction's.
  for (const [fam, list] of Object.entries(main.alts)) {
    expect(list.slice(5).every(a => a.tier), fam).toBe(true);
    for (const a of list) expect(FACTION.get(a.item), a.name).not.toBe('alliance');
  }
  expect(main.alts.neck.map(a => a.item)).toContain(DARKSPEAR_PENDANT);
  const human = doc.builds.find(b => b.id === 'c-prot02');
  expect(human.faction).toBe('alliance');
  expect(human.alts.neck.map(a => a.item)).toContain(SEAL_OF_THE_EXPEDITION);
  expect(human.alts.neck.map(a => a.item)).not.toContain(DARKSPEAR_PENDANT);
  for (const list of Object.values(human.alts)) for (const a of list) expect(FACTION.get(a.item), a.name).not.toBe('horde');

  // A Levelling build ranks client items up to its own level, its faction's only.
  const lvl = doc.builds.find(b => b.id === 'c-lvl01');
  expect(lvl).toMatchObject({ mode: 'levelling', level: 40 });
  expect(lvl).not.toHaveProperty('plans');
  for (const list of Object.values(lvl.alts)) {
    expect(list.length).toBeLessThanOrEqual(5);
    for (const a of list) { expect(a.req).toBeLessThanOrEqual(40); expect(FACTION.get(a.item), a.name).not.toBe('alliance'); }
  }
});

test('P-67: the menu item copies to the clipboard and says how many characters', async ({ page }) => {
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => { window.__copied.push(t); return Promise.resolve(); } } });
  });
  await openPlanner(page, scenario);
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS);
  await page.locator('#btn-user').click();
  await page.getByRole('menuitem', { name: 'Copy for the addon' }).click();
  await expect.poll(() => page.evaluate(() => window.__copied.length)).toBe(1);
  const s = await page.evaluate(() => window.__copied[0]);
  expect(decode(s).doc.format).toBe('planner-companion');
  await expect(page.locator('#toast')).toHaveText(`Copied ${s.length} characters. In game: /planner import, paste, Import.`);
  await expect(page.locator('#addon-copy-overlay')).toBeHidden();
});

test('P-67: when the browser will not copy, the string is shown read-only to select by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
    document.execCommand = () => false;
  });
  await openPlanner(page, scenario);
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS);
  await page.locator('#btn-user').click();
  await page.getByRole('menuitem', { name: 'Copy for the addon' }).click();
  const box = page.locator('#addon-copy-text');
  await expect(page.locator('#addon-copy-overlay')).toBeVisible();
  await expect(box).toHaveAttribute('readonly', '');
  const s = await box.inputValue();
  expect(decode(s).doc.builds.length).toBe(5);
  await page.keyboard.press('Escape');
  await expect(page.locator('#addon-copy-overlay')).toBeHidden();
});
