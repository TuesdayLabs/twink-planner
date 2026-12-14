// P-48: Twink or Main per character (characters.mode; null infers from level). P-3: what the game says is worn
// (slots.worn_item, filled by Import from game), shown against the plan in Gear with one click to adopt it.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, writes } from './helpers.mjs';
import { pex, clientIds, warriorExport } from './pex.mjs';

// The newest build update other than the import time, which an import also writes (P-115, its own test).
const lastCharUpdate = async page => (await writes(page)).filter(w => w.table === 'characters' && w.op === 'update' && !('imported_at' in w.payload)).pop()?.payload;

async function openWarriorGear(page, scenario = SCENARIOS.member) {
  const run = await openPlanner(page, scenario);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');   // Friend owns the warrior
  return run;
}

test('mode: a level-19 character reads as a Twink; switching to Main drops our picks and types the level', async ({ page }) => {
  const { errors } = await openWarriorGear(page);
  await page.waitForFunction(() => INV && INV.size > 0);
  await expect(page.locator('#char-mode')).toHaveValue('twink');
  await expect(page.locator('#char-subheader')).toContainText('· Twink');
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
  await expect(page.locator('#inspector-body')).toContainText('Blackened Defias Armor');   // one of our picks

  await page.locator('#char-mode').selectOption('main');
  await expect.poll(() => lastCharUpdate(page)).toMatchObject({ mode: 'main' });
  await expect(page.locator('#char-subheader')).toContainText('· Main');
  await expect(page.locator('#no-picks-60')).toContainText('this is a Main character');
  await expect(page.locator('#btn-level-toggle')).toBeHidden();

  const lvl = page.locator('#char-level-input');
  await expect(lvl).toHaveValue('19');
  await lvl.fill('24');
  await lvl.blur();
  await expect.poll(() => lastCharUpdate(page)).toMatchObject({ level: 24 });
  await expect(page.locator('#char-subheader')).toContainText('Level 24');
  await lvl.fill('99');      // out of range: ignored, the box snaps back
  await lvl.blur();
  await expect(lvl).toHaveValue('24');

  await page.locator('#char-mode').selectOption('twink');
  await expect.poll(() => lastCharUpdate(page)).toMatchObject({ mode: 'twink' });
  await expect(page.locator('#btn-level-toggle')).toBeVisible();
  expect(errors).toEqual([]);
});

test('mode: a saved Main at level 19 plans at 19 with no picks; someone else\'s character is read-only', async ({ page }) => {
  const s = SCENARIOS.member();
  s.tables.characters[1].mode = 'main';
  await openWarriorGear(page, () => s);
  await expect(page.locator('#char-mode')).toHaveValue('main');
  expect(await page.evaluate(() => planLevel('warrior'))).toBe(19);
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
  await expect(page.locator('#no-picks-60')).toBeVisible();

  await pickCharacter(page, 'priest');   // the Owner's, level 18, no mode: a Twink planning at 19
  await expect(page.locator('#char-mode')).toHaveValue('twink');
  await expect(page.locator('#char-mode')).toBeDisabled();
  expect(await page.evaluate(() => planLevel('priest'))).toBe(19);
});

