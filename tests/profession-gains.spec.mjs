// Professions at a glance (WoW P-75, 2026-12-07): a "What would a profession add?" panel in Gear lists, per
// primary profession, the slots where its best reachable profession-only piece beats the plan by the ranking
// weights; item stats show the recipe (reagents, tools, the Plans item); and the build's professions are saved
// in characters.professions, so everyone viewing a build sees them, with a one-time move of a device-only choice.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter, writes, OWNER } from './helpers.mjs';

// Friend's Tauren warrior as Protection, the admin a co-editor; the database has the professions column.
const withColumn = (warriorProfs = null, editor = true) => () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  Object.assign(s.tables.characters[1], { class: 'warrior', race: 'tauren', spec: 'protection', professions: warriorProfs });
  s.tables.characters[0].professions = null;
  s.tables.build_editors = editor ? [{ char_id: 'warrior', user_id: OWNER }] : [];
  return s;
};
const ready = page => page.waitForFunction(() => INV && INV.size > 1000 && SPECS && RECIPE_BY_ITEM && RECIPE_BY_ITEM.size > 100);
const profWrites = async page => (await writes(page)).filter(w => w.table === 'characters' && w.op === 'update' && 'professions' in (w.payload || {}));

async function openWarrior(page, scenario) {
  await openPlanner(page, scenario);
  await ready(page);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'warrior');
}

test('the panel shows what Blacksmithing adds for Protection without setting it, and opens the slot', async ({ page }) => {
  await openWarrior(page, withColumn());
  const panel = page.locator('#prof-gains');
  await expect(panel.locator('summary')).toContainText('Blacksmithing');
  await panel.locator('summary').click();
  const bs = panel.locator('[data-prof-gain="Blacksmithing"]');
  // Guard's Chain Shirt beats the planned Blackened Defias Armor (the P-74 case); Guard's Boots beat Nat Pagle's.
  const chest = bs.locator('[data-gain-slot="chest"]');
  await expect(chest).toContainText("Guard's Chain Shirt");
  await expect(chest).toContainText(/\+\d+%/);
  await expect(bs.locator('[data-gain-slot="feet"]')).toContainText("Guard's Boots");
  // The same gain the slot list's verdict shows once Blacksmithing is set.
  const pct = (await chest.textContent()).match(/\+(\d+)%/)[1];
  await chest.click();
  await expect(page.locator('#inspector-title')).toContainText('Chest');
  await page.locator('#char-prof1').selectOption('Blacksmithing');
  await page.locator('#slot-q').fill("Guard's Chain Shirt");
  await expect(page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: "Guard's Chain Shirt" }).locator('[data-verdict]')).toHaveText(`Upgrade +${pct}%`);
  // Planning it removes the chest from Blacksmithing's line: nothing beats the plan there now.
  await page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: "Guard's Chain Shirt" }).click();
  await expect(panel).toHaveAttribute('open', '');
  await expect(bs.locator('[data-gain-slot="chest"]')).toHaveCount(0);
  // Professions with no gear over the plan are named once, not listed.
  await expect(panel.locator('[data-prof-none]')).toContainText('Herbalism');
});

test('the panel keeps to the level\'s skill cap (150 at 19)', async ({ page }) => {
  await openWarrior(page, withColumn());
  const r = await page.evaluate(() => {
    const cap = profCap(planLevel('warrior'));
    const shown = Object.values(profBest('warrior')).flatMap(bySlot => Object.values(bySlot).flat()).map(x => profNeed(x.it).rank);
    // Gear above the cap that the warrior could otherwise wear exists, so the check means something.
    const over = [...INV.values()].filter(it => { const n = profNeed(it); return n && n.rank > cap && QUALITY_RANK[it.quality] >= 1
      && reachableFor(it, 'warrior') && Object.keys(SLOTS).some(s => fitsSlot(it, s) && canWear(it, 'warrior', s)); }).length;
    return { cap, maxShown: Math.max(...shown), over };
  });
  expect(r.cap).toBe(150);
  expect(r.over).toBeGreaterThan(0);
  expect(r.maxShown).toBeLessThanOrEqual(150);
});

