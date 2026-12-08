// Specs per character and level-60 gear (P-41, 2026-12-04): New character asks spec and off-spec, the gear
// header edits them, the slot picker ranks by the spec (or the off-spec on request) with docs/data/specs.json's
// rough weights, a character above 19 gets items-60.json, and the 18/19 level toggle leaves a 60 alone.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, writes, OWNER, FRIEND, openView, pickCharacter } from './helpers.mjs';

// The admin's group plus the owner's level-60 Protection paladin with a Holy off-spec, and Friend's
// level-60 paladin with no spec.
const withPaladins = () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.characters.push(
    { id: 'c-prot01', name: 'Darker Tuesday', class: 'paladin', race: 'undead', profile: 'Tank', level: 60,
      spec: 'protection', offspec: 'holy', owner_id: OWNER },
    { id: 'c-pal02', name: 'Plain Paladin', class: 'paladin', race: 'tauren', profile: null, level: 60,
      spec: null, offspec: null, owner_id: FRIEND });
  return s;
};

const soulforgeRows = page => page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: 'Soulforge' });

async function openChest(page, id) {
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS);
  await openView(page, 'paperdoll');
  await pickCharacter(page, id);
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
}

test('New character: a paladin with Protection and a Holy off-spec saves both', async ({ page }) => {
  await openPlanner(page, withPaladins);
  await page.waitForFunction(() => SPECS);
  await page.locator('#view-home').getByRole('button', { name: '+ New character', exact: true }).click();
  // No class yet: nothing to pick.
  await expect(page.locator('#nc-spec')).toBeDisabled();
  await page.locator('#nc-name').fill('Shield Wallace');
  await page.locator('#nc-races').getByRole('button', { name: 'Tauren' }).click();
  await page.locator('#nc-classes').getByRole('button', { name: 'Paladin' }).click();
  await expect(page.locator('#nc-spec option')).toHaveText(['Not sure yet', 'Holy', 'Protection', 'Retribution', 'Flag carrier']);
  await page.locator('#nc-level').fill('60');
  await page.locator('#nc-spec').selectOption('protection');
  // Picking a race again keeps the spec choice.
  await page.locator('#nc-races').getByRole('button', { name: 'Undead' }).click();
  await expect(page.locator('#nc-spec')).toHaveValue('protection');
  // The same spec twice is refused.
  await page.locator('#nc-offspec').selectOption('protection');
  await page.locator('#newchar-overlay').getByRole('button', { name: 'Create character' }).click();
  await expect(page.locator('#nc-error')).toContainText('different off-spec');
  await page.locator('#nc-offspec').selectOption('holy');
  await page.locator('#newchar-overlay').getByRole('button', { name: 'Create character' }).click();
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'characters' && w.op === 'insert')?.payload)
    .toMatchObject({ name: 'Shield Wallace', class: 'paladin', level: 60, spec: 'protection', offspec: 'holy' });
  await expect(page.locator('#char-subheader')).toHaveText('Level 60 Undead Paladin · Main · Protection');
});

test('a character with no spec saves null, and Home shows the spec on cards', async ({ page }) => {
  await openPlanner(page, withPaladins);
  await page.waitForFunction(() => SPECS);
  await expect(page.locator('#view-home [data-char="c-prot01"]')).toContainText('Protection / Holy');
  await expect(page.locator('#view-home [data-char="c-pal02"]')).not.toContainText('Protection');
  await page.locator('#view-home').getByRole('button', { name: '+ New character', exact: true }).click();
  await page.locator('#nc-name').fill('No Spec Yet');
  await page.locator('#nc-races').getByRole('button', { name: 'Troll' }).click();
  await page.locator('#nc-classes').getByRole('button', { name: 'Priest' }).click();
  await page.locator('#newchar-overlay').getByRole('button', { name: 'Create character' }).click();
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'characters' && w.op === 'insert')?.payload)
    .toMatchObject({ name: 'No Spec Yet', spec: null, offspec: null });
});

