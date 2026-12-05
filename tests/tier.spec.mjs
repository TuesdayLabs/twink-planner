// P-49: tier labels and goals per slot. A hand table maps client item sets to Tier 0 (Lightforge, set 188) and
// Tier 0.5 (Soulforge, set 1673, four spec versions); a Main's slot shows its tier path with what is worn, looted
// or planned and the next step; Gear lists what's left (the goal from P-52, else the plan; worn from the last import);
// the addon export carries each target's tier and the worn client id.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, OWNER, FRIEND, openView, pickCharacter, writes } from './helpers.mjs';

const LIGHTFORGE_CHEST = '16726', LIGHTFORGE_BELT = '16723', SOULFORGE_PROT_CHEST = '226992';

const withPaladins = (slots = []) => () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.characters.push(
    { id: 'c-prot01', name: 'Darker Tuesday', class: 'paladin', race: 'undead', profile: 'Tank', level: 60,
      spec: 'protection', offspec: 'holy', owner_id: OWNER },
    { id: 'c-pal02', name: 'Plain Paladin', class: 'paladin', race: 'tauren', profile: null, level: 60,
      spec: null, offspec: null, owner_id: FRIEND });
  s.tables.slots = [...(s.tables.slots || []), ...slots];
  return s;
};

async function openSlot(page, id, label) {
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS);
  await openView(page, 'paperdoll');
  await pickCharacter(page, id);
  await page.waitForFunction(() => INV60 === 'done');
  await page.getByRole('button', { name: new RegExp(`^${label}[: (]`) }).click();
}

const step = (page, tier) => page.locator(`#tier-path [data-tier-step="${tier}"]`);

test('tier path: a level-60 Protection paladin sees Lightforge then the tank Soulforge, and plans it', async ({ page }) => {
  const { errors } = await openPlanner(page, withPaladins());
  await openSlot(page, 'c-prot01', 'Chest');
  await expect(page.locator('#levelling')).toHaveCount(0);   // levelling (P-53) stops at 60
  await expect(step(page, 'T0')).toContainText('Lightforge Breastplate');
  await expect(step(page, 'T0').locator('.tier-chip')).toHaveText('Tier 0');
  await expect(step(page, 'T0').locator('[data-next]')).toHaveCount(1);   // nothing reached yet: Tier 0 is next
  await expect(step(page, 'T0.5')).toContainText('Soulforge Chestguards');
  await expect(step(page, 'T0.5')).toContainText('4 versions, best for Protection');   // Classic's Soulforge left out
  await expect(page.locator('#tier-path')).toContainText('unknown until facts land');

  await step(page, 'T0.5').locator('[data-tier-plan]').click();
  expect(await page.evaluate(() => state.equipped['c-prot01'].chest)).toBe(SOULFORGE_PROT_CHEST);
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'slots').pop()?.payload)
    .toMatchObject({ char_id: 'c-prot01', slot: 'chest', equipped_item: SOULFORGE_PROT_CHEST });
  await expect(step(page, 'T0.5')).toHaveAttribute('data-status', 'in the plan');
  await expect(step(page, 'T0.5').locator('[data-tier-plan]')).toHaveCount(0);

  // The slot list labels tier pieces too.
  await page.locator('#slot-q').fill('Soulforge');
  await expect(page.locator('#slot-all-list .tier-chip').first()).toHaveText('Tier 0.5');

  // A neck has no tier piece: no path.
  await page.getByRole('button', { name: /^Neck[: (]/ }).click();
  await expect(page.locator('#tier-path')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('goals: worn Tier 0 makes Tier 0.5 next; Gear lists what is left; the export carries tier and worn', async ({ page }) => {
  const { errors } = await openPlanner(page, withPaladins([
    { char_id: 'c-prot01', slot: 'chest', equipped_item: SOULFORGE_PROT_CHEST, enchant: null, worn_item: LIGHTFORGE_CHEST },
    { char_id: 'c-prot01', slot: 'waist', equipped_item: LIGHTFORGE_BELT, enchant: null, worn_item: LIGHTFORGE_BELT },
    { char_id: 'c-prot01', slot: 'head', equipped_item: '226976', enchant: null, worn_item: '' },
    { char_id: 'c-prot01', slot: 'hands', equipped_item: '226975', enchant: null, worn_item: null },
  ]));
  await openSlot(page, 'c-prot01', 'Chest');
  await expect(step(page, 'T0')).toHaveAttribute('data-status', 'wearing it');
  await expect(step(page, 'T0').locator('[data-next]')).toHaveCount(0);
  await expect(step(page, 'T0.5')).toHaveAttribute('data-status', 'in the plan');
  await expect(step(page, 'T0.5').locator('[data-next]')).toHaveCount(1);
  await expect(page.locator('#slot-worn .tier-chip')).toHaveText('Tier 0');

  // What's left measures against the goal since P-52 (goals-60.json; the plan where a slot has no goal): chest
  // (wearing Tier 0, goal Soulforge Chestguards), head (nothing worn) and waist (wearing the planned Lightforge
  // Belt, goal Soulforge Waistguard); hands were never imported, and slots never imported don't count as left.
  const left = page.locator('#goals-left');
  await expect(left).toContainText(/What's left: 3 of \d+ goal slots not worn yet/);
  await left.locator('summary').click();
  await expect(left.locator('[data-goal-slot]')).toHaveCount(3);
  await expect(left.locator('[data-goal-slot="chest"]')).toContainText('Lightforge Breastplate');
  await expect(left.locator('[data-goal-slot="chest"]')).toContainText('Soulforge Chestguards');
  await expect(left.locator('[data-goal-slot="chest"] [data-plan-note]')).toHaveCount(0);   // goal = plan
  await expect(left.locator('[data-goal-slot="waist"]')).toContainText('Soulforge Waistguard');
  await expect(left.locator('[data-goal-slot="waist"] [data-plan-note]')).toHaveText('plan: Lightforge Belt');
  await left.locator('[data-goal-slot="head"]').click();
  await expect(page.locator('#inspector-title')).toContainText('Head');
  await expect(left).toHaveAttribute('open', '');   // stays open across the re-render

  const t = await page.evaluate(() => Object.fromEntries(addonExport().builds.find(b => b.id === 'c-prot01').targets.map(x => [x.slot, x])));
  expect(t.chest).toMatchObject({ item: 226992, tier: 'T0.5', worn: 16726, plan: 226992, goal: true });
  expect(t.waist).toMatchObject({ item: 226986, tier: 'T0.5', worn: 16723, plan: 16723, goal: true });
  expect(t.head).toMatchObject({ item: 226989, tier: 'T0.5', worn: 0, plan: 226976 });
  expect(t.hands).toMatchObject({ worn: null, plan: 226975, goal: true });
  expect(errors).toEqual([]);
});

test('tier path: none for a twink; read-only on someone else\'s Main', async ({ page }) => {
  await openPlanner(page, withPaladins());
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');   // level 19, a Twink
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
  await expect(page.locator('#inspector-body')).toBeVisible();
  await expect(page.locator('#tier-path')).toHaveCount(0);
  await expect(page.locator('#goals-left')).toHaveCount(0);

  await openSlot(page, 'c-pal02', 'Chest');   // Friend's level-60 paladin, no spec
  await expect(step(page, 'T0.5')).toContainText('4 versions, ranked by class');
  await expect(page.locator('#tier-path [data-tier-plan]')).toHaveCount(0);
});
