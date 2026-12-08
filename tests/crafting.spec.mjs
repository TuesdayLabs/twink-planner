// Crafting tab (WoW P-79, 2026-12-07): one place for professions. The plan's crafts (items a recipe makes and
// enchants a recipe applies) with who can make each and an Acquired tick, the reagents for the crafts not ticked,
// and everything a profession makes that the character can wear, with the verdict against the plan.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, writes, OWNER } from './helpers.mjs';

// The admin owns the seeded priest (Pastor Bedtime, 18: skill cap 150); the friend's Tauren warrior is Protection.
const scenario = (priestProfs = null, warriorEditor = true) => () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.characters[0].professions = priestProfs;
  Object.assign(s.tables.characters[1], { class: 'warrior', race: 'tauren', spec: 'protection', professions: null });
  s.tables.build_editors = warriorEditor ? [{ char_id: 'warrior', user_id: OWNER }] : [];
  return s;
};
const ready = page => page.waitForFunction(() => INV && INV.size > 1000 && SPECS && RECIPE_BY_ITEM && RECIPE_BY_SPELL);
const row = (page, key) => page.locator(`[data-craft-row="${key}"]`);
const reagent = async (page, name) => {
  const chip = page.locator(`[data-reagent="${name}"]`);
  return (await chip.count()) ? Number((await chip.textContent()).match(/^(\d+)/)[1]) : 0;
};

async function openCrafting(page, s, char = 'priest') {
  const run = await openPlanner(page, s);
  await ready(page);
  if (char !== 'priest') await pickCharacter(page, char);
  await openView(page, 'crafting');
  return run;
}

test('the plan\'s crafts: who makes each, by the build\'s professions and the level\'s cap', async ({ page }) => {
  const { errors } = await openCrafting(page, scenario(['Tailoring', 'Engineering']));
  // Tailoring 100 is within 150 at 18: his to make. Engineering 165 is his but past the cap.
  await expect(row(page, 'item:hands')).toContainText('Pristine Gloves');
  await expect(row(page, 'item:hands')).toHaveAttribute('data-tone', 'ok');
  await expect(row(page, 'item:hands').locator('[data-who]')).toHaveText('You make it: Tailoring (yellow at 100)');
  await expect(row(page, 'item:trinket2')).toHaveAttribute('data-tone', 'warn');
  const lvl = await page.evaluate(() => planLevel('priest'));
  await expect(row(page, 'item:trinket2').locator('[data-who]')).toHaveText(`Yours, but yellow at 165: above the 150 skill cap at level ${lvl}`);
  // Enchants are crafts too; without Enchanting, the scroll is the way.
  await expect(row(page, 'enchant:feet')).toContainText('Boots - Minor Speed');
  await expect(row(page, 'enchant:feet').locator('[data-who]')).toContainText('Buy the scroll, or ask an enchanter');
  await expect(row(page, 'enchant:feet').locator('[data-reagents]')).toContainText('Reagents:');
  // The recipe: reagents and where it is learned.
  await expect(row(page, 'item:hands').locator('[data-reagents]')).toContainText('Reagents:');
  await expect(row(page, 'item:hands').locator('[data-taught-by]')).toContainText('Learned from:');
  await expect(page.locator('[data-craft-noprof]')).toHaveCount(0);
  await expect(page.locator('[data-craft-count]')).toHaveText(/^0 of \d+ done$/);
  expect(errors).toEqual([]);
});

test('with no professions set, a bind-on-pickup craft reads as someone else\'s, and the head says why', async ({ page }) => {
  await openCrafting(page, scenario(null));
  await expect(page.locator('[data-craft-noprof]')).toBeVisible();
  await expect(row(page, 'item:hands')).toHaveAttribute('data-tone', 'bad');
  await expect(row(page, 'item:hands').locator('[data-who]')).toContainText('only a Tailoring crafter can make and wear it');
  // Setting Tailoring here writes the build's professions, like the Gear tab's pickers.
  await page.locator('#craft-prof1').selectOption('Tailoring');
  await expect(row(page, 'item:hands')).toHaveAttribute('data-tone', 'ok');
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'characters' && 'professions' in (w.payload || {})).at(-1))
    .toMatchObject({ payload: { professions: ['Tailoring'] }, filters: [['id', 'priest']] });
});

