// P-47: Import from game. The page reads the PlannerExport addon's /pexport string (WoW repo
// addons/PlannerExport/Codec.lua: PEX1:<adler32 hex>:<base64 JSON>), marks found gear acquired, and puts worn
// items into the plan only for ticked slots. The strings here are built the same way the addon builds them.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, writes } from './helpers.mjs';
import { pex, KEYS, clientIds, warriorExport } from './pex.mjs';

async function openWarriorGear(page) {
  const run = await openPlanner(page, SCENARIOS.member);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');   // Friend owns the warrior
  return run;
}

test('import: found gear is marked acquired; worn items go into the plan only for ticked slots', async ({ page }) => {
  const { errors } = await openWarriorGear(page);
  const ids = await clientIds(page);
  await page.evaluate(() => { state.equipped.warrior.trinket1 = ''; });
  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(warriorExport(ids)));   // checked as it lands: no Check button

  const result = page.locator('#import-result');
  await expect(result).toContainText('Level 19 Tauren Warrior');
  await expect(result).toContainText('6 new');   // 4 worn that we know + 1 bag + 1 character bank; not the account bank
  await expect(result).not.toContainText('Direhammer');
  await expect(result).toContainText('item 999999 (not in our item data)');
  await expect(result).not.toContainText('<b>');   // game text never rendered as HTML
  await expect(result).toContainText('2 slots already match');   // main hand, and the ring in the other finger

  const slot = s => result.locator(`[data-testid="import-slot"][data-slot="${s}"] input`);
  await expect(slot('trinket1')).toBeChecked();      // empty plan slot: ticked
  await expect(slot('chest')).not.toBeChecked();     // the plan has another chest: left alone unless ticked
  await expect(slot('head')).toBeDisabled();

  await page.locator('#import-apply').click();
  await expect(page.locator('#import-overlay')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('6 items marked acquired, 1 slot set from worn gear');

  const st = await page.evaluate(() => ({ eq: state.equipped.warrior, owned: state.ownedByChar.warrior }));
  expect(st.eq.trinket1).toBe('insignia_horde');
  expect(st.eq.chest).toBe('blackened_defias_armor');
  for (const k of ['golemguard_chest', 'cruel_barb', 'first_mate_band', 'insignia_horde', 'blackened_defias_armor', 'cultists_armguards']) expect(st.owned[k], k).toBe(true);
  expect(st.owned.direhammer_leggings).toBeFalsy();

  const w = await writes(page);
  expect(w.filter(x => x.table === 'owned' && x.op === 'upsert').length).toBe(6);
  expect(w.find(x => x.table === 'slots' && x.payload.slot === 'trinket1')?.payload.equipped_item).toBe('insignia_horde');
  expect(w.some(x => x.table === 'slots' && x.payload.slot === 'chest')).toBe(false);
  expect(errors).toEqual([]);
});

test('import: ticking a slot replaces the pick; Undo puts everything back', async ({ page }) => {
  await openWarriorGear(page);
  const ids = await clientIds(page);
  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(warriorExport(ids)));
  await page.locator('[data-testid="import-slot"][data-slot="chest"] input').check();
  await page.locator('#import-apply').click();
  expect(await page.evaluate(() => state.equipped.warrior.chest)).toBe('golemguard_chest');

  await page.locator('#toast-undo').click();
  const st = await page.evaluate(() => ({ chest: state.equipped.warrior.chest, owned: state.ownedByChar.warrior }));
  expect(st.chest).toBe('blackened_defias_armor');
  expect(Object.values(st.owned).filter(Boolean)).toEqual([]);
});

test('import: a damaged string, a wrong class and junk are refused with a reason', async ({ page }) => {
  await openWarriorGear(page);
  const ids = await clientIds(page);
  await page.locator('#btn-import-game').click();
  const text = page.locator('#import-text'), err = page.getByTestId('import-error');

  await text.fill('hello');
  await expect(err).toContainText("isn't a /pexport string");

  const good = pex(warriorExport(ids));
  await text.fill(good.slice(0, -8));   // cut short, as a partial copy would be
  await expect(err).toContainText(/incomplete|damaged/);

  await text.fill(pex(warriorExport(ids, { character: { name: 'Tuesday', class: 'PRIEST', className: 'Priest', raceName: 'Troll', level: 19 } })));
  await expect(err).toContainText('from a Priest');
  await expect(page.locator('#import-apply')).toHaveCount(0);

  await text.fill(pex({ schema: 'something-else/9' }));
  await expect(err).toContainText('different PlannerExport version');

  await text.fill('');   // emptying the box clears the message
  await expect(err).toHaveCount(0);
  expect((await writes(page)).filter(x => x.table === 'owned' || x.table === 'slots')).toEqual([]);
});

test('import: Paste from clipboard fills the box and checks it in one click; a blocked clipboard says Ctrl+V', async ({ page }) => {
  await openWarriorGear(page);
  const ids = await clientIds(page);
  const good = pex(warriorExport(ids));
  await page.evaluate(s => { navigator.clipboard.readText = async () => s; }, good);
  await page.locator('#btn-import-game').click();
  await expect(page.locator('#import-check')).toHaveCount(0);
  await page.locator('#import-paste').click();
  await expect(page.locator('#import-text')).toHaveValue(good);
  await expect(page.locator('#import-result')).toContainText('Level 19 Tauren Warrior');
  await expect(page.locator('#import-apply')).toBeVisible();

  await page.locator('#import-text').fill('');
  await page.evaluate(() => { navigator.clipboard.readText = async () => { throw new DOMException('denied', 'NotAllowedError'); }; });
  await page.locator('#import-paste').click();
  await expect(page.getByTestId('import-error')).toContainText('press Ctrl+V');
  await expect(page.locator('#import-text')).toBeFocused();
});

test('Gear: the slot key explains the acquired badge and the enchant dot; the Acquired box puts the badge on', async ({ page }) => {
  await openWarriorGear(page);
  const key = page.getByTestId('slot-legend');
  await expect(key).toContainText('Acquired');
  await expect(key).toContainText('Enchant planned');
  await expect(key).toContainText('Enchant applied');
  const chest = page.locator('button.wow-slot[data-slot="chest"]');
  await chest.click();
  const box = page.locator('#inspector-obtained-wrap');
  await expect(box).toContainText('Acquired');
  await expect(box).not.toContainText('Looted');
  await expect(chest.locator('.obtained-pip')).toHaveCount(0);
  await box.locator('input').check();
  await expect(chest.locator('.obtained-pip')).toBeVisible();
});

test("a client item that is one of our picks resolves to the pick's key (itemKey)", async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await page.waitForFunction(() => INV && INV.size > 0);
  // Was keyed by the id's string and looked up by its number, so every client copy missed its pick (2026-12-05).
  const keys = await page.evaluate(names => names.map(k => itemKey(INV.get(String(ITEMS[k].genId)))), KEYS);
  expect(keys).toEqual(KEYS);
});

test("import: no button on someone else's character", async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'priest');   // the Owner's
  await expect(page.locator('#access-badge')).toHaveText('Read-only');
  await expect(page.locator('#btn-import-game')).toHaveCount(0);
});
