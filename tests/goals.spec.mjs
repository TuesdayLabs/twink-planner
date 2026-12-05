// P-52: a Main's goal per slot from docs/data/goals-60.json (schema goals/1): the top entry for its spec, filtered
// by faction; finger and trinket fill the pair from one list (a plan pick that is one of the two keeps its side);
// no off-hand goal under a two-handed main-hand goal. Gear offers the goal where it differs from the plan pick
// (slot box with Plan it, a mark on the paperdoll); the addon export sends the goal as the target with goal: true
// and plan: <plan pick client id | null> (shape agreed with wow-ce, 2026-12-05). These tests read the real
// goals-60.json, so they pin its current tops (client 1.60.1.71309); a rebuild that reorders a list moves them.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, OWNER, openView, pickCharacter, writes } from './helpers.mjs';

const SOULFORGE_FACEGUARD = 226989, SOULFORGE_GREATHELM = '226976', SOULFORGE_CHESTGUARDS = '226992';
const WARDEN_VIGILANCE = 275984, WATCHER_VIGILANCE = 275980, TRACKER_VIGILANCE = 275975;

const withMains = (slots = []) => () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.characters.push(
    { id: 'c-prot01', name: 'Darker Tuesday', class: 'paladin', race: 'undead', profile: 'Tank', level: 60,
      spec: 'protection', offspec: null, owner_id: OWNER },
    { id: 'c-prot02', name: 'Light Tuesday', class: 'paladin', race: 'human', profile: 'Tank', level: 60,
      spec: 'protection', offspec: null, owner_id: OWNER },
    { id: 'c-ret01', name: 'Glaive Tuesday', class: 'paladin', race: 'undead', profile: null, level: 60,
      spec: 'retribution', offspec: null, owner_id: OWNER },
    { id: 'c-nospec', name: 'Plain Tuesday', class: 'paladin', race: 'undead', profile: null, level: 60,
      spec: null, offspec: null, owner_id: OWNER },
    { id: 'c-lvl01', name: 'Slow Tuesday', class: 'paladin', race: 'undead', profile: null, level: 40, mode: 'levelling',
      spec: 'protection', offspec: null, owner_id: OWNER });
  s.tables.slots = [...(s.tables.slots || []), ...slots];
  return s;
};
const slot = (char_id, slot, equipped_item) => ({ char_id, slot, equipped_item, enchant: null, worn_item: null });

async function openChar(page, id) {
  await page.waitForFunction(() => INV && INV.size > 1000 && SPECS);
  await openView(page, 'paperdoll');
  await pickCharacter(page, id);
  await page.waitForFunction(() => INV60 === 'done' && GOALS);
}
const openSlot = (page, label) => page.getByRole('button', { name: new RegExp(`^${label}[: (]`) }).click();
const targets = (page, id) => page.evaluate(id => Object.fromEntries(
  addonExport().builds.find(b => b.id === id).targets.map(x => [x.slot, x])), id);

test('goals: a Horde Protection paladin is offered the goal where it differs from the plan, and plans it', async ({ page }) => {
  const { errors } = await openPlanner(page, withMains([
    slot('c-prot01', 'head', SOULFORGE_GREATHELM),
    slot('c-prot01', 'chest', SOULFORGE_CHESTGUARDS),
  ]));
  await openChar(page, 'c-prot01');

  // Paperdoll: head's goal differs (Faceguard, not the planned Greathelm); chest's is the plan.
  await expect(page.locator('[data-goal-diff="head"]')).toHaveCount(1);
  await expect(page.locator('[data-goal-diff="chest"]')).toHaveCount(0);

  await openSlot(page, 'Head');
  const box = page.locator('#slot-goal');
  await expect(box).toHaveAttribute('data-goal', String(SOULFORGE_FACEGUARD));
  await expect(box).toHaveAttribute('data-same', 'false');
  await expect(box).toContainText('Soulforge Faceguard');
  await expect(box).toContainText('#1 of');
  await expect(box).toContainText('for Protection');
  await expect(box.locator('.tier-chip')).toHaveText('Tier 0.5');
  await expect(box.locator('[data-goal-vs-plan]')).toContainText('Differs from the plan (Soulforge Greathelm)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);   // no sideways scroll
  if (process.env.GOAL_SHOT) await box.screenshot({ path: `${process.env.GOAL_SHOT}/goal-${test.info().project.name}.png` });

  // Before planning: the export's head target is the goal, with the plan pick beside it.
  let t = await targets(page, 'c-prot01');
  expect(t.head).toMatchObject({ item: SOULFORGE_FACEGUARD, goal: true, plan: Number(SOULFORGE_GREATHELM), tier: 'T0.5' });
  expect(t.chest).toMatchObject({ item: Number(SOULFORGE_CHESTGUARDS), goal: true, plan: Number(SOULFORGE_CHESTGUARDS) });
  expect(t.neck).toMatchObject({ item: 272072, goal: true, plan: null });   // Horde-only Darkspear pendant
  expect(t.trinket1).toMatchObject({ item: 272061, goal: true, plan: null });
  expect(t.offhand).toMatchObject({ goal: true, plan: null });   // Sageblade is one-handed: a shield goal stays
  expect(t.shirt).toBeUndefined();

  await box.locator('#btn-plan-goal').click();
  expect(await page.evaluate(() => state.equipped['c-prot01'].head)).toBe(String(SOULFORGE_FACEGUARD));
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'slots').pop()?.payload)
    .toMatchObject({ char_id: 'c-prot01', slot: 'head', equipped_item: String(SOULFORGE_FACEGUARD) });
  await expect(box).toHaveAttribute('data-same', 'true');
  await expect(box.locator('#btn-plan-goal')).toHaveCount(0);
  await expect(box).toContainText('in the plan');
  await expect(page.locator('[data-goal-diff="head"]')).toHaveCount(0);
  t = await targets(page, 'c-prot01');
  expect(t.head).toMatchObject({ item: SOULFORGE_FACEGUARD, plan: SOULFORGE_FACEGUARD });
  expect(errors).toEqual([]);
});

