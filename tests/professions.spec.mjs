// Professions tab (WoW P-107, 2026-12-13): every Blacksmithing recipe from crafts.json (the real file) priced from a
// fixed prices fixture: profit after the 5% AH cut, the trend from the daily lows, plan details, filters and sort.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView } from './helpers.mjs';

const G = 10000;
const day = (d, low, n) => [`2026-12-${String(d).padStart(2, '0')}`, low, n];
// Darkrune Gauntlets (20549): 12 Thorium Bar, 6 Dark Rune, 6 Truesilver Bar, 2 Enchanted Leather.
// Mats 12×0.5g + 6×1.5g + 6×3g + 2×2g = 37g; sells 41.5g, less 5% = 39.425g; profit 2.425g = 24,250 copper.
const PRICES = (extra = {}) => ({
  schema: 1, source: 'auctionator', generator: 'scripts/build-prices.py', generated: '2026-12-13', scanned: '2026-12-12', what: 'fixture',
  prices: {
    12359: { m: 0.5 * G, seen: '2026-12-12', n: 900 }, 20520: { m: 1.5 * G, seen: '2026-12-12', n: 1700 },
    6037: { m: 3 * G, seen: '2026-12-12', n: 300 }, 12810: { m: 2 * G, seen: '2026-12-12', n: 80 },
    20549: { m: 41.5 * G, seen: '2026-12-11', n: 8, d: [day(4, 35 * G, 3), day(8, 40 * G, 4), day(9, 41.7 * G, 4), day(11, 41.5 * G, 8)] },
    20553: { m: 25 * G, seen: '2026-12-11', n: 4 },
    // Lionheart Helm: falling (last 426g against a 570g usual); its mats aren't all priced.
    12640: { m: 426 * G, seen: '2026-12-11', n: 16, d: [day(1, 900 * G, 1), day(4, 571 * G, 7), day(8, 529 * G, 12), day(9, 570 * G, 12), day(11, 426 * G, 16)] },
    ...extra,
  },
});

async function openProf(page, prices = PRICES()) {
  await page.route(/\/data\/prices\.json/, route => prices
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prices) })
    : route.fulfill({ status: 404, body: 'not found' }));
  const run = await openPlanner(page, SCENARIOS.admin);
  await openView(page, 'professions');
  await page.locator('#prof-root #prof-list, #prof-root [data-prof-empty]').first().waitFor();
  return run;
}
const row = (page, spell) => page.locator(`[data-craft-spell="${spell}"]`);
const search = async (page, text) => { await page.locator('#prof-q').fill(text); await page.locator('#prof-q').press('Enter'); };

test('a recipe row: mats priced each, profit after the AH cut, steady trend, the plan and its price', async ({ page }) => {
  const { errors } = await openProf(page);
  await expect(page.locator('[data-prof-stamp]')).toContainText('(2026-12-12)');
  await expect(page.locator('[data-prof-chip="Blacksmithing"]')).toBeVisible();
  const r = row(page, 24912);
  await expect(r).toContainText('Darkrune Gauntlets');
  await expect(r.locator('[data-profit]')).toHaveAttribute('data-profit', '24250');
  await expect(r.locator('[data-profit]')).toContainText('+2g 42s per craft');
  await expect(r.locator('[data-mats]')).toHaveAttribute('data-mats', String(37 * G));
  await expect(r.locator('[data-mat="20520"]')).toContainText('6 × Dark Rune @ 1g 50s');
  await expect(r.locator('[data-trend]')).toHaveAttribute('data-trend', 'steady');
  await expect(r).toContainText('35g 0s to 41g 70s over 4 days');
  await expect(r.locator('[data-plan="20553"]')).toContainText('AH 25g 0s (4 up)');
  await expect(r.locator('[data-plan="20553"]')).toContainText('learn at 300');
  await expect(r).toContainText('Skill 300');
  expect(errors).toEqual([]);
});

