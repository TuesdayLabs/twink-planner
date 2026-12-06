// Dungeon page, one character: only that character's picks from the dungeon (where each drops, acquired or
// not), with every wearable boss drop in a side column that can add or remove a pick.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, writes } from './helpers.mjs';

test('one character: picks from this dungeon only, with their boss and an acquired toggle', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');   // Friend owns the warrior
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ }).click();

  const picks = page.getByTestId('dungeon-picks');
  await expect(picks).toContainText("picks from The Deadmines");
  const rows = picks.getByTestId('dungeon-pick');
  await expect(rows).toHaveCount(3);   // chest, a ring and the main hand come from here
  await expect(picks).toContainText('Cruel Barb');
  await expect(rows.filter({ hasText: 'Blackened Defias Armor' })).toContainText('From: Edwin VanCleef & Trash');
  await expect(picks).not.toContainText('Direhammer Leggings');   // picked, but it drops in Hall of Thanes (P-69)
  await expect(picks).not.toContainText("Silverlaine's Family Seal");   // picked, but from Shadowfang Keep

  const dmPill = page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ });
  await expect(dmPill.getByTestId('pill-need')).toHaveText('3');

  await picks.getByRole('button', { name: 'Mark acquired: Cruel Barb' }).click();
  await expect(picks).toContainText('1 of 3 acquired');
  await expect(picks.getByRole('button', { name: 'Acquired: Cruel Barb' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dmPill.getByTestId('pill-need')).toHaveText('2');
  await expect.poll(async () => (await writes(page)).some(w => w.table === 'owned' && JSON.stringify(w.payload || '').includes('cruel_barb'))).toBe(true);

  // The side column lists the wearable drops; unpicked ones show "+ Pick".
  const side = page.getByTestId('boss-drops');
  await expect(side.getByRole('button', { name: "Pick: Smite's Mighty Hammer" })).toBeVisible();
  await expect(side.getByRole('button', { name: 'Picked: Cruel Barb' })).toBeVisible();
  await expect(side).not.toContainText('Golemguard Chest');   // a Hall of Thanes drop since P-69
  expect(errors).toEqual([]);
});

test('the drop list says it is partial and names the bosses with no recorded drop (WoW P-69)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  const content = page.locator('#dungeon-content');
  for (const [pill, gap] of [[/Deadmines/, ['Miner Johnson', 'Cookie']], [/Hall of Thanes/, ['Faldrim Anvilmar', 'Infurnus']], [/Blackfathom/, ['Ghamoo-ra', "Aku'mai"]]]) {
    await page.locator('#dungeon-pills').getByRole('button', { name: pill }).click();
    const side = page.getByTestId('boss-drops');
    await expect(side).toContainText('Known boss drops');
    await expect(side).toContainText('Not a full loot table');
    await expect(content).not.toContainText(/\bAll boss drops\b/);
    for (const boss of gap) await expect(side.getByTestId('bosses-no-drops')).toContainText(boss);
  }
  // A boss with a card isn't listed as missing: Mr. Smite and Sneed have cards.
  await page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ }).click();
  // The owner's report: the warrior's Dull Sawblade (method.gg + ForeverDungeonJournal) shows, under its boss.
  const side = page.getByTestId('boss-drops');
  await expect(side.getByTestId('sourced-card').filter({ hasText: "Sneed's Shredder" })).toContainText('Dull Sawblade');
  await expect(side.getByTestId('sourced-card').filter({ hasText: 'Captain Greenskin' })).toContainText('Blackened Defias Belt');
  await expect(side.getByRole('button', { name: 'Pick: Dull Sawblade' })).toBeVisible();
  await expect(page.getByTestId('bosses-no-drops')).not.toContainText('Mr. Smite');
  await expect(page.getByTestId('bosses-no-drops')).not.toContainText(/\bSneed\b/);
  expect(errors).toEqual([]);
});

test('side column: picking a drop puts it in the plan (replacing the slot), picking again removes it', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Hall of Thanes/ }).click();
  const picks = page.getByTestId('dungeon-picks'), side = page.getByTestId('boss-drops');
  await expect(picks).toContainText('Direhammer Leggings');   // the warrior's legs pick drops here

  await side.getByRole('button', { name: 'Pick: Golemguard Chest' }).click();
  await expect(page.locator('#toast')).toContainText('Picked Golemguard Chest for Chest (replaced Blackened Defias Armor)');
  await expect(picks).toContainText('Golemguard Chest');
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'slots' && w.payload.slot === 'chest')?.payload.equipped_item)
    .toBe('golemguard_chest');

  await side.getByRole('button', { name: 'Picked: Golemguard Chest' }).click();
  await expect(page.locator('#toast')).toContainText('Removed Golemguard Chest');
  await expect(picks).not.toContainText('Golemguard Chest');
  await expect(side.getByRole('button', { name: 'Pick: Golemguard Chest' })).toBeVisible();

  // Undo on the toast puts it back.
  await page.locator('#toast-undo').click();
  await expect(picks).toContainText('Golemguard Chest');
  await expect(side.getByRole('button', { name: 'Picked: Golemguard Chest' })).toBeVisible();
});

test('Undo after a pick restores the item it replaced', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Hall of Thanes/ }).click();
  const picks = page.getByTestId('dungeon-picks');
  await page.getByTestId('boss-drops').getByRole('button', { name: 'Pick: Golemguard Chest' }).click();
  await expect(picks).toContainText('Golemguard Chest');
  await page.locator('#toast-undo').click();
  await expect(picks).not.toContainText('Golemguard Chest');
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'slots' && w.payload.slot === 'chest').at(-1)?.payload.equipped_item)
    .toBe('blackened_defias_armor');
});

test("someone else's character: picks and acquired state show, nothing is editable", async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'priest');   // owned by Owner, read-only for Friend
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ }).click();
  const picks = page.getByTestId('dungeon-picks');
  await expect(picks).toContainText('Dark Ritual Leggings');
  await expect(picks).toContainText('Needed');
  await expect(picks.getByRole('button', { name: /acquired/i })).toHaveCount(0);
  await expect(page.getByTestId('boss-drops').getByRole('button', { name: /^Pick/ })).toHaveCount(0);
});

test('the page follows the character selected at the top: no Everyone view, no other characters', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'priest');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ }).click();
  await expect(page.locator('#btn-dmode-all')).toHaveCount(0);
  const content = page.locator('#dungeon-content'), picks = page.getByTestId('dungeon-picks');
  await expect(picks).toContainText("Pastor Bedtime's picks from The Deadmines");
  await expect(picks).toContainText('Dark Ritual Leggings');
  await expect(content).not.toContainText('Tauren Warrior');   // nobody else's name or chips

  await pickCharacter(page, 'warrior');
  await expect(picks).toContainText("Tauren Warrior's picks from The Deadmines");
  await expect(picks).toContainText('Cruel Barb');
  await expect(picks).not.toContainText('Dark Ritual Leggings');   // the priest's pick, not the warrior's
  await expect(content).not.toContainText('Pastor Bedtime');
});
