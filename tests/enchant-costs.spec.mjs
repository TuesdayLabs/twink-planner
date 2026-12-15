// Enchant costs (WoW P-98, 2026-12-13; on the Enchanting tab since P-114): per slot the planned enchant, its mats at the last
// Auctionator scan, the cheaper of mats and a scroll, a plan total for what isn't applied yet, and each slot's
// options sorted by cost or by the spec's weights with one click to plan one. Prices are a fixed fixture.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, writes } from './helpers.mjs';
import { pex, clientIds, warriorExport } from './pex.mjs';

const G = 10000;
// Minor Speed (911, the priest's planned feet enchant): Small Radiant Shard, Aquamarine, Lesser Nether Essence,
// or the scroll 273530. Mats 5g + 3g + 2g = 10g; the scroll at 12g is dearer.
const PRICES = (extra = {}) => ({
  schema: 1, source: 'auctionator', generator: 'scripts/build-prices.py', generated: '2026-12-13', scanned: '2026-12-12',
  what: 'fixture',
  prices: { 11177: { m: 5 * G, seen: '2026-12-12' }, 7909: { m: 3 * G, seen: '2026-12-12' }, 11174: { m: 2 * G, seen: '2026-12-12' },
    273530: { m: 12 * G, seen: '2026-12-12' }, ...extra },
});

async function openEnch(page, prices = PRICES()) {
  await page.route(/\/data\/prices\.json/, route => prices
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prices) })
    : route.fulfill({ status: 404, body: 'not found' }));
  const run = await openPlanner(page, SCENARIOS.admin);
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS && RECIPE_BY_SPELL);
  await openView(page, 'enchanting');
  return run;
}
const slotRow = (page, s) => page.locator(`[data-ench-slot="${s}"]`);

test('the planned enchant: mats priced each, the cheaper way wins, the stamp names the scan', async ({ page }) => {
  const { errors } = await openEnch(page);
  const feet = slotRow(page, 'feet');
  await expect(feet).toContainText('Boots - Minor Speed');
  await expect(feet.locator('[data-mat="11177"]')).toContainText('1 × Small Radiant Shard @ 5g 0s');
  await expect(feet.locator('[data-buy="273530"]')).toContainText('or buy Enchant Boots - Minor Speed @ 12g 0s');
  await expect(feet.locator('[data-cost]').first()).toHaveAttribute('data-cost', String(10 * G));
  await expect(page.locator('[data-ench-stamp]')).toContainText('(2026-12-12)');
  await expect(page.locator('[data-ench-total]')).toContainText('still to apply');
  expect(errors).toEqual([]);
});

test('a scroll cheaper than the mats is the cost; a missing mat price is counted, not hidden', async ({ page }) => {
  const p = PRICES({ 273530: { m: 4 * G, seen: '2026-12-12' } });
  delete p.prices[7909];
  await openEnch(page, p);
  const feet = slotRow(page, 'feet');
  await expect(feet.locator('[data-cost]').first()).toHaveAttribute('data-cost', String(4 * G));
  await expect(feet.locator('[data-mat="7909"]')).toContainText('(not on the AH)');
});