test('ticking a craft takes its reagents off the gather list; enchant ticks are saved apart from items', async ({ page }) => {
  await openCrafting(page, scenario(['Tailoring']));
  const gloves = await page.evaluate(() => planCrafts('priest').find(r => r.slot === 'hands' && r.kind === 'item').recipe.reagents);
  const first = gloves[0];
  const before = await reagent(page, first.name);
  expect(before).toBeGreaterThanOrEqual(first.count);
  await row(page, 'item:hands').getByRole('checkbox').check();
  await expect.poll(() => reagent(page, first.name)).toBe(before - first.count);
  await expect(page.locator('[data-craft-count]')).toHaveText(/^1 of \d+ done$/);
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'owned').map(w => w.payload?.item_id))
    .toContain('pristine_gloves');
  // An enchant's tick names the slot and the enchant, so a changed enchant starts unticked.
  await row(page, 'enchant:feet').getByRole('checkbox').check();
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'owned').map(w => w.payload?.item_id))
    .toContain('ench:feet:911');
  // Home's "acquired" count is items only.
  await openView(page, 'home');
  await expect(page.locator('#home-characters')).toContainText('1 acquired');
});

test('what a profession can make: ranked against the plan, upgrades only, put in plan', async ({ page }) => {
  await openCrafting(page, scenario(), 'warrior');
  await page.locator('#craft-prof-view').selectOption('Blacksmithing');
  const shirt = page.locator('#craft-make-list li', { hasText: "Guard's Chain Shirt" });
  await expect(shirt.locator('[data-verdict]')).toHaveText(/^Upgrade \+\d+%$/);   // the P-74 case: beats Blackened Defias Armor
  // Nothing past the cap is listed; the ones left out are counted.
  const r = await page.evaluate(() => { const { list, over } = craftableBy('warrior', 'Blacksmithing'); return { max: Math.max(...list.map(x => x.recipe.yellow)), over }; });
  expect(r.max).toBeLessThanOrEqual(150);
  // Over-cap recipes the warrior could otherwise wear exist for some profession, so the cap check means something
  // (Blacksmithing's high recipes all need level 20+, so none are counted there).
  const anyOver = await page.evaluate(() => gearProfs('warrior').some(p => craftableBy('warrior', p).over > 0));
  expect(anyOver).toBe(true);
  if (r.over) await expect(page.locator('[data-craft-over]')).toHaveText(`${r.over} more need skill above 150.`);
  else await expect(page.locator('[data-craft-over]')).toHaveCount(0);
  // Upgrades only drops everything that doesn't beat the plan.
  await page.locator('#craft-up-only').check();
  const verdicts = await page.locator('#craft-make-list [data-verdict]').allTextContents();
  expect(verdicts.length).toBeGreaterThan(0);
  expect(verdicts.every(v => v.startsWith('Upgrade'))).toBe(true);
  // Put in plan: the chest changes, the row now says it is planned and leaves the upgrades-only list.
  await shirt.locator('[data-plan-it]').click();
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'slots').at(-1)?.payload)
    .toMatchObject({ char_id: 'warrior', slot: 'chest' });
  await expect(page.locator('#craft-make-list li', { hasText: "Guard's Chain Shirt" })).toHaveCount(0);
  await page.locator('#craft-up-only').uncheck();
  await expect(page.locator('#craft-make-list li', { hasText: "Guard's Chain Shirt" }).locator('[data-in-plan]')).toHaveText('In plan (Chest)');
});

test('a read-only viewer sees the lists but can\'t tick, pick or change professions', async ({ page }) => {
  await openCrafting(page, scenario(null, false), 'warrior');
  await expect(page.locator('#craft-prof1')).toBeDisabled();
  await expect(page.locator('#craft-make-list li').first()).toBeVisible();
  await expect(page.locator('[data-plan-it]')).toHaveCount(0);
  const boxes = page.locator('#craft-plan-list input[type="checkbox"]');
  for (const b of await boxes.all()) await expect(b).toBeDisabled();
});