test('goals: rings fill the pair around the plan; plan still rides finger1 when neither goal matches', async ({ page }) => {
  // Plan has the #2 ring in finger1: it keeps that side, the #1 goes to finger2.
  await openPlanner(page, withMains([slot('c-prot01', 'finger1', String(WATCHER_VIGILANCE)),
    slot('c-prot02', 'finger1', String(TRACKER_VIGILANCE))]));
  await openChar(page, 'c-prot01');
  let t = await targets(page, 'c-prot01');
  expect(t.finger1).toMatchObject({ item: WATCHER_VIGILANCE, plan: WATCHER_VIGILANCE, goal: true });
  expect(t.finger2).toMatchObject({ item: WARDEN_VIGILANCE, plan: null, goal: true });
  await expect(page.locator('[data-goal-diff="finger1"]')).toHaveCount(0);
  await expect(page.locator('[data-goal-diff="finger2"]')).toHaveCount(1);

  // Neither of the top two planned (wow-ce's ask): finger1 still carries its plan pick.
  t = await targets(page, 'c-prot02');
  expect(t.finger1).toMatchObject({ item: WARDEN_VIGILANCE, plan: TRACKER_VIGILANCE, goal: true });
  expect(t.finger2).toMatchObject({ item: WATCHER_VIGILANCE, plan: null });
});

test('goals: faction filters the list; a two-handed goal leaves no off-hand goal', async ({ page }) => {
  const { errors } = await openPlanner(page, withMains());
  await openChar(page, 'c-prot02');   // Human
  let t = await targets(page, 'c-prot02');
  expect(t.neck).toMatchObject({ item: 271917 });     // Seal of the Expedition, Alliance only
  expect(t.trinket1).toMatchObject({ item: 271903 }); // Enriched Seal, Alliance only
  await openSlot(page, 'Neck');
  await expect(page.locator('#slot-goal')).toContainText('Seal of the Expedition');

  t = await targets(page, 'c-ret01');
  expect(t.mainhand).toMatchObject({ item: 250619, goal: true });   // Legionite Glaive, two-handed
  expect(t.offhand).toBeUndefined();
  expect(errors).toEqual([]);
});

test('goals: none for a twink or a Levelling character; a Main with no spec is asked for one', async ({ page }) => {
  await openPlanner(page, withMains([slot('c-lvl01', 'head', SOULFORGE_GREATHELM)]));
  await openChar(page, 'c-nospec');
  await openSlot(page, 'Head');
  await expect(page.locator('#slot-goal')).toContainText('Set a spec in Gear');
  await expect(page.locator('[data-goal-diff]')).toHaveCount(0);
  const nospec = await targets(page, 'c-nospec');
  expect(Object.keys(nospec)).toEqual([]);   // nothing planned, no goals

  await pickCharacter(page, 'c-lvl01');
  await openSlot(page, 'Head');
  await expect(page.locator('#inspector-body')).toBeVisible();
  await expect(page.locator('#slot-goal')).toHaveCount(0);
  const lvl = await targets(page, 'c-lvl01');
  expect(lvl.head).not.toHaveProperty('plan');
  expect(lvl.head).not.toHaveProperty('goal');

  await pickCharacter(page, 'warrior');   // level 19, a Twink
  await openSlot(page, 'Head');
  await expect(page.locator('#slot-goal')).toHaveCount(0);
  const tw = await page.evaluate(() => addonExport().builds.find(b => b.id === 'warrior').targets);
  expect(tw.every(x => !('plan' in x) && !('goal' in x))).toBe(true);
});
