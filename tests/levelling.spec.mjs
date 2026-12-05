// P-53: levelling. A Levelling character below 60 gets "Best gear at level N, and what's coming" in Gear: per
// slot the top items it can wear now (spec ranking) and the best upgrade unlocking in the next 5 levels. Levelling
// is the third mode (characters.mode, 2026-12-05); a Main plans for 60 and doesn't get the panel. A Main also sees
// our picks' client copies in the slot list (equipped under the pick's key). Relics are gated by subtype.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, writes } from './helpers.mjs';

const atLevel = (level, mode, who = 1) => () => {
  const s = SCENARIOS.member();
  Object.assign(s.tables.characters[who], { mode, level });
  return s;
};
const mainAt = (level, who = 1) => atLevel(level, 'main', who);
const levellingAt = (level, who = 1) => atLevel(level, 'levelling', who);

async function openGear(page, scenario, id = 'warrior') {
  const run = await openPlanner(page, scenario);
  await page.waitForFunction(() => INV && INV.size > 1000);
  await openView(page, 'paperdoll');
  await pickCharacter(page, id);
  return run;
}

test('levelling: a level-12 Levelling character sees the best per slot now and what unlocks by 17, and plans one', async ({ page }) => {
  const { errors } = await openGear(page, levellingAt(12));
  const panel = page.locator('#levelling');
  await expect(panel.locator('summary')).toHaveText("Best gear at level 12, and what's coming");
  await panel.locator('summary').click();
  await expect(panel.locator('[data-level-slot]')).toHaveCount(17);   // every slot but shirt and tabard
  await expect(panel).toContainText('rough stat weights');

  // Every "now" item is wearable at 12; every "coming" item isn't yet, unlocks by 17 and outscores the best now.
  const check = await page.evaluate(() => levellingRows('warrior').map(r => ({
    slot: r.slot,
    nowOk: r.now.every(it => canWear(it, 'warrior', r.slot, 12) && reachableFor(it, 'warrior', 12)),
    ranked: r.now.every((it, i) => i === 0 || rankScore(r.now[i - 1], 'warrior') >= rankScore(it, 'warrior')),
    coming: r.coming && { at: r.coming.at, notYet: !canWear(r.coming.item, 'warrior', r.slot, 12) || !reachableFor(r.coming.item, 'warrior', 12),
      beats: !r.now[0] || rankScore(r.coming.item, 'warrior') > rankScore(r.now[0], 'warrior') },
  })));
  for (const r of check) {
    expect(r.nowOk, r.slot).toBe(true);
    expect(r.ranked, r.slot).toBe(true);
    if (r.coming) {
      expect(r.coming.at, r.slot).toBeGreaterThan(12);
      expect(r.coming.at, r.slot).toBeLessThanOrEqual(17);
      expect(r.coming.notYet && r.coming.beats, r.slot).toBe(true);
    }
  }
  expect(check.some(r => r.coming)).toBe(true);

  // Rings: the second slot doesn't repeat a unique first ring.
  const rings = await page.evaluate(() => { const r = levellingRows('warrior'); const f = s => r.find(x => x.slot === s).now[0]; return [f('finger1'), f('finger2')].map(it => it && { id: it.id, unique: it.unique }); });
  if (rings[0] && rings[1] && rings[0].unique) expect(rings[1].id).not.toBe(rings[0].id);

  // Plan the best feet item: it becomes the plan and the row says so. The slot is emptied first, because the
  // fixture's plan may already hold the best one (Nat Pagle's boots since A10 widened, P-56).
  await page.evaluate(() => { state.equipped.warrior.feet = ''; renderAll(); });
  const feet = panel.locator('[data-level-slot="feet"]');
  const best = await feet.locator('[data-best]').getAttribute('data-best');
  await feet.locator('[data-level-plan]').click();
  expect(await page.evaluate(id => state.equipped.warrior.feet === itemKey(INV.get(id)), best)).toBe(true);
  await expect(page.locator('#levelling [data-level-slot="feet"] [data-in-plan]')).toBeVisible();
  await expect(page.locator('#levelling')).toHaveAttribute('open', '');   // stays open across the re-render
  expect(errors).toEqual([]);
});

test('levelling: not for a twink or a Main (a level-60 Main: tier.spec); read-only on someone else\'s', async ({ page }) => {
  await openGear(page, () => SCENARIOS.member());
  await expect(page.locator('#gear-charbar')).toBeVisible();
  await expect(page.locator('#levelling')).toHaveCount(0);   // the level-19 warrior is a Twink

  await openGear(page, mainAt(30));   // a Main plans for 60: no levelling panel
  await expect(page.locator('#gear-charbar')).toBeVisible();
  await expect(page.locator('#levelling')).toHaveCount(0);

  await openGear(page, levellingAt(30, 0), 'priest');   // the Owner's priest Levelling at 30: read-only for Friend
  await page.locator('#levelling summary').click();
  await expect(page.locator('#levelling [data-level-slot]').first()).toBeVisible();
  await expect(page.locator('#levelling [data-level-plan]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => INV60)).not.toBe('idle');   // 30 + 5 reaches past 19
});

test('mode: switching to Levelling saves it, types the level, shows the panel and exports "levelling"', async ({ page }) => {
  const { errors } = await openGear(page, mainAt(14));
  await expect(page.locator('#char-mode')).toHaveValue('main');
  await expect(page.locator('#levelling')).toHaveCount(0);
  await page.locator('#char-mode').selectOption('levelling');
  await expect.poll(async () => (await writes(page)).filter(w => w.table === 'characters' && w.op === 'update').pop()?.payload)
    .toMatchObject({ mode: 'levelling' });
  await expect(page.locator('#char-subheader')).toContainText('· Levelling');
  await expect(page.locator('#char-level-input')).toBeVisible();   // types its level like a Main
  await expect(page.locator('#levelling summary')).toHaveText("Best gear at level 14, and what's coming");
  await expect(page.locator('#no-picks-60')).toContainText('this is a Levelling character');
  expect(await page.evaluate(() => addonExport().builds.find(b => b.id === 'warrior').mode)).toBe('levelling');
  await page.locator('#char-mode').selectOption('twink');   // back to a Twink: planning at 19 again, no panel
  await expect(page.locator('#levelling')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a Main sees our picks\' items in the slot list and equips them under the pick\'s key', async ({ page }) => {
  await openGear(page, mainAt(19));
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
  await page.locator('#slot-q').fill('Blackened Defias');
  const row = page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: 'Blackened Defias Armor' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('EQUIPPED');   // the fixture's plan already has it, stored as the pick key
  await page.evaluate(() => { state.equipped.warrior.chest = ''; renderAll(); });
  await row.click();
  expect(await page.evaluate(() => state.equipped.warrior.chest)).toBe('blackened_defias_armor');
});

test('relics are gated by subtype: a Libram only for a paladin', async ({ page }) => {
  await openGear(page, () => SCENARIOS.member());
  const r = await page.evaluate(() => {
    const lib = [...INV.values()].find(it => it.inv === 'relic' && it.armorType === 'Libram');
    const fake = { ...lib, usable: { paladin: 1, shaman: 1, druid: 1, warrior: 1 } };   // as if client data let anyone
    CHARACTERS.tmpPal = { ...CHARACTERS.warrior, class: 'paladin' };
    const out = { warrior: canWear(fake, 'warrior', 'ranged', 60), paladin: canWear(fake, 'tmpPal', 'ranged', 60) };
    delete CHARACTERS.tmpPal;
    return out;
  });
  expect(r).toEqual({ warrior: false, paladin: true });
});