test('applied enchants leave the total; options sort and plan an enchant in one click', async ({ page }) => {
  await openEnch(page);
  const total = async () => page.evaluate(() => {
    let s = 0;
    for (const slot of enchSlots('priest')) {
      const e = activeEnchant('priest', slot);
      if (e && !state.obtained[enchTick(slot, e)]) s += enchCost(e).total || 0;
    }
    return s;
  });
  const before = await total();
  await slotRow(page, 'feet').getByRole('checkbox').check();
  await expect(slotRow(page, 'feet').locator('[data-applied]')).toBeVisible();
  expect(await total()).toBe(before - 10 * G);
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'owned').map(w => w.payload?.item_id)).toContain('ench:feet:911');

  // Options: cheapest first means priced ones ascend, unpriced last.
  await slotRow(page, 'feet').locator('[data-ench-toggle]').click();
  const costs = await slotRow(page, 'feet').locator('[data-ench-opts] [data-ench-opt] [data-cost]').evaluateAll(
    els => els.map(e => e.getAttribute('data-cost')));
  const priced = costs.filter(c => c !== 'none').map(Number);
  expect(priced).toEqual([...priced].sort((a, b) => a - b));
  expect(costs.indexOf('none') === -1 || costs.slice(costs.indexOf('none')).every(c => c === 'none')).toBe(true);

  // Plan a different feet enchant from the list: the slot write carries it.
  const other = slotRow(page, 'feet').locator('[data-ench-opt]').filter({ has: page.locator('[data-plan-ench]') }).first();
  const id = await other.getAttribute('data-ench-opt');
  await other.locator('[data-plan-ench]').click();
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'slots').at(-1)?.payload)
    .toMatchObject({ slot: 'feet', enchant: id });
  await expect(slotRow(page, 'feet').locator('[data-ench-opt="' + id + '"]')).toContainText('planned');
});

test('without prices the panel still lists enchants and says so', async ({ page }) => {
  const { errors } = await openEnch(page, null);
  await expect(page.locator('[data-ench-stamp]')).toContainText('AH prices did not load');
  await expect(slotRow(page, 'feet')).toContainText('Boots - Minor Speed');
  await expect(slotRow(page, 'feet').locator('[data-cost="none"]')).toBeVisible();
  expect(errors.filter(e => !/prices\.json|404/.test(e))).toEqual([]);
});

// P-98 (3): Import from game reads each worn item's enchant from its item string ("item:<id>:<enchant>:...").
test('import records the worn enchant; the planned item with the planned enchant counts as done', async ({ page }) => {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PRICES()) }));
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await page.waitForFunction(() => INV && INV.size > 1000 && RECIPE_BY_SPELL);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');   // the Friend's; Cruel Barb is the planned main hand
  const ids = await clientIds(page);
  // Plan an enchant that fits the main hand, so the import can match it.
  const ench = await page.evaluate(() => (ENCHANTS.mainhand || []).find(e => e.id !== 'none' && enchantFits(e, 'mainhand', 'warrior')).id);
  await page.evaluate(id => setEnchant('mainhand', id), ench);

  const exp = warriorExport(ids);
  exp.equipped = exp.equipped.map(e => ({ ...e, item: `item:${e.itemID}:${e.slotName === 'mainhand' ? ench : ''}::::::::19:::::` }));
  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(exp));
  await page.locator('#import-apply').click();
  await expect(page.locator('#import-overlay')).toBeHidden();

  const wornWrite = async () => (await writes(page)).filter(w => w.table === 'slots' && Array.isArray(w.payload)).pop();
  await expect.poll(wornWrite).toBeTruthy();
  const byslot = Object.fromEntries((await wornWrite()).payload.map(r => [r.slot, r.worn_enchant]));
  expect(byslot).toMatchObject({ mainhand: ench, chest: '', head: '', legs: '' });

  // Gear: the main hand's inspector names the worn enchant as the planned one.
  await page.getByRole('button', { name: /^Main Hand[: (]/ }).click();
  await expect(page.locator('#slot-worn [data-worn-ench]')).toHaveAttribute('data-worn-ench', 'same');

  // Enchanting: the main hand is on the gear, so it leaves the to-apply count without a tick.
  await openView(page, 'enchanting');
  await expect(slotRow(page, 'mainhand').locator('[data-on-gear]')).toBeVisible();
  const todo = await page.evaluate(() => enchSlots('warrior').filter(s => activeEnchant('warrior', s)
    && !state.obtained[enchTick(s, activeEnchant('warrior', s))] && !(wornEnchState('warrior', s) || {}).match).length);
  await expect(page.locator('[data-ench-total]')).toContainText(`${todo} still to apply`);

  // An export without item strings leaves the worn enchants as they were.
  await openView(page, 'paperdoll');
  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(warriorExport(ids)));
  await page.locator('#import-apply').click();
  expect(await page.evaluate(() => state.wornEnch.warrior.mainhand)).toBe(ench);
  expect(errors).toEqual([]);
});

