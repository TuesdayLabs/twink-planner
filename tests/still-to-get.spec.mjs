// Still to get (WoW P-130, 2026-12-30): the Gear page's roll-up of gold and stats the plan has and the character
// doesn't, and the same line on each Home card. Prices are a fixed fixture.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView } from './helpers.mjs';

const G = 10000;
const PRICES = {
  schema: 1, source: 'auctionator', generator: 'scripts/build-prices.py', generated: '2026-12-30', scanned: '2026-12-30', what: 'fixture',
  // Boots - Minor Speed (911): mats 5g + 3g + 2g = 10g, the scroll 12g.
  prices: { 11177: { m: 5 * G, seen: '2026-12-30' }, 7909: { m: 3 * G, seen: '2026-12-30' }, 11174: { m: 2 * G, seen: '2026-12-30' }, 273530: { m: 12 * G, seen: '2026-12-30' } },
};
const SLOT_KEYS = ['head', 'neck', 'shoulder', 'back', 'chest', 'shirt', 'tabard', 'wrist', 'hands', 'waist', 'legs', 'feet',
  'finger1', 'finger2', 'trinket1', 'trinket2', 'mainhand', 'offhand', 'ranged'];
// The priest with only these slots planned: { slot: [item, enchant] }.
const scenario = (plan, owned = [], extra = {}) => () => {
  const s = SCENARIOS.admin();
  s.tables.slots = SLOT_KEYS.map(slot => ({ char_id: 'priest', slot, equipped_item: (plan[slot] || [''])[0], enchant: (plan[slot] || [])[1] || 'none', ...(extra[slot] || {}) }));
  s.tables.owned = owned.map(item_id => ({ char_id: 'priest', item_id }));
  return s;
};
async function open(page, sc, prices = PRICES) {
  await page.route(/\/data\/prices\.json/, r => prices ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prices) }) : r.fulfill({ status: 404, body: 'no' }));
  const run = await openPlanner(page, sc);
  await page.waitForFunction(() => INV && INV.size > 1000 && RECIPE_BY_SPELL && ['done', 'failed'].includes(PRICES_LOAD));
  await page.evaluate(() => switchCharacter('priest'));
  await openView(page, 'paperdoll');
  return run;
}
const panel = page => page.locator('#still-to-get');

test('gold and stats cover only what is missing, and ticking a piece takes it out', async ({ page }) => {
  // Living Root (farmed) with +100 Healing (8212), and boots with Minor Speed.
  const { errors } = await open(page, scenario({ mainhand: ['living_root', '8212'], feet: ['pristine_boots', '911'] }, ['pristine_boots']));
  const t0 = await page.evaluate(() => { const t = stillToGet('priest'); return { gold: t.gold, items: t.items, enchants: t.enchants, rows: t.rows, full: calculateStats('priest') }; });
  expect(t0.items).toBe(1);
  expect(t0.enchants).toBe(2);
  expect(t0.gold).toBe(10 * G);
  // Nothing is out of reach here, so "when done" is the page's own total for the plan.
  for (const r of t0.rows) { expect(r.done).toBe(t0.full[r.key]); expect(+(r.now + r.add).toFixed(1)).toBe(r.done); }
  expect(t0.rows.find(r => r.key === 'heal').add).toBeGreaterThanOrEqual(100);
  await expect(panel(page).locator('[data-toget-total]')).toContainText('about 10g 0s · 1 item and 2 enchants');
  await page.evaluate(() => { toggleObtained('ench:feet:911'); toggleObtained('living_root'); });
  await expect(panel(page).locator('[data-toget-total]')).toHaveAttribute('data-copper', '0');
  await expect(panel(page).locator('[data-toget-total]')).toContainText('1 enchant');
  await page.evaluate(() => toggleObtained('ench:mainhand:8212'));
  await expect(panel(page)).toContainText('you have everything in the plan');
  expect(errors).toEqual([]);
});

test('an enchant out of reach is listed apart and counted in nothing', async ({ page }) => {
  await open(page, scenario({ head: ['lucky_fishing_hat', '1503'] }, ['lucky_fishing_hat']));   // Arcanum: quest level 50+
  await expect(panel(page).locator('[data-toget-blocked]')).toContainText('Head');
  const t = await page.evaluate(() => { const t = stillToGet('priest'); return { rows: t.rows, left: t.left.length, gold: t.gold }; });
  expect(t).toEqual({ rows: [], left: 0, gold: 0 });
});

test('worn in the last import counts as got', async ({ page }) => {
  await open(page, scenario({ feet: ['pristine_boots', '911'] }, [], { feet: { worn_item: 'pristine_boots', worn_enchant: '911' } }));
  await expect(panel(page)).toContainText('you have everything in the plan');
});

test('the list opens a slot, and no prices says so instead of 0 gold', async ({ page }) => {
  await open(page, scenario({ feet: ['pristine_boots', '911'] }), null);
  await expect(panel(page).locator('[data-toget-total]')).toContainText('AH prices did not load');
  await panel(page).locator('summary').click();
  await panel(page).locator('[data-toget="feet:ench"]').click();
  expect(await page.evaluate(() => state.selectedSlot)).toBe('feet');
  await expect(panel(page).locator('details')).toHaveAttribute('open', '');   // stays open across the redraw
});

test('Home shows the same gold for each character, not the selected one', async ({ page }) => {
  await open(page, scenario({ feet: ['pristine_boots', '911'] }, ['ench:feet:911']));
  await page.evaluate(() => switchCharacter('warrior'));
  await openView(page, 'home');
  await expect(page.locator('[data-char="priest"] [data-card-toget]')).toContainText('1 item');
  await expect(page.locator('[data-char="priest"] [data-card-toget]')).not.toContainText('enchant');
});

test('a planned item the game data lost is named, and does not hide the rest', async ({ page }) => {
  await open(page, scenario({ head: ['spellbinders_hood'], feet: ['pristine_boots', '911'] }, ['pristine_boots']));
  await expect(panel(page).locator('[data-toget-unknown]')).toContainText('Head');
  await openView(page, 'home');
  await expect(page.locator('[data-char="priest"] [data-card-toget]')).toContainText('1 enchant · 1 not counted');
});