test('a falling price is flagged; a missing mat price leaves the profit unknown, not partial', async ({ page }) => {
  await openProf(page);
  await search(page, 'Lionheart');
  const r = row(page, 16729);
  await expect(r.locator('[data-trend]')).toHaveAttribute('data-trend', 'falling');
  await expect(r.locator('[data-profit]')).toHaveAttribute('data-profit', 'none');
  await expect(r.locator('[data-profit]')).toContainText('not on the AH');
  await expect(r.locator('[data-plan]')).toContainText('Armorsmith only');
});

test('sorted by profit, high first; profitable only keeps just the winners', async ({ page }) => {
  await openProf(page, PRICES({ 12360: { m: 10 * G, seen: '2026-12-12' }, 16206: { m: 40 * G, seen: '2026-12-12' }, 12644: { m: 0.2 * G, seen: '2026-12-12' } }));
  const profits = () => page.locator('#prof-list [data-profit]').evaluateAll(els => els.map(e => e.getAttribute('data-profit')));
  const p = await profits();
  const priced = p.filter(x => x !== 'none').map(Number);
  expect(priced.length).toBeGreaterThan(1);
  expect(priced).toEqual([...priced].sort((a, b) => b - a));
  await page.locator('#prof-profitable').check();
  const won = await profits();
  expect(won.length).toBeGreaterThan(0);
  expect(won.every(x => x !== 'none' && Number(x) > 0)).toBe(true);
  // Steady only: Darkrune (4 steady days) stays; Arcanite Rod (one price, no history) goes.
  await expect(row(page, 20201)).toBeVisible();
  await page.locator('#prof-steady').check();
  await expect(row(page, 24912)).toBeVisible();
  await expect(row(page, 20201)).toHaveCount(0);
  const trends = await page.locator('#prof-list [data-trend]').evaluateAll(els => els.map(e => e.getAttribute('data-trend')));
  expect(trends.every(t => t === 'steady' || t === 'rising')).toBe(true);
});

test('filters: specialization, sellable, skill range; they stay after a reload', async ({ page }) => {
  await openProf(page);
  await page.locator('#prof-spec').selectOption('Armorsmith');
  const specs = await page.locator('#prof-list [data-plan]').evaluateAll(els => els.map(e => e.textContent));
  expect(specs.length).toBeGreaterThan(5);
  expect(specs.every(t => t.includes('Armorsmith only'))).toBe(true);

  await page.locator('#prof-spec').selectOption('');
  await page.locator('#prof-min').fill('290'); await page.locator('#prof-min').press('Enter');
  const skills = await page.locator('#prof-list [data-craft-spell] .chip:first-of-type').allTextContents();
  expect(skills.every(t => Number(t.replace('Skill ', '')) >= 290)).toBe(true);

  // Sellable only is on by default: no bind-on-pickup rows until it's unticked.
  await search(page, 'Enriched Thorium');
  await expect(page.locator('#prof-root [data-prof-empty]')).toBeVisible();
  await page.locator('#prof-sellable').uncheck();
  await expect(page.locator('#prof-list [data-sells="bop"]').first()).toBeVisible();
  await search(page, '');

  await page.reload();
  await openView(page, 'professions');
  await expect(page.locator('#prof-min')).toHaveValue('290');
  await expect(page.locator('#prof-sellable')).not.toBeChecked();
});

test('without prices the recipes still list and the page says so', async ({ page }) => {
  const { errors } = await openProf(page, null);
  await expect(page.locator('[data-prof-stamp]')).toContainText('AH prices did not load');
  await search(page, 'Darkrune Gauntlets');
  await expect(row(page, 24912).locator('[data-profit]')).toHaveAttribute('data-profit', 'none');
  expect(errors.filter(e => !/prices\.json|404/.test(e))).toEqual([]);
});