test('a worn enchant saved in the database shows against the plan after a reload', async ({ page }) => {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PRICES()) }));
  const s = SCENARIOS.admin();
  s.tables.slots = [{ char_id: 'priest', slot: 'feet', equipped_item: null, enchant: null, worn_item: '', worn_enchant: '911' },
    { char_id: 'priest', slot: 'hands', equipped_item: null, enchant: null, worn_item: '', worn_enchant: '' }];
  await openPlanner(page, () => s);
  await page.waitForFunction(() => INV && INV.size > 1000 && RECIPE_BY_SPELL);
  await openView(page, 'enchanting');
  // Feet: Minor Speed is planned and was seen, but not on the planned boots, so it still counts as to do.
  await expect(slotRow(page, 'feet').locator('[data-ench-worn]')).toHaveAttribute('data-ench-worn', 'same');
  await expect(slotRow(page, 'feet').locator('[data-on-gear]')).toHaveCount(0);
  await expect(slotRow(page, 'hands').locator('[data-ench-worn="diff"]')).toContainText('On your gear: no enchant');
});

// P-114: the Gear tab's enchant box. Each option carries its cost at the last scan; the planned enchant has an
// Applied tick (the same tick as the Enchanting tab), its mats and its cost.
test('Gear: enchant options show their cost; Applied ticks the same enchant the Enchanting tab shows, and the slot badge', async ({ page }) => {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PRICES()) }));
  const { errors } = await openPlanner(page, SCENARIOS.admin);
  await page.waitForFunction(() => INV && INV.size > 1000 && RECIPE_BY_SPELL && PRICES);
  await openView(page, 'paperdoll');
  await page.getByRole('button', { name: /^Feet[: (]/ }).click();
  await expect(page.locator('#enchant-select option[value="911"]')).toContainText('Boots - Minor Speed');
  await expect(page.locator('#enchant-select option[value="911"]')).toContainText('· ~10g 0s');
  const box = page.locator('[data-gear-ench="911"]');
  await expect(box.locator('[data-cost]')).toHaveAttribute('data-cost', String(10 * G));
  await expect(page.locator('[data-gear-ench-mats] [data-mat="11177"]')).toContainText('1 × Small Radiant Shard');
  const feetPip = page.locator('button.wow-slot[data-slot="feet"] .enchant-pip');
  await expect(feetPip).toHaveAttribute('data-ench-pip', 'planned');
  await box.locator('[data-ench-applied]').check();
  // The slot itself shows it: the planned dot becomes the violet check badge.
  await expect(feetPip).toHaveAttribute('data-ench-pip', 'applied');
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'owned').map(w => w.payload?.item_id)).toContain('ench:feet:911');
  await openView(page, 'enchanting');
  await expect(slotRow(page, 'feet').locator('[data-applied]')).toBeVisible();
  expect(errors).toEqual([]);
});

// P-114: Data freshness at the top right: the AH scan date, the character's last import, the client data.
test('Data freshness names the AH scan, the last game import and the client data', async ({ page }) => {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PRICES()) }));
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await page.waitForFunction(() => INV && INV.size > 1000 && PRICES);
  await page.locator('#btn-fresh').click();
  await expect(page.locator('#fresh-menu')).toBeVisible();
  await expect(page.locator('#fresh-ah')).toContainText('Scanned 2026-12-12');
  await expect(page.locator('#data-stamp')).toContainText('Item data: build');
  await page.locator('#btn-fresh').click();

  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');
  await expect(page.locator('#fresh-import')).toContainText('None yet');
  const exp = warriorExport(await clientIds(page));
  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(exp));
  await page.locator('#import-apply').click();
  await expect(page.locator('#fresh-import')).toContainText(`Exported in game ${exp.exportedAt}`);
  // P-115: saved with the build, so the other devices see it too.
  const w = (await writes(page)).filter(x => x.table === 'characters' && x.op === 'update' && 'imported_at' in x.payload);
  expect(w.map(x => [x.payload.imported_at, x.filters])).toEqual([[exp.exportedAt.replace(' ', 'T'), [['id', 'warrior']]]]);
  expect(errors).toEqual([]);
});