test('item stats show the recipe: reagents, tools and the Plans item with where it drops (P-78)', async ({ page }) => {
  await openWarrior(page, withColumn(['Blacksmithing']));
  await page.getByRole('button', { name: /^Chest[: (]/ }).click();
  await page.locator('#slot-q').fill("Guard's Chain Shirt");
  await page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: "Guard's Chain Shirt" }).locator('[aria-expanded]').click();
  const rec = page.locator('[data-recipe]').first();
  await expect(page.locator('[data-made-by]').first()).toContainText('Made by Blacksmithing (yellow at 85)');
  await expect(rec.locator('[data-reagents]')).toHaveText('Reagents: 4 Bronze Bar, 2 Rough Grinding Stone, 2 Shadowgem');
  await expect(rec.locator('[data-tools]')).toHaveText('Tools: Blacksmith Hammer');
  // Two corroborated drop facts (ForeverDungeonJournal x QuestieDB, same npc), grouped by dungeon.
  await expect(rec.locator('[data-taught-by]')).toContainText(
    "Plans: Guard's Chain Shirt (drops in The Deadmines: Gilnid; Shadowfang Keep: Fel Steed / Shadow Charger, two fan sources agree)");
  // A Plans item with no fact still says so (Guard's Gloves: the two fan addons disagree, so no fact).
  const none = await page.evaluate(() => recipeLines(RECIPE_BY_ITEM.get(Number([...INV.values()].find(it => it.name === "Guard's Gloves").id))[0]));
  expect(none).toContain('Plans: Guard&#39;s Gloves <span data-taught-source>(where it drops or is sold isn&#39;t in our data yet)');
});

test('professions come from the build: shown to a read-only viewer, disabled for them', async ({ page }) => {
  await openWarrior(page, withColumn(['Blacksmithing', 'Engineering'], false));
  await expect(page.locator('#char-prof1')).toHaveValue('Blacksmithing');
  await expect(page.locator('#char-prof2')).toHaveValue('Engineering');
  await expect(page.locator('#char-prof1')).toBeDisabled();
  await expect(page.locator('#prof-gains [data-prof-gain="Blacksmithing"] .chip')).toHaveText('yours');
});

test('an editor\'s change is written to the build; None clears it to null', async ({ page }) => {
  await openWarrior(page, withColumn(['Blacksmithing', 'Engineering']));
  await page.locator('#char-prof2').selectOption('Mining');
  await expect.poll(async () => (await profWrites(page)).at(-1)).toMatchObject({ payload: { professions: ['Blacksmithing', 'Mining'] }, filters: [['id', 'warrior']] });
  await page.locator('#char-prof1').selectOption('');
  await page.locator('#char-prof2').selectOption('');
  await expect.poll(async () => (await profWrites(page)).at(-1)?.payload.professions).toBeNull();
});

test('first load with the column: a device-only choice moves into a build you edit, and is dropped for others', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('twink_planner_prefs_v1', JSON.stringify({ profs: { priest: ['Tailoring', null], warrior: ['Mining', null] } }));
      sessionStorage.setItem('seeded', '1');
    }
  });
  await openPlanner(page, withColumn(null, false));   // the admin owns the priest, not the warrior
  await ready(page);
  await expect.poll(async () => (await profWrites(page)).map(w => [w.filters[0][1], w.payload.professions]))
    .toEqual([['priest', ['Tailoring']]]);
  expect(await page.evaluate(() => profsByChar.warrior)).toBeUndefined();
  // This device no longer keeps its own copy.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('twink_planner_prefs_v1')));
  expect(saved.profsMigrated).toBe(true);
  expect(saved.profs).toBeUndefined();
});
