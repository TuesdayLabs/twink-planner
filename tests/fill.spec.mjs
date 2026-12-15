// P-122 (owner 2026-12-14): a new character starts with the best item in every slot, by the same ranking the slot
// lists show, and "Fill empty slots" on the Gear tab does the same for an existing character without touching
// planned slots. Undo takes the fill back.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, writes, OWNER, openView, pickCharacter } from './helpers.mjs';

const ready = page => page.waitForFunction(() => INV && INV.size > 1000 && SPECS && RECIPE_BY_ITEM);
const plan = (page, id) => page.evaluate(cid => ({ ...(state.equipped[cid] || {}) }), id);
const slotRows = page => writes(page).then(ws => ws.filter(w => w.table === 'slots' && w.op === 'upsert')
  .flatMap(w => [].concat(w.payload)));

// The item ids the slot panel offers first: the top of "Our picks" and of "Every item that fits".
async function topOfSlot(page, label) {
  await page.getByRole('button', { name: new RegExp(`^${label}[: (]`) }).click();
  const first = async loc => {
    const el = loc.first();
    if (!(await el.count())) return null;
    const m = /equipItem\('[^']+',\s*'([^']+)'\)/.exec(await el.getAttribute('onclick'));
    return m && m[1];
  };
  await expect(page.locator('#slot-all-list [onclick^="equipItem"]').first()).toBeVisible();
  // The first .space-y-2 under the panel is "Our picks", the second "Every item that fits".
  const picks = page.locator('#inspector-body > .space-y-2').first().locator('[onclick^="equipItem"]');
  return [await first(picks), await first(page.locator('#slot-all-list [onclick^="equipItem"]'))];
}

test('New character: a level-19 Tauren Beast Mastery hunter starts with the best item in every slot', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await ready(page);
  await page.locator('#view-home').getByRole('button', { name: '+ New character', exact: true }).click();
  await page.locator('#nc-name').fill('Uncertain Name');
  await page.locator('#nc-faction-horde').click();
  await page.locator('#nc-races').getByRole('button', { name: 'Tauren' }).click();
  await page.locator('#nc-classes').getByRole('button', { name: 'Hunter' }).click();
  await page.locator('#nc-spec').selectOption('beast_mastery');
  await page.locator('#newchar-overlay').getByRole('button', { name: 'Create character' }).click();
  await expect(page.locator('#toast')).toContainText('created with the best item in');

  const cid = await page.evaluate(() => state.char);
  const p = await plan(page, cid);
  const filled = Object.keys(p).filter(s => p[s]);
  // Shirt and tabard stay empty; the rest that a 19 hunter can wear is filled (no off-hand: hunters dual wield at 20).
  expect(filled).not.toContain('shirt');
  expect(filled).not.toContain('tabard');
  for (const s of ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
    'finger1', 'finger2', 'trinket1', 'trinket2', 'mainhand', 'ranged']) expect(filled, s).toContain(s);
  // What it chose, attached to the report for a human read.
  const names = await page.evaluate(pl => Object.entries(pl).filter(([, k]) => k)
    .map(([s, k]) => `${s}: ${getItem(k).name} (req ${getItem(k).reqLevel}, ${getItem(k).quality})`), p);
  await test.info().attach('fill.txt', { body: names.join('\n'), contentType: 'text/plain' });
  // Tunic of Westfall is an Alliance quest's bind-on-pickup reward (fact item:2041:source.quest:166): never for a Tauren.
  expect(Object.values(p)).not.toContain('2041');
  expect(p.finger1).not.toBe(p.finger2);
  expect(p.trinket1).not.toBe(p.trinket2);
  // One upsert carried every filled slot to the database.
  const rows = await slotRows(page);
  expect(rows.filter(r => r.char_id === cid && r.equipped_item).map(r => r.slot).sort()).toEqual(filled.sort());

  // P-126: enchants too, in the same upsert. Run speed on the boots; nothing on head or shoulder (those need a
  // level 50+ quest) or the belt (Engineering 250).
  const en = await page.evaluate(id => Object.fromEntries(Object.keys(SLOTS).map(s => [s, activeEnchant(id, s)?.id || ''])), cid);
  expect(en).toMatchObject({ head: '', shoulder: '', waist: '', feet: '8737', ranged: '32' });
  for (const s of ['neck', 'back', 'chest', 'wrist', 'hands', 'legs', 'mainhand']) expect(en[s], s).toBeTruthy();
  expect(rows.find(r => r.slot === 'feet')).toMatchObject({ enchant: '8737' });

  // Each fill is the top of what the slot panel ranks first.
  await openView(page, 'paperdoll');
  for (const [slot, label] of [['chest', 'Chest'], ['legs', 'Legs'], ['ranged', 'Ranged']]) {
    expect(await topOfSlot(page, label), slot).toContain(p[slot]);
  }
});