test('the last game import shows on a device that never imported (WoW P-115)', async ({ page }) => {
  const seed = () => { const s = SCENARIOS.member(); s.tables.characters[1].imported_at = '2026-12-12T09:30:00'; return s; };
  const { errors } = await openPlanner(page, seed);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');
  await expect(page.locator('#fresh-import')).toContainText('Exported in game 2026-12-12 09:30:00');
  await expect(page.locator('[data-fresh-chip="import"]')).toContainText('Import 12/12');
  // Nothing is written back just for looking.
  expect((await writes(page)).filter(x => x.table === 'characters')).toEqual([]);
  expect(errors).toEqual([]);
});

test('the character switcher sits in the tab row, under Group and the account button', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  const sw = await page.locator('#char-switcher').boundingBox(), user = await page.locator('#btn-user').boundingBox();
  const nav = await page.locator('nav[aria-label="Sections"]').boundingBox();
  expect(sw.y).toBeGreaterThanOrEqual(user.y + user.height);
  expect(sw.y + sw.height).toBeLessThanOrEqual(nav.y + nav.height + 6);
  expect(sw.x).toBeGreaterThan(nav.x + nav.width - 4);
});

// P-116: Arcanums bind, so their cost is the Libram quest: AH gold for the tradeable items plus the fee, and the
// bind-on-pickup items listed. Lesser Arcanum of Voracity (+8 Stamina, 1507): 1 Libram of Voracity (20g), 1 Black
// Diamond (5g), 30g fee = 55g, plus 4 Whipper Root Tuber and 4 Crystal Force to farm.
test('an Arcanum is priced from its quest: gold for what trades, the fee, and the BoP items named', async ({ page }) => {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify(PRICES({ 11737: { m: 20 * G, seen: '2026-12-12' }, 11754: { m: 5 * G, seen: '2026-12-12' } })) }));
  const { errors } = await openPlanner(page, SCENARIOS.admin);
  await page.waitForFunction(() => INV && INV.size > 1000 && PRICES && ENCH_QUEST_BY_ITEM.size);
  const c = await page.evaluate(() => {
    const c = enchCost(ENCHANTS.head.find(e => e.id === '1507'));
    return { total: c.total, how: c.how, bop: c.quest.bop.map(x => x.name + ' x' + x.count), extra: costExtra(c), opt: optPrice(ENCHANTS.head.find(e => e.id === '1507')) };
  });
  expect(c).toMatchObject({ total: 55 * G, how: 'quest', bop: ['Whipper Root Tuber x4', 'Crystal Force x4'], extra: ['8 BoP items'] });
  expect(c.opt).toBe(' · ~55g 0s + 8 BoP items, quest lvl 50');
  // On the Enchanting tab the quest is written out: where, the level, the fee, what to farm.
  await page.evaluate(() => { setEnchant('head', '1507'); });
  await openView(page, 'enchanting');
  const head = slotRow(page, 'head');
  await expect(head.locator('[data-quest="4484"]')).toContainText('Mathredis Firestar, Burning Steppes; needs level 50');
  await expect(head.locator('[data-quest-fee]')).toContainText('30g');
  await expect(head.locator('[data-bop]')).toContainText('4 × Whipper Root Tuber, 4 × Crystal Force');
  await expect(head.locator('[data-cost-extra]').first()).toContainText('+ 8 BoP items');
  expect(errors).toEqual([]);
});

