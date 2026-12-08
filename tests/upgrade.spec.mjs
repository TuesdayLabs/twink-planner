// Upgrade view (WoW P-74, 2026-12-07): each row in a slot's lists carries one verdict (Upgrade +n%, Sidegrade,
// Downgrade) from the same weights the list is ranked by, and a per-stat line over every stat those weights
// count, armor included. "Compare with" switches the base from the plan pick to what the last Import from game
// said is worn; "Upgrades only" hides the rest; the paper doll marks slots where a better reachable item exists.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, OWNER } from './helpers.mjs';

// Friend's Tauren warrior as a Protection twink. Worn (from an import): a Rough Leather Vest (799, no stats)
// on the chest and nothing on the feet. The plan is the page's default kit (chest: Blackened Defias Armor).
const protWarrior = () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  Object.assign(s.tables.characters[1], { class: 'warrior', race: 'tauren', spec: 'protection' });
  s.tables.build_editors = [{ char_id: 'warrior', user_id: OWNER }];   // so the admin can set its professions
  s.tables.slots = [
    { char_id: 'warrior', slot: 'chest', equipped_item: null, enchant: null, worn_item: '799' },
    { char_id: 'warrior', slot: 'feet', equipped_item: null, enchant: null, worn_item: '' },
  ];
  return s;
};

const allRows = page => page.locator('#slot-all-list [onclick^="equipItem"], #slot-all-list [data-quest-taken]');
const row = (page, name) => page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: name });
const pickCard = (page, name) => page.locator('#inspector-body > .space-y-2 [onclick^="equipItem"]', { hasText: name });

async function openWarriorSlot(page, slot, scenario = protWarrior) {
  await openPlanner(page, scenario);
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS && RECIPE_BY_ITEM);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');
  await page.getByRole('button', { name: new RegExp(`^${slot}[: (]`) }).click();
}

test('Guard\'s Chain Shirt reads Upgrade against Blackened Defias Armor for Protection, with Defense and Armor shown', async ({ page }) => {
  await openWarriorSlot(page, 'Chest');
  await page.locator('#char-prof1').selectOption('Blacksmithing');
  await page.locator('#slot-q').fill("Guard's Chain Shirt");
  const r = row(page, "Guard's Chain Shirt");
  await expect(r).toHaveCount(1);
  // The case that read "-3 Stam, -3 Agi" in red before: now one green verdict plus every weighed stat.
  await expect(r.locator('[data-verdict]')).toHaveAttribute('data-verdict', 'up');
  await expect(r.locator('[data-verdict]')).toHaveText(/^Upgrade \+\d+%$/);
  await expect(r.locator('[data-stat="def_rating"]')).toHaveText('+5 Def');
  await expect(r.locator('[data-stat="stam"]')).toHaveText('-3 Stam');
  await expect(r.locator('[data-stat="armor"]')).toHaveText(/^\+\d+ Armor$/);   // mail over leather
  await expect(page.locator('#slot-compare-note')).toContainText('against Blackened Defias Armor');
  // The percentage is the ranking score's: check it against the page's own numbers.
  const pct = await page.evaluate(() => {
    const g = [...INV.values()].find(it => it.name === "Guard's Chain Shirt"), b = getItem(state.equipped.warrior.chest);
    return Math.round((rankScore(g, 'warrior') - rankScore(b, 'warrior')) / rankScore(b, 'warrior') * 100);
  });
  expect(pct).toBeGreaterThanOrEqual(3);
  await expect(r.locator('[data-verdict]')).toHaveText(`Upgrade +${pct}%`);
});

test('verdicts follow the list order: every upgrade above every sidegrade above every downgrade', async ({ page }) => {
  await openWarriorSlot(page, 'Chest');
  for (const slot of ['Chest', 'Hands', 'Legs']) {
    await page.getByRole('button', { name: new RegExp(`^${slot}[: (]`) }).click();
    await page.locator('#slot-all-list button', { hasText: 'Show more' }).click();   // 50 rows, not 20
    const kinds = await allRows(page).evaluateAll(els => els.map(e => (e.querySelector('[data-verdict]') || {}).dataset?.verdict || 'plan'));
    const order = { up: 0, plan: 1, side: 1, down: 2 };
    const ranks = kinds.map(k => order[k]);
    expect(ranks, `${slot}: ${kinds.join(',')}`).toEqual([...ranks].sort((a, b) => a - b));
    expect(kinds, slot).toContain('down');
  }
});

test('Upgrades only keeps just the upgrades; the plan pick and the worse items go', async ({ page }) => {
  await openWarriorSlot(page, 'Chest');
  await page.locator('#slot-upgrades-only').check();
  // Without Blacksmithing nothing reachable beats Blackened Defias Armor for Protection.
  await expect(page.locator('#slot-all-list')).toContainText('Nothing in reach beats Blackened Defias Armor');
  await page.locator('#slot-upgrades-only').uncheck();
  await page.locator('#char-prof1').selectOption('Blacksmithing');
  const before = await allRows(page).count();
  await page.locator('#slot-upgrades-only').check();
  await expect(row(page, "Guard's Chain Shirt")).toHaveCount(1);
  const kinds = await allRows(page).evaluateAll(els => els.map(e => (e.querySelector('[data-verdict]') || {}).dataset?.verdict || 'none'));
  expect(kinds.length).toBeGreaterThan(0);
  expect(kinds.length).toBeLessThan(before);
  expect(new Set(kinds)).toEqual(new Set(['up']));
  // Our picks too: the planned Blackened Defias Armor is the base, so it isn't listed.
  await expect(pickCard(page, 'Blackened Defias Armor')).toHaveCount(0);
  await page.locator('#slot-upgrades-only').uncheck();
  await expect(pickCard(page, 'Blackened Defias Armor')).toHaveCount(1);
});