test('Fill empty slots: fills only what is empty, keeps planned slots, and Undo takes it back', async ({ page }) => {
  const s = SCENARIOS.admin();
  s.tables.characters.push({ id: 'c-hunt01', name: 'Brisket Tuesday', class: 'hunter', race: 'tauren', profile: 'Damage',
    level: 19, spec: 'beast_mastery', offspec: null, owner_id: OWNER });
  s.tables.slots.push({ char_id: 'c-hunt01', slot: 'chest', equipped_item: '821', enchant: 'none' });   // Riverpaw Leather Vest: a weak pick the fill must keep
  await openPlanner(page, s);
  await ready(page);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'c-hunt01');
  const before = await plan(page, 'c-hunt01');
  await page.locator('#btn-fill-best').click();
  await expect(page.locator('#toast')).toContainText('Filled');
  const after = await plan(page, 'c-hunt01');
  expect(after.chest).toBe(before.chest);
  expect(after.head).toBeTruthy();
  expect(after.ranged).toBeTruthy();
  // P-126: the planned chest keeps its item and gains an enchant, so its row is written with both.
  const ench = () => page.evaluate(() => ({ ...state.enchants['c-hunt01'] }));
  expect((await ench()).chest).not.toBe('none');
  const rows = await slotRows(page);
  expect(rows.find(r => r.char_id === 'c-hunt01' && r.slot === 'chest')).toMatchObject({ equipped_item: '821', enchant: (await ench()).chest });

  await page.locator('#toast-undo').click();
  const undone = await plan(page, 'c-hunt01');
  expect(undone.chest).toBe(before.chest);
  expect(undone.head || '').toBe('');
  expect(undone.ranged || '').toBe('');
  expect(Object.values(await ench()).filter(e => e && e !== 'none')).toEqual([]);
});

test('Fill empty slots: a read-only build has no button', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await ready(page);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');   // the friend's build
  await expect(page.locator('#btn-fill-best')).toHaveCount(0);
});

test('Fill: an enchant already planned is never replaced (WoW P-126)', async ({ page }) => {
  const s = SCENARIOS.admin();
  s.tables.characters.push({ id: 'c-hunt01', name: 'Brisket Tuesday', class: 'hunter', race: 'tauren', profile: 'Damage',
    level: 19, spec: 'beast_mastery', offspec: null, owner_id: OWNER });
  s.tables.slots.push({ char_id: 'c-hunt01', slot: 'feet', equipped_item: '', enchant: '911' });   // Minor Speed, not the fill's pick
  await openPlanner(page, s);
  await ready(page);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'c-hunt01');
  await page.locator('#btn-fill-best').click();
  await expect(page.locator('#toast')).toContainText(/Filled \d+ empty slots and \d+ enchants/);
  expect(await page.evaluate(() => [!!state.equipped['c-hunt01'].feet, state.enchants['c-hunt01'].feet])).toEqual([true, '911']);
});

test('Every class and spec at 19 and 60: the fill plans only enchants the character can get (WoW P-126)', async ({ page }) => {
  test.setTimeout(120_000);
  const s = SCENARIOS.admin();
  const classes = ['warrior', 'paladin', 'hunter', 'rogue', 'priest', 'shaman', 'mage', 'warlock', 'druid'];
  for (const c of classes) for (const level of [19, 60]) {
    s.tables.characters.push({ id: `c-${c}-${level}`, name: c, class: c, race: 'tauren', profile: null, level, spec: null, offspec: null, owner_id: OWNER });
  }
  await openPlanner(page, s);
  await ready(page);
  const out = await page.evaluate(async ids => {
    const res = [];
    for (const id of ids) for (const sp of [null, ...specList(CHARACTERS[id].class).map(x => x.id)]) {
      CHARACTERS[id].spec = sp; state.equipped[id] = {}; state.enchants[id] = {}; state.char = id;
      const n = await fillBestSlots(id, true);
      const planned = Object.keys(state.enchants[id]).map(slot => ({ slot, e: activeEnchant(id, slot) }));
      res.push({ who: `${id} ${sp}`, n: n.enchants, dead: planned.filter(x => !x.e).map(x => x.slot),
        blocked: planned.filter(x => x.e && enchBlocked(x.e, id)).map(x => x.e.name), slots: planned.map(x => x.slot) });
    }
    return res;
  }, classes.flatMap(c => [`c-${c}-19`, `c-${c}-60`]));
  expect(out.length).toBeGreaterThan(80);
  for (const r of out) {
    expect(r.n, r.who).toBeGreaterThanOrEqual(8);
    expect([r.dead, r.blocked], r.who).toEqual([[], []]);
    expect(r.slots.includes('head'), r.who).toBe(r.who.includes('-60 '));
  }
});