// P-116: every enchant shows what it does; the dropdown ranks best first for the role, with a verdict per option.
test('enchant names carry their effect; the dropdown ranks best first for the role with upgrade/downgrade', async ({ page }) => {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PRICES()) }));
  await openPlanner(page, SCENARIOS.admin);
  await page.waitForFunction(() => INV && INV.size > 1000 && PRICES);
  const names = await page.evaluate(() => ['2545', '2543', '1504'].map(id => ENCHANTS.legs.find(e => e.id === id)?.name));
  expect(names).toEqual(['Arcanum of Protection (Dodge +1%)', 'Arcanum of Rapidity (Attack Speed +1%)', 'Lesser Arcanum of Tenacity (Armor +125)']);

  await openView(page, 'paperdoll');
  await page.getByRole('button', { name: /^Feet[: (]/ }).click();
  const group = page.locator('#enchant-select optgroup[data-ench-rank]');
  const label = await group.getAttribute('label');
  expect(label).toBe(`Best first for ${await page.evaluate(() => enchRankLabel('priest'))}`);
  const ids = await group.locator('option').evaluateAll(els => els.map(e => e.value));
  const vals = await page.evaluate(ids => ids.map(id => enchValue(ENCHANTS.feet.find(e => e.id === id), 'priest')), ids);
  expect(vals).toEqual([...vals].sort((a, b) => b - a));
  await expect(group.locator('option').first()).toHaveText(/^1\. /);
  await expect(group.locator('option[value="911"]')).toContainText('· planned');
  // Every other option says how it compares with the planned one.
  const others = await group.locator('option:not([value="911"])').allTextContents();
  expect(others.every(t => /· (▲|▼|=|◆)/.test(t))).toBe(true);
});

test('Data button: dates within a day are green, older red, each with a tooltip', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-13T12:00:00-07:00'));
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ...PRICES(), scanned: '2026-12-10' }) }));
  await openPlanner(page, SCENARIOS.admin);
  await page.waitForFunction(() => INV && INV.size > 1000 && PRICES);
  const ah = page.locator('[data-fresh-chip="ah"]');
  await expect(ah).toHaveText('AH 12/10');
  await expect(ah).toHaveAttribute('data-tone', 'old');
  await expect(ah).toHaveAttribute('title', /newest Auctionator scan/);
  await expect(page.locator('[data-fresh-chip="import"]')).toHaveAttribute('data-tone', 'none');
  await page.evaluate(() => { PRICES.scanned = '2026-12-12'; renderFreshness(); });
  await expect(ah).toHaveAttribute('data-tone', 'ok');
});

// P-126 / P-40 (2): an Arcanum's quest needs level 50 or 58 and its reward binds, so a twink's lists leave them out. One
// already saved stays in the plan, flagged. At 60 they are offered.
test('Arcanums: hidden from a twink, a saved one is flagged, offered at 60', async ({ page }) => {
  const s = SCENARIOS.admin();
  s.tables.slots.push({ char_id: 'priest', slot: 'legs', equipped_item: '', enchant: '1503' });
  const { errors } = await openPlanner(page, s);
  await page.waitForFunction(() => INV && INV.size > 1000 && ENCH_QUEST_BY_ITEM.size);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'priest');
  await page.getByRole('button', { name: /^Legs[: (]/ }).click();
  const arcanums = page.locator('#enchant-select option', { hasText: 'Arcanum' });
  await expect(arcanums).toHaveCount(1);
  await expect(page.locator('#enchant-note')).toContainText("can't get this at level 19: its quest needs level 50");
  await openView(page, 'enchanting');
  await expect(slotRow(page, 'legs').locator('[data-ench-blocked]')).toContainText('needs level 50');

  await page.evaluate(() => { state.levels.priest = 60; CHARACTERS.priest.mode = 'main'; renderAll(); });
  await openView(page, 'paperdoll');
  expect(await arcanums.count()).toBeGreaterThan(5);
  await expect(page.locator('#enchant-note')).not.toContainText("can't get this");
  expect(errors).toEqual([]);
});