// Phase 2 (WoW P-107, 2026-12-13): every profession, each with its own word for the plan, and enchants.
test('every profession has a chip; each names its plans the way the game does', async ({ page }) => {
  const { errors } = await openProf(page);
  for (const n of ['Alchemy', 'Blacksmithing', 'Cooking', 'Enchanting', 'Engineering', 'First Aid', 'Fishing', 'Herbalism',
    'Leatherworking', 'Mining', 'Skinning', 'Tailoring']) await expect(page.locator(`[data-prof-chip="${n}"]`)).toBeVisible();
  await search(page, 'Runecloth Bag');
  await expect(row(page, 18405).locator('[data-plan]')).toHaveAttribute('data-plan-word', 'Pattern');
  await expect(row(page, 18405).locator('[data-plan]')).toContainText('Pattern: ');
  await expect(row(page, 18405).locator('[data-plan]')).not.toContainText('Pattern: Pattern');
  await search(page, 'Thorium Grenade');
  await expect(row(page, 19790).locator('[data-plan]')).toHaveAttribute('data-plan-word', 'Schematic');
  await search(page, 'Heavy Runecloth Bandage');
  await expect(row(page, 18630).locator('[data-plan="trainer"]')).toContainText('No manual needed');
  await search(page, 'Darkrune Gauntlets');
  await expect(row(page, 24912).locator('[data-plan]')).toHaveAttribute('data-plan-word', 'Plans');
  expect(errors).toEqual([]);
});

test('profession chips: two at once show only those two; none picked shows all', async ({ page }) => {
  await openProf(page);
  const count = async () => Number((await page.locator('[data-prof-count]').textContent()).match(/^(\d+)/)[1]);
  const all = await count();
  await page.locator('[data-prof-chip="Mining"]').click();
  await page.locator('[data-prof-chip="Tailoring"]').click();
  await expect(page.locator('[data-prof-chip="Mining"]')).toHaveAttribute('aria-pressed', 'true');
  const two = await count();
  expect(two).toBeLessThan(all);
  const profs = await page.locator('#prof-list [data-craft-prof]').evaluateAll(els => [...new Set(els.map(e => e.dataset.craftProf))]);
  expect(profs.every(p => p === 'Mining' || p === 'Tailoring')).toBe(true);
  await search(page, 'Smelt');
  await expect(page.locator('#prof-list [data-craft-prof="Mining"]').first()).toBeVisible();
  await search(page, '');
  await page.locator('[data-prof-chip="Mining"]').click();
  await page.locator('[data-prof-chip="Tailoring"]').click();
  expect(await count()).toBe(all);
});

test('an enchant: nothing to sell, mats against its scroll at the AH; hidden by Sellable only', async ({ page }) => {
  // Crusader: 4 Large Brilliant Shard at 6g + 2 Righteous Orb at 20g = 64g; its scroll at 100g, so making it saves 36g.
  const { errors } = await openProf(page, PRICES({ 14344: { m: 6 * G, seen: '2026-12-12', n: 40 }, 12811: { m: 20 * G, seen: '2026-12-12', n: 5 },
    273566: { m: 100 * G, seen: '2026-12-12', n: 2 } }));
  await page.locator('[data-prof-chip="Enchanting"]').click();
  await search(page, 'Crusader');
  await expect(row(page, 20034)).toHaveCount(0);
  await expect(page.locator('[data-prof-hidden-enchants]')).toBeVisible();
  await page.locator('#prof-sellable').uncheck();
  const r = row(page, 20034);
  await expect(r.locator('[data-enchant]')).toHaveAttribute('data-enchant', '1900');
  await expect(r.locator('[data-sells]')).toHaveAttribute('data-sells', 'enchant');
  await expect(r.locator('[data-scroll]')).toHaveAttribute('data-scroll', String(100 * G));
  await expect(r.locator('[data-scroll]')).toContainText('making it saves 36g 0s');
  await expect(r.locator('[data-mats]')).toHaveAttribute('data-mats', String(64 * G));
  await expect(r.locator('[data-profit]')).toHaveAttribute('data-profit', 'none');
  await expect(r.locator('[data-profit]')).toContainText('an enchant is a service');
  await expect(r.locator('[data-plan]')).toHaveAttribute('data-plan-word', 'Formula');
  await expect(r.locator('a').first()).toHaveAttribute('href', /spell=20034$/);
  await expect(page.locator('[data-prof-hidden-enchants]')).toHaveCount(0);
  // A scroll that wasn't scanned says so.
  await search(page, 'Bracer - Minor Stamina');
  await expect(row(page, 7457).locator('[data-scroll]')).toHaveAttribute('data-scroll', 'none');
  expect(errors).toEqual([]);
});