test('level 60 Protection: level 20-60 items load, Soulforge ranks the tank version first', async ({ page }) => {
  await openPlanner(page, withPaladins);
  await openChest(page, 'c-prot01');
  await expect(page.locator('#char-subheader')).toHaveText('Level 60 Undead Paladin · Main · Protection');
  await page.waitForFunction(() => INV60 === 'done');
  // The twinks' hand-picked kit stays out of a level-60 character's slot.
  await expect(page.locator('#no-picks-60')).toBeVisible();
  await expect(page.locator('#inspector-body')).not.toContainText('Blackened Defias Armor');
  // items-60.json reached the picker: a required-level-60 chest is offered.
  expect(await page.evaluate(() => [...INV.values()].some(it => it.reqLevel === 60 && it.slots.includes('chest')))).toBe(true);
  await page.locator('#slot-q').fill('Soulforge');
  await expect(page.locator('#slot-rank-for')).toHaveValue('main');
  // Soulforge is no-requirement BoP gear from high content: hidden from a twink (A10), offered at 60.
  await expect(soulforgeRows(page).first()).toContainText('Soulforge Chestguards');
  await expect(soulforgeRows(page).first().locator('.spec-chip')).toHaveText('Best for Protection');
  // Ranked for the Holy off-spec, the healer version leads.
  await page.locator('#slot-rank-for').selectOption('off');
  await expect(soulforgeRows(page).first()).toContainText('Soulforge Embrace');
  await expect(soulforgeRows(page).first().locator('.spec-chip')).toHaveText('Best for Holy');
});

test('a level-19 twink does not get Soulforge or the level 20-60 file', async ({ page }) => {
  await openPlanner(page, withPaladins);
  await openChest(page, 'warrior');
  await page.locator('#slot-q').fill('Soulforge');
  await expect(page.locator('#slot-all-list')).toContainText('No items match');
  expect(await page.evaluate(() => INV60)).toBe('idle');
});

test('quest rewards behind a quest above 19 leave a 19 twink, stay for a 60 (P-56)', async ({ page }) => {
  await openPlanner(page, withPaladins);
  await page.waitForFunction(() => INV && INV.size > 1000);
  // Brutal Hauberk 7133 (the quest needs 20) and Warsong Gauntlets 16978 (22) live in items-60.json (P-56, A15):
  // a 19 never loads them. Wingblade 6504 (item level 24) is a Wailing Caverns quest reward a 19 can earn.
  const at19 = await page.evaluate(() => {
    const it = id => [...INV.values()].find(x => x.genId === id);
    return { hauberk: !!it(7133), gauntlets: !!it(16978), wingblade: { why: it(6504).unreachable, twink: reachableFor(it(6504), 'warrior') } };
  });
  expect(at19.hauberk).toBe(false);
  expect(at19.gauntlets).toBe(false);
  expect(at19.wingblade.why).toBeFalsy();
  expect(at19.wingblade.twink).toBe(true);
  await pickCharacter(page, 'c-prot01');
  await page.waitForFunction(() => INV60 === 'done');
  const at60 = await page.evaluate(() => {
    const it = id => [...INV.values()].find(x => x.genId === id);
    return [7133, 16978].map(id => ({ why: it(id).unreachable, main: reachableFor(it(id), 'c-prot01') }));
  });
  expect(at60).toEqual([{ why: 'high', main: true }, { why: 'high', main: true }]);
});

test('the gear header edits the spec; read-only characters cannot; a 60 has no 18/19 toggle',async ({ page }) => {
  await openPlanner(page, withPaladins);
  await openChest(page, 'c-pal02');
  await expect(page.locator('#char-spec')).toBeDisabled();            // Friend's character
  await expect(page.locator('#slot-rank-for')).toContainText('Ranked by class');
  await pickCharacter(page, 'c-prot01');
  // A 60 reads as a Main (P-48): no 18/19 switch, its level is typed in.
  await expect(page.locator('#btn-level-toggle')).toBeHidden();
  await expect(page.locator('#char-level-input')).toHaveValue('60');
  await page.locator('#char-spec').selectOption('retribution');
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'characters' && w.op === 'update').pop()?.payload)
    .toMatchObject({ spec: 'retribution', offspec: 'holy' });
  // Making the off-spec the spec clears the off-spec.
  await page.locator('#char-spec').selectOption('holy');
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'characters' && w.op === 'update').pop()?.payload)
    .toMatchObject({ spec: 'holy', offspec: null });
  await expect(page.locator('#char-offspec')).toHaveValue('');
  await expect(page.locator('#slot-rank-for')).toHaveText('Ranked for Holy');
  // The twink's toggle still works.
  await pickCharacter(page, 'priest');
  await page.locator('#btn-level-toggle').click();
  await expect(page.locator('#btn-level-toggle')).toHaveText('Lvl 19');
});
