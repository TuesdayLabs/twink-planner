// Hide acquired (WoW P-3, 2026-12-08): one switch, saved on this device, hides what the character already has on
// the dungeon page (picks and the boss-drop column) and in the checklist.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter } from './helpers.mjs';

test('the dungeon page hides acquired picks and drops, says so, and remembers the choice', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');   // Friend owns the warrior
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ }).click();
  const picks = page.getByTestId('dungeon-picks'), side = page.getByTestId('boss-drops');
  await picks.getByRole('button', { name: 'Mark acquired: Cruel Barb' }).click();
  await expect(picks.getByTestId('dungeon-pick')).toHaveCount(3);

  await page.locator('#dungeon-hide-owned').check();
  await expect(picks.getByTestId('dungeon-pick')).toHaveCount(2);
  await expect(picks.getByTestId('dungeon-pick').filter({ hasText: 'Cruel Barb' })).toHaveCount(0);
  await expect(picks.getByTestId('picks-acquired')).toHaveText('1 of 3 acquired (hidden)');
  await expect(side).not.toContainText('Cruel Barb');
  await expect(side.getByRole('button', { name: "Pick: Smite's Mighty Hammer" })).toBeVisible();   // not acquired, still shown

  // The checklist shares the switch.
  await openView(page, 'checklist');
  await expect(page.locator('#checklist-hide-owned')).toBeChecked();
  await expect(page.locator('#checklist-tbody')).not.toContainText('Cruel Barb');
  await expect(page.locator('#checklist-tbody')).toContainText('Blackened Defias Armor');
  await page.locator('#checklist-hide-owned').uncheck();
  await expect(page.locator('#checklist-tbody')).toContainText('Cruel Barb');
  await page.locator('#checklist-hide-owned').check();

  // Saved on this device.
  await page.reload();
  await expect(page.locator('#checklist-hide-owned')).toBeChecked();
  expect(errors).toEqual([]);
});

test('the account menu shows which game data the lists come from, beside the live-sync time (P-6 (6))', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await page.waitForFunction(() => INV_META && INV_META.client_build);
  const meta = await page.evaluate(() => INV_META);
  await page.locator('#btn-user').click();
  await expect(page.locator('#data-stamp-menu')).toHaveText(`Item data: build ${meta.client_build}, generated ${meta.generated}`);
  await expect(page.locator('#sync-time-menu')).toContainText('Live data synced');
});

test('all picks acquired: the page says so instead of "none drop here"', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ }).click();
  const picks = page.getByTestId('dungeon-picks');
  for (const name of ['Cruel Barb', 'Blackened Defias Armor']) await picks.getByRole('button', { name: `Mark acquired: ${name}` }).click();
  const third = await picks.getByRole('button', { name: /^Mark acquired: / }).first().getAttribute('aria-label');
  await picks.getByRole('button', { name: third }).click();
  await page.locator('#dungeon-hide-owned').check();
  await expect(picks).toContainText("All 3 of");
  await expect(picks).not.toContainText('drop here');
});
