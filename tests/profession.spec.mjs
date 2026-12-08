// Professions (WoW P-65, 2026-12-05): two primary professions per character, set in the Gear header beside
// Plan as and Spec and kept on this device. Gear only a profession can have (a skill to wear it, or a
// bind-on-pickup craft from docs/data/recipes.json) is offered only to that profession, up to the skill cap
// for the level (150 below 20). Fishing, First Aid and Cooking gear always shows.
// P-75 (2026-12-07): professions are saved with the build (characters.professions), so only its editors change
// them; the admin here is made a co-editor of Friend's warrior.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS as BASE, openView, pickCharacter, writes, OWNER } from './helpers.mjs';

const SCENARIOS = { admin: () => { const s = BASE.admin(); s.tables.build_editors = [{ char_id: 'warrior', user_id: OWNER }]; return s; } };
const row = (page, name) => page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: name });

async function openSlot(page, slot) {
  await page.waitForFunction(() => INV && INV.size > 1000 && RECIPE_BY_ITEM && RECIPE_BY_ITEM.size > 100);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');
  await page.getByRole('button', { name: new RegExp(`^${slot}[: (]`) }).click();
}

test('a bind-on-pickup Blacksmithing craft shows only once Blacksmithing is set', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await openSlot(page, 'Hands');
  await page.locator('#slot-q').fill("Veteran's Gloves");
  await expect(page.locator('#slot-all-list')).toContainText('No items match');
  await expect(page.locator('#slot-prof-note')).toContainText('Blacksmithing 1');
  await page.locator('#char-prof1').selectOption('Blacksmithing');
  await expect(row(page, "Veteran's Gloves")).toHaveCount(1);
  await expect(row(page, "Veteran's Gloves").locator('.prof-chip')).toHaveText('Blacksmithing 110');
  await expect(page.locator('#slot-prof-note')).toContainText('up to skill 150 is included for Blacksmithing');
  // A Leatherworking-only piece stays out: Brawler's gloves are the leather twin.
  await page.locator('#slot-q').fill("Brawler's Leather Gloves");
  await expect(page.locator('#slot-all-list')).toContainText('No items match');
  await expect(page.locator('#slot-prof-note')).toContainText('Leatherworking 1');
});

test('the skill cap at 19 keeps high Engineering goggles out; Fishing gear needs no profession', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await openSlot(page, 'Head');
  await page.locator('#char-prof2').selectOption('Engineering');
  await page.locator('#slot-q').fill('Goggles');
  await expect(row(page, 'Flying Tiger Goggles')).toHaveCount(1);          // Engineering 100
  await expect(row(page, 'Flying Tiger Goggles').locator('.prof-chip')).toHaveText('Engineering 100');
  await expect(row(page, 'Gnomish Goggles')).toHaveCount(0);               // Engineering 210: past 150 at level 19
  await page.locator('#char-prof2').selectOption('');
  await expect(row(page, 'Flying Tiger Goggles')).toHaveCount(0);
  await page.locator('#slot-q').fill('Fishing Hat');
  await expect(row(page, 'Wide-Brimmed Fishing Hat')).toHaveCount(1);      // Fishing 1, anyone can learn it
});

test('our picks stay listed but say when they need a profession the character lacks', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await openSlot(page, 'Hands');
  const pristine = page.locator('#inspector-body [onclick^="equipItem"]', { hasText: 'Pristine Gloves' }).first();
  await expect(pristine.locator('.prof-chip')).toHaveText('Tailoring 100');
  await expect(pristine.locator('[data-not-your-prof]')).toBeVisible();
  await page.locator('#char-prof1').selectOption('Tailoring');
  await expect(pristine.locator('[data-not-your-prof]')).toHaveCount(0);
});

test('the Levelling list gates profession gear the same way', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await page.waitForFunction(() => INV && INV.size > 1000 && RECIPE_BY_ITEM && RECIPE_BY_ITEM.size > 100);
  // Bind-on-pickup Blacksmithing crafts anywhere in the warrior's levelling rows (now or coming).
  const bsCrafts = () => page.evaluate(() => levellingRows('warrior')
    .flatMap(r => [...r.now, ...(r.coming ? [r.coming.item] : [])])
    .filter(it => (profNeed(it) || {}).prof === 'Blacksmithing').map(it => it.name));
  expect(await bsCrafts()).toEqual([]);
  await page.evaluate(() => { profsByChar.warrior = ['Blacksmithing', null]; });
  expect((await bsCrafts()).length).toBeGreaterThan(0);
});

test('crafted only filter, made-by line, and the choice survives a reload', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await openSlot(page, 'Hands');
  await page.locator('#char-prof1').selectOption('Blacksmithing');
  await page.locator('#slot-prof-only').check();
  // Thorbia's Gauntlets is a world drop, not crafted: filtered out. Nimble Leather Gloves is a BoE craft.
  await page.locator('#slot-q').fill("Thorbia's");
  await expect(page.locator('#slot-all-list')).toContainText('No items match');
  await page.locator('#slot-q').fill('Nimble Leather Gloves');
  await expect(row(page, 'Nimble Leather Gloves').locator('.craft-chip')).toHaveText('Crafted');
  await page.locator('#slot-q').fill("Veteran's Gloves");
  await row(page, "Veteran's Gloves").locator('[aria-expanded]').click();
  await expect(page.locator('[data-made-by]').first()).toContainText('Made by Blacksmithing (yellow at 110): bind on pickup');
  await page.keyboard.press('Escape');
  // The same profession in the second box moves it there and clears the first.
  await page.locator('#char-prof2').selectOption('Blacksmithing');
  await expect(page.locator('#char-prof1')).toHaveValue('');
  await page.reload();
  await page.locator('#login-overlay').waitFor({ state: 'hidden' });
  await openSlot(page, 'Hands');
  await expect(page.locator('#char-prof2')).toHaveValue('Blacksmithing');
  // Another character keeps its own (empty) choice.
  await pickCharacter(page, 'priest');
  await expect(page.locator('#char-prof1')).toHaveValue('');
  await expect(page.locator('#char-prof2')).toHaveValue('');
});