test('worn vs plan: an import records what is worn; Gear marks each slot and adopts one with Undo', async ({ page }) => {
  const { errors } = await openWarriorGear(page);
  const ids = await clientIds(page);
  await expect(page.locator('#btn-worn')).toHaveCount(0);   // nothing imported yet

  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(warriorExport(ids)));
  await page.locator('#import-apply').click();
  await expect(page.locator('#import-overlay')).toBeHidden();

  // One upsert of worn_item for all 19 slots: ids for what we know, the client id for what we don't, '' for empty.
  // Polled: the write is async, and a loaded WebKit run read it before it landed (WoW P-66).
  const wornWrite = async () => (await writes(page)).filter(w => w.table === 'slots' && Array.isArray(w.payload)).pop();
  await expect.poll(wornWrite).toBeTruthy();
  const up = (await wornWrite()).payload;
  expect(up.length).toBe(19);
  const byslot = Object.fromEntries(up.map(r => [r.slot, r.worn_item]));
  expect(byslot).toMatchObject({ chest: 'golemguard_chest', mainhand: 'cruel_barb', finger1: 'first_mate_band', head: '999999', legs: '' });
  // Plan and enchant untouched. This export has no item strings, so no worn enchant is known (null, P-98).
  for (const r of up) expect(Object.keys(r).sort()).toEqual(['char_id', 'slot', 'updated_at', 'worn_enchant', 'worn_item']);
  expect(up.every(r => r.worn_enchant === null)).toBe(true);

  // Main hand matches; the ring counts though it's in the other finger.
  const btn = page.locator('#btn-worn');
  await expect(btn).toContainText(/\d+ of 19 match/);
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  const mark = s => page.locator(`#view-paperdoll button.wow-slot[data-slot="${s}"] [data-worn]`);
  await expect(mark('mainhand')).toHaveAttribute('data-worn', 'same');
  await expect(mark('finger1')).toHaveAttribute('data-worn', 'same');
  await expect(mark('chest')).toHaveAttribute('data-worn', 'diff');
  await expect(mark('head')).toHaveAttribute('data-worn', 'diff');
  await expect(page.locator('#view-paperdoll button.wow-slot[data-slot="chest"]')).toHaveAttribute('aria-label', /wearing Golemguard Chest/);

  // The chest's inspector says what's worn and adopts it in one click.
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
  await expect(page.locator('#slot-worn')).toContainText('Wearing in game: Golemguard Chest');
  await page.locator('#btn-use-worn').click();
  expect(await page.evaluate(() => state.equipped.warrior.chest)).toBe('golemguard_chest');
  await expect(mark('chest')).toHaveAttribute('data-worn', 'same');
  await page.locator('#toast-undo').click();
  expect(await page.evaluate(() => state.equipped.warrior.chest)).toBe('blackened_defias_armor');

  // The unknown head item is described, not offered.
  await page.getByRole('button', { name: /^Head[: (]/ }).click();
  await expect(page.locator('#slot-worn')).toContainText('item 999999 (not in our item data)');
  await expect(page.locator('#btn-use-worn')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('worn vs plan: worn items saved in the database show after a reload; read-only viewers see them too', async ({ page }) => {
  const s = SCENARIOS.member();
  s.tables.slots = [
    { char_id: 'priest', slot: 'chest', equipped_item: null, enchant: null, worn_item: 'blackened_defias_armor' },
  ];
  await openPlanner(page, () => s);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'priest');   // the Owner's: read-only for Friend
  await page.locator('#btn-worn').click();
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
  await expect(page.locator('#slot-worn')).toContainText('Blackened Defias Armor');
  await expect(page.locator('#btn-use-worn')).toHaveCount(0);   // can't edit
});

test('import: a Main takes the game\'s level (ticked); Undo restores it and the worn items', async ({ page }) => {
  const s = SCENARIOS.member();
  s.tables.characters[1].mode = 'main';
  await openWarriorGear(page, () => s);
  const ids = await clientIds(page);
  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(warriorExport(ids, {
    character: { name: 'Brisket', class: 'WARRIOR', className: 'Warrior', raceName: 'Tauren', level: 22 } })));
  await expect(page.locator('#import-level')).toBeChecked();
  await page.locator('#import-apply').click();
  await expect(page.locator('#toast')).toContainText('level set to 22');
  await expect.poll(() => lastCharUpdate(page)).toMatchObject({ level: 22 });

  await page.locator('#toast-undo').click();
  const st = await page.evaluate(() => ({ lvl: state.levels.warrior, worn: state.worn.warrior }));
  expect(st.lvl).toBe(19);
  expect(st.worn).toEqual({});
  await expect.poll(() => lastCharUpdate(page)).toMatchObject({ level: 19 });
});

test('import: a Twink is offered the game\'s level but it is not ticked', async ({ page }) => {
  await openWarriorGear(page);
  const ids = await clientIds(page);
  await page.locator('#btn-import-game').click();
  await page.locator('#import-text').fill(pex(warriorExport(ids, {
    character: { name: 'Brisket', class: 'WARRIOR', className: 'Warrior', raceName: 'Tauren', level: 18 } })));
  await expect(page.locator('#import-level')).not.toBeChecked();
  await page.locator('#import-apply').click();
  expect(await page.evaluate(() => state.levels.warrior)).toBe(19);
});