test('Compare with what you wear: the plan pick gets a verdict, an empty worn slot makes everything an upgrade', async ({ page }) => {
  await openWarriorSlot(page, 'Chest');
  await expect(pickCard(page, 'Blackened Defias Armor').locator('[data-verdict]')).toHaveCount(0);   // it is the base
  await page.locator('#slot-compare').selectOption('worn');
  await expect(page.locator('#slot-compare-note')).toContainText('against Rough Leather Vest (worn)');
  await expect(pickCard(page, 'Blackened Defias Armor').locator('[data-verdict]')).toHaveAttribute('data-verdict', 'up');
  await expect(pickCard(page, 'Blackened Defias Armor').locator('[data-stat="stam"]')).toHaveText('+10 Stam');
  // Feet: the import said nothing is worn.
  await page.getByRole('button', { name: /^Feet[: (]/ }).click();
  await expect(page.locator('#slot-compare')).toHaveValue('worn');
  await expect(page.locator('#slot-compare-note')).toContainText('Nothing worn here, so every item is an upgrade');
  const kinds = await allRows(page).evaluateAll(els => els.map(e => (e.querySelector('[data-verdict]') || {}).dataset?.verdict || 'plan'));
  expect(new Set(kinds.filter(k => k !== 'plan'))).toEqual(new Set(['up']));
  // A slot never imported falls back to the plan, and says so.
  await page.getByRole('button', { name: /^Hands[: (]/ }).click();
  await expect(page.locator('#slot-compare-note')).toContainText('No Import from game for this slot yet');
  await expect(page.locator('#slot-compare-note')).toContainText('against');
});

test('the worn option waits for an import, and the paper doll marks slots with a better item in reach', async ({ page }) => {
  const plain = () => { const s = protWarrior(); s.tables.slots = []; return s; };
  await openWarriorSlot(page, 'Chest', plain);
  await expect(page.locator('#slot-compare option[value="worn"]')).toBeDisabled();
  // Chest: with Blacksmithing, Guard's Chain Shirt beats the plan, so the Chest slot is marked.
  const chestMark = page.locator('#col-left-slots [data-upgrade="chest"]');
  await page.locator('#char-prof1').selectOption('');
  const markedWithout = await page.locator('[data-upgrade]').evaluateAll(els => els.map(e => e.dataset.upgrade));
  await page.locator('#char-prof1').selectOption('Blacksmithing');
  await expect(chestMark).toHaveCount(1);
  await expect(chestMark).toHaveAttribute('title', /Better item in reach: .+ \(\+\d+%\)/);
  // Screen readers get it as the slot's description; the name stays "Chest: <item>".
  await expect(page.getByRole('button', { name: /^Chest: Blackened Defias Armor$/ })).toHaveAttribute('aria-description', /^Better item in reach: /);
  // Every mark agrees with the slot's own list: its top row is an upgrade.
  expect(markedWithout).not.toContain('chest');
  const marked = await page.locator('[data-upgrade]').evaluateAll(els => els.map(e => e.dataset.upgrade));
  for (const slot of marked.slice(0, 3)) {
    await page.locator(`#view-paperdoll button[data-slot="${slot}"]`).click();
    await page.locator('#slot-upgrades-only').check();
    const n = await allRows(page).count() + await page.locator('#inspector-body > .space-y-2 [onclick^="equipItem"]').count();
    expect(n, slot).toBeGreaterThan(0);
    await page.locator('#slot-upgrades-only').uncheck();
  }
  // Shirt and tabard are cosmetic: never marked.
  await expect(page.locator('[data-upgrade="shirt"], [data-upgrade="tabard"]')).toHaveCount(0);
});

test('within 3% of the base is a Sidegrade; past it, Upgrade or Downgrade', async ({ page }) => {
  await openPlanner(page, protWarrior);
  await page.waitForFunction(() => SPECS && CHARACTERS.warrior && CHARACTERS.warrior.spec === 'protection');
  // Protection weighs Stamina 1.0, so a 10-Stamina base scores 10.
  const got = await page.evaluate(() => {
    const it = stam => ({ id: 'x' + stam, name: 'Test ' + stam, rawStats: { stam }, stats: { stam }, ilvl: 0 });
    const base = it(10);
    return [9.6, 9.8, 10.2, 10.4].map(s => {
      const v = verdict(it(s), base, 'warrior');
      return [v.kind, verdictChip(v, base).replace(/<[^>]+>/g, '')];
    }).concat([[verdict(it(5), null, 'warrior').kind, verdictChip(verdict(it(5), null, 'warrior'), null).replace(/<[^>]+>/g, '')]]);
  });
  expect(got).toEqual([['down', 'Downgrade −4%'], ['side', 'Sidegrade'], ['side', 'Sidegrade'], ['up', 'Upgrade +4%'], ['up', 'Upgrade']]);
});

test('Flag carrier is a spec for every class and ranks Stamina first', async ({ page }) => {
  await openPlanner(page, protWarrior);
  await page.waitForFunction(() => SPECS);
  const missing = await page.evaluate(() => Object.keys(CLASSES).filter(c => !specOf(c, 'flag_carrier')));
  expect(missing).toEqual([]);
  const top = await page.evaluate(() => Object.keys(CLASSES).map(c => {
    const w = specOf(c, 'flag_carrier').weights;
    return Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];
  }));
  expect(new Set(top)).toEqual(new Set(['stam']));
});
