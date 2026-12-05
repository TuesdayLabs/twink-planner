// P-10: page numbers that must match Blizzard and the client, not older fan rules.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter } from './helpers.mjs';

const statValue = (page, name) =>
  page.locator('#live-stats-panel div.flex', { has: page.locator('span', { hasText: new RegExp(`^${name}$`) }) }).locator('span').nth(1);
const totalHp = page => page.locator('#live-stats-panel div.text-center', { has: page.locator('div', { hasText: /^Total Health$/ }) }).locator('div.text-lg');
const num = async loc => Number((await loc.innerText()).replace(/[^\d]/g, ''));

test('P-10: Rumsey Rum adds 15 Stamina and the Elixir 27 health (the item values, no +25%)', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'priest');   // not the Tauren: Endurance scales health by 5%
  const toggles = page.locator('#buff-toggles');
  await expect(toggles).toContainText('Rumsey Rum Black Label (+15 Stamina)');
  await expect(toggles).toContainText('Elixir of Minor Fortitude (+27 Health)');

  const stam = statValue(page, 'Stamina');
  const before = await num(stam);
  await toggles.locator('label', { hasText: 'Rumsey Rum' }).locator('input').click();
  await expect.poll(() => num(stam)).toBe(before + 15);

  const hp = totalHp(page);
  const hpBefore = await num(hp);
  await toggles.locator('label', { hasText: 'Elixir of Minor Fortitude' }).locator('input').click();
  await expect.poll(() => num(hp)).toBe(hpBefore + 27);
});

test('P-10: dungeon bands are the Group Finder\'s; carry levels say unconfirmed', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await page.locator('#tab-dungeon').click();
  const pills = page.locator('#dungeon-pills');
  await expect(pills.getByRole('button', { name: /Shadowfang Keep/ })).toContainText('(20–30)');
  await expect(pills.getByRole('button', { name: /Blackfathom Deeps/ })).toContainText('(24–32)');
  await expect(pills.getByRole('button', { name: /Ragefire Chasm/ })).toContainText('(13–18)');
  await expect(pills.getByRole('button', { name: /Wailing Caverns/ })).toContainText('(15–24)');
  await expect(pills.getByRole('button', { name: /Deadmines/ })).toContainText('(17–26)');

  await pills.getByRole('button', { name: /Shadowfang Keep/ }).click();
  const box = page.getByTestId('carry-box');
  await expect(box).toContainText('Level 43+ (unconfirmed)');
  await expect(box).toContainText('no level given');

  // An SFK item's note carries the same level as its dungeon.
  await page.locator('#dungeon-content').getByRole('button', { name: /^Show stats for / }).first().click();
  await expect(page.locator('#wow-tooltip')).toContainText('Level 43+ (unconfirmed) carry');
});

test('P-10: no item note shows a raw {carry} token or a hard-coded carry level', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  const notes = await page.evaluate(() => Object.values(ITEMS).map(xpNoteFor));
  expect(notes.filter(n => n.includes('{'))).toEqual([]);
  expect(notes.filter(n => /Level \d+\+ carry/.test(n) && !n.includes('(unconfirmed)'))).toEqual([]);
});
