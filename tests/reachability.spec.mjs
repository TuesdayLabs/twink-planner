// WoW P-101: the page's hand-written parts (retired picks, default plans, dungeon cards) checked against the
// game's own item data, so a stale draft can't silently hide an item a 19 can get (Seal of Sylvanas, P-96) or
// seed one it can't wear (Silverlaine's Family Seal, Gaze Dreamer Pants, Dark Ritual Leggings; P-94, P-96).
// items.json holds only items with required level 19 or less; the quest-level side (QuestieDB, local only) is
// build-inventory.py's P-101 line.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS } from './helpers.mjs';

// A retired pick whose client item a 19 could still wear needs a reason client data can't show.
const RETIRED_EXCEPTIONS = {
  furbolg_medicine_pouch: 'no required level, but item level 52 and Timbermaw Honored (Felwood, 48+)',
};
// Random-suffix items: client data holds the base item ("Scouting Gloves"), not each "of Stamina" roll.
// Checked instead: the base item exists in client data and a 19 can wear it.
const SUFFIX_PICKS = {
  scouting_gloves_stam: 'Scouting Gloves',   // 6586, BoE with random suffixes; this pick is the "of Stamina" roll
};

test('every retired pick is out of a 19\'s reach by client data, or has a written reason (WoW P-101)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  const bad = await page.evaluate(exceptions => {
    const out = [];
    for (const [key, d] of Object.entries(RETIRED_DRAFTS)) {
      if (!d) { out.push(`${key}: no draft entry`); continue; }
      if (exceptions[key]) continue;
      const hits = [...INV.values()].filter(g => g.name === d.name && g.reqLevel <= 19);
      if (hits.length) out.push(`${key}: client item ${hits[0].genId} requires ${hits[0].reqLevel}, so a 19 can wear it`);
    }
    return out;
  }, RETIRED_EXCEPTIONS);
  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});

test('every default twink pick is a client item a 19 can wear and reach (WoW P-101)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  const bad = await page.evaluate(suffix => {
    const out = [];
    for (const [cid, plan] of Object.entries(DEFAULT_EQUIPPED)) {
      for (const [slot, key] of Object.entries(plan)) {
        if (!key) continue;
        const it = getItem(key);
        if (!it) { out.push(`${cid}.${slot}: ${key} is not an item (retired or missing)`); continue; }
        if (suffix[key]) {
          if (![...INV.values()].some(g => g.name === suffix[key] && g.reqLevel <= 19)) out.push(`${cid}.${slot}: base item ${suffix[key]} not in client data at 19`);
          continue;
        }
        if (it.unverified) { out.push(`${cid}.${slot}: ${key} has no client match, so its stats are unchecked`); continue; }
        if ((it.reqLevel || 0) > 19) out.push(`${cid}.${slot}: ${it.name} requires ${it.reqLevel}`);
        else if (!reachableFor(it, cid, 19)) out.push(`${cid}.${slot}: ${it.name} is out of reach (${it.unreachable})`);
        else if (!canWear(it, cid, slot, 19)) out.push(`${cid}.${slot}: ${it.name} can't be worn in ${slot}`);
      }
    }
    return out;
  }, SUFFIX_PICKS);
  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});

// WoW P-105: every live pick, not only those in a default plan or a dungeon card. Spellbinder's Hood and Thick
// Bronze Necklace sat in the pick table as "AH / World Drop" for weeks with no client item behind them.
// A pick allowed to break a rule needs a written reason here.
const PICK_EXCEPTIONS = {};
test('every live pick is a client item a 19 can wear and reach (WoW P-105)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await page.waitForFunction(() => INV && INV.size > 1000);   // a slow machine got here before the item data
  const bad = await page.evaluate(([suffix, exceptions]) => {
    const out = [];
    for (const [key, it] of Object.entries(ITEMS)) {
      if (exceptions[key]) continue;
      if (suffix[key]) {
        if (![...INV.values()].some(g => g.name === suffix[key] && g.reqLevel <= 19)) out.push(`${key}: base item ${suffix[key]} not in client data at 19`);
        continue;
      }
      if (it.unverified) { out.push(`${key}: "${it.name}" has no client item in slot ${it.slot}`); continue; }
      if ((it.reqLevel || 0) > 19) { out.push(`${key}: ${it.name} requires ${it.reqLevel}`); continue; }
      const g = INV.get(String(it.genId));
      if (g && g.unreachable) out.push(`${key}: ${it.name}'s client item is out of reach (${g.unreachable}) and no source lifts it`);
      if (it.usable && !Object.values(it.usable).some(from => from != null && from <= 19)) out.push(`${key}: ${it.name}: no class can wear it at 19`);
    }
    return out;
  }, [SUFFIX_PICKS, PICK_EXCEPTIONS]);
  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});

test('every dungeon-card item is a client item a 19 can wear (WoW P-101)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  const bad = await page.evaluate(() => {
    const out = [];
    for (const d of Object.values(DUNGEONS)) {
      for (const b of d.bosses) {
        if (!b.items.length) out.push(`${d.id} / ${b.name}: empty row`);
        for (const key of b.items) {
          const it = getItem(key);
          if (!it) out.push(`${d.id} / ${b.name}: ${key} is not an item (retired or missing)`);
          else if (it.unverified) out.push(`${d.id} / ${b.name}: ${key} has no client match`);
          else if ((it.reqLevel || 0) > 19) out.push(`${d.id} / ${b.name}: ${it.name} requires ${it.reqLevel}`);
        }
      }
    }
    return out;
  });
  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});

test('an Alliance quest reward is out of a Horde character\'s reach, and the other way round (WoW P-103)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.admin);
  await page.waitForFunction(() => INV && INV.size > 1000);
  const reach = () => page.evaluate(() => ({
    sealOfWrynn: reachableFor(INV.get('2933'), 'warrior'),         // Alliance quest reward, BoP
    sealOfSylvanas: reachableFor(INV.get('6414'), 'warrior'),      // Horde quest reward, BoP
  }));
  // The warrior is a Tauren.
  expect(await reach()).toEqual({ sealOfWrynn: false, sealOfSylvanas: true });
  await page.evaluate(() => { CHARACTERS.warrior.race = 'human'; });
  expect(await reach()).toEqual({ sealOfWrynn: true, sealOfSylvanas: false });
  await page.evaluate(() => { CHARACTERS.warrior.race = null; });
  expect(await reach()).toEqual({ sealOfWrynn: true, sealOfSylvanas: true });
  // The slot picker, for the Tauren: the Horde ring is offered, the Alliance one isn't.
  await page.evaluate(() => { CHARACTERS.warrior.race = 'tauren'; });
  await page.locator('#tab-paperdoll').click();
  await page.locator('#char-switcher').click();
  await page.locator('#btn-char-warrior').click();
  await page.getByRole('button', { name: /^Finger 1[: (]/ }).click();
  const list = page.locator('#slot-all-list');
  // Seal of Sylvanas is one of our picks, so a 19 sees it above this list: two plain client rings instead.
  await page.locator('#slot-q').fill('Harpy Claw Ring');        // Horde quest reward
  await expect(list).toContainText('Harpy Claw Ring');
  await page.locator('#slot-q').fill('Ring of Pure Silver');    // Alliance quest reward (Raene's Cleansing)
  await expect(list).toContainText('No items match');
  expect(errors).toEqual([]);
});
