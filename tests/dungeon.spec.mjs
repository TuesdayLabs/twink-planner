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
  // Shadowfang Keep: method.gg alone lists these bosses' drops, so they have no checked drop (WoW P-72).
  // Blackfathom Deeps: no boss drop a 19 can wear. Ruins of Lordaeron: client names fan sources don't use.
  for (const [pill, gap] of [[/Shadowfang/, ['Odo the Blindwatcher', 'Fenrus the Devourer']], [/Blackfathom/, ['Ghamoo-ra', "Aku'mai"]],
                             [/Ruins of Lordaeron/, ['The Butcher', 'Lordaeron Captain']]]) {
    await page.locator('#dungeon-pills').getByRole('button', { name: pill }).click();
    const side = page.getByTestId('boss-drops');
    await expect(side).toContainText('Known boss drops');
    await expect(side).toContainText('Not a full loot table');
    await expect(content).not.toContainText(/\bAll boss drops\b/);
    for (const boss of gap) await expect(side.getByTestId('bosses-no-drops')).toContainText(boss);
  }
  await expect(page.getByTestId('bosses-no-drops')).not.toContainText('Witherfang');   // a checked card names it

  // The Deadmines: method.gg and ForeverDungeonJournal agree on a drop for every boss, so no gap line.
  await page.locator('#dungeon-pills').getByRole('button', { name: /Deadmines/ }).click();
  const side = page.getByTestId('boss-drops');
  await expect(side).toContainText('Known boss drops');
  await expect(page.getByTestId('bosses-no-drops')).toHaveCount(0);
  // The owner's report: the warrior's Dull Sawblade shows, under its boss.
  await expect(side.getByTestId('sourced-card').filter({ hasText: "Sneed's Shredder" })).toContainText('Dull Sawblade');
  await expect(side.getByTestId('sourced-card').filter({ hasText: 'Captain Greenskin' })).toContainText('Blackened Defias Belt');
  await expect(side.getByTestId('sourced-card').filter({ hasText: 'Miner Johnson' })).toContainText('Gold-plated Buckler');
  await expect(side.getByRole('button', { name: 'Pick: Dull Sawblade' })).toBeVisible();

  // Hall of Thanes: the game's data calls the second boss Infurnus, the fan sources Magmatus (WoW P-73).
  await page.locator('#dungeon-pills').getByRole('button', { name: /Hall of Thanes/ }).click();
  await expect(side.getByTestId('sourced-card').filter({ hasText: "Magmatus (checked source; the game's data says Infurnus)" })).toContainText('Flamefist Grips');
  await expect(page.getByTestId('bosses-no-drops')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a local fan drop list loads on this device only, is labelled, and the gap line ignores it (WoW P-72 A)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Shadowfang/ }).click();
  const side = page.getByTestId('boss-drops');
  await expect(side.getByTestId('local-drops-load')).toHaveCount(0);   // hidden without ?local

  await page.goto('/?local');
  await page.locator('#login-overlay').waitFor({ state: 'hidden' });
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Shadowfang/ }).click();
  const list = {
    fdj: '3.0.1', read: '2026-12-06', dungeons: {
      'Shadowfang Keep': [
        // Invented rows (real SFK trash items a warrior can wear at 19, under made-up bosses).
        { boss: 'Fenrus the Devourer', items: [{ id: 1483, log_pct: 12.5 }] },
        { boss: '<img src=x onerror="window.__xss=1">', items: [{ id: 1318 }, { id: 'nope' }] },
      ],
    },
  };
  await side.locator('input[type=file]').setInputFiles({ name: 'local-drops.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(list)) });
  await expect(page.locator('#toast')).toContainText('this device only');
  const fenrus = side.getByTestId('local-card').filter({ hasText: 'Fenrus the Devourer (fan data, this device)' });
  await expect(fenrus).toContainText('Face Smasher');
  await expect(fenrus).toContainText('12.5% in a loot log');
  await expect(side.getByTestId('local-card').filter({ hasText: '<img src=x' })).toHaveCount(1);   // shown as text
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(side.getByTestId('local-drops-note')).toContainText('never uploaded');
  // Fan data isn't checked: Fenrus stays in the "no drops recorded" line.
  await expect(side.getByTestId('bosses-no-drops')).toContainText('Fenrus the Devourer');

  // Kept on this device: a plain reload still shows it, and Forget removes it.
  await page.goto('/');
  await page.locator('#login-overlay').waitFor({ state: 'hidden' });
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Shadowfang/ }).click();
  await expect(side.getByTestId('local-card')).toHaveCount(2);
  await side.getByRole('button', { name: 'Forget it' }).click();
  await expect(side.getByTestId('local-card')).toHaveCount(0);
  await expect(side.getByTestId('local-drops-load')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('one reward per quest: a second Blackfathom Villainy reward cannot be picked anywhere (owner 2026-12-07, WoW P-73)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await pickCharacter(page, 'warrior');   // the warrior's wrist pick is Cultist's Armguards, a Blackfathom Villainy reward
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Blackfathom/ }).click();
  const side = page.getByTestId('boss-drops');
  const blocked = side.getByRole('button', { name: /^Not available: Dark Ritual Leggings/ });
  await expect(blocked).toBeDisabled();
  await expect(side).toContainText("One reward per character from Blackfathom Villainy: Cultist's Armguards is planned");

  // Every control goes through equipItem: it refuses, says why, and writes nothing.
  const before = (await writes(page)).length;
  expect(await page.evaluate(() => equipItem('legs', 'dark_ritual_leggings'))).toBe(false);
  await expect(page.locator('#toast')).toContainText("Cultist's Armguards is planned (Wrist). Remove it to pick Dark Ritual Leggings.");
  expect((await writes(page)).length).toBe(before);

  // The Gear slot list greys it out too.
  await openView(page, 'paperdoll');
  await page.evaluate(() => selectSlot('legs'));
  await expect(page.locator('[data-quest-taken]').filter({ hasText: 'Dark Ritual Leggings' }).first()).toContainText('One reward per character');

  // With the armguards out of the plan, the leggings can be picked.
  await page.evaluate(() => equipItem('wrist', ''));
  await openView(page, 'dungeon');
  await side.getByRole('button', { name: 'Pick: Dark Ritual Leggings' }).click();
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'slots' && w.payload.slot === 'legs')?.payload.equipped_item)
    .toBe('dark_ritual_leggings');
  await expect(side.getByRole('button', { name: /^Not available: Cultist's Armguards/ })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('a plan saved with two rewards from one quest is flagged on the dungeon page', async ({ page }) => {
  const both = () => {
    const s = SCENARIOS.member();
    s.tables.slots = [{ char_id: 'warrior', slot: 'legs', equipped_item: 'dark_ritual_leggings', enchant: '' }];
    return s;
  };
  await openPlanner(page, both);
  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Blackfathom/ }).click();
  const clash = page.getByTestId('dungeon-picks').getByTestId('quest-clash');
  await expect(clash).toHaveCount(2);
  await expect(clash.first()).toContainText('Only one of these: Blackfathom Villainy');
});

test('Blackfathom Villainy: all four rewards on the card, Arctic Buckler sourced and pickable, no leather legs for the priest (WoW P-94)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  const facts = await page.evaluate(() => {
    const key = itemKey(getItem('7002')), b = getItem(key), g = getItem('gravestone_scepter');
    return {
      key, obtainable: reachableFor(b, 'warrior', 19), source: b.sourceDetail, xp: b.xpRisk,
      card: DUNGEONS.bfd.bosses[0].items, priestLegs: DEFAULT_EQUIPPED.priest.legs,
      priestWearsLeggings: canWear(getItem('dark_ritual_leggings'), 'priest', 'legs', 19),
      scepterHeal: g.stats.heal || 0, scepterSp: g.stats.sp || 0,
      gaze: !!ITEMS.gaze_dreamer_pants, alias: bossNameMatch('Geilhast', 'Gelihast'),
    };
  });
  expect(facts.key).toBe('arctic_buckler');   // client item 7002 resolves to the pick, not a bare client item
  expect(facts.obtainable).toBe(true);             // A10 no longer hides it from a level-19 warrior
  expect(facts.source).toContain('Blackfathom Villainy');
  expect(facts.xp).toBe('high');
  expect(facts.card).toEqual(['gravestone_scepter', 'arctic_buckler', 'dark_ritual_leggings', 'cultists_armguards']);
  expect(facts.priestLegs).not.toBe('dark_ritual_leggings');
  expect(facts.priestWearsLeggings).toBe(false);   // Leather in client data
  expect(facts.scepterHeal).toBe(0);               // tooltip: +3 Spirit, +6 Shadow damage only
  expect(facts.scepterSp).toBe(0);
  expect(facts.gaze).toBe(false);                  // requires level 23: retired
  expect(facts.alias).toBe(true);

  // On the page: the warrior sees the buckler on the Blackfathom card with its XP warning.
  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Blackfathom/ }).click();
  await expect(page.getByTestId('boss-drops')).toContainText('Arctic Buckler');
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
  await expect(picks).toContainText('Lavishly Jeweled Ring');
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
  await expect(picks).toContainText('Lavishly Jeweled Ring');
  await expect(content).not.toContainText('Tauren Warrior');   // nobody else's name or chips

  await pickCharacter(page, 'warrior');
  await expect(picks).toContainText("Tauren Warrior's picks from The Deadmines");
  await expect(picks).toContainText('Cruel Barb');
  await expect(picks).not.toContainText('Lavishly Jeweled Ring');   // the priest's pick, not the warrior's
  await expect(content).not.toContainText('Pastor Bedtime');
});

test('Seal of Sylvanas: on the Shadowfang Keep card, sourced from Arugal Must Die, pickable at 19 (WoW P-96)', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  const facts = await page.evaluate(() => {
    const s = getItem('seal_of_sylvanas');
    return {
      exists: !!s, obtainable: s && reachableFor(s, 'warrior', 19), source: s && s.sourceDetail,
      draftSource: s && s.sourceDraft, ap: s && s.stats.ap, str: s && (s.stats.str || 0),
      card: DUNGEONS.sfk.bosses[0].items,
    };
  });
  expect(facts.exists).toBe(true);             // was in RETIRED_ITEMS: the quest is pickable at 18
  expect(facts.obtainable).toBe(true);
  expect(facts.source).toContain('Arugal Must Die');
  expect(facts.draftSource).toBe(false);       // the source comes from facts.jsonl, not the draft
  expect(facts.ap).toBe(6);                    // client data: +8 Sta +6 AP, no Strength
  expect(facts.str).toBe(0);
  expect(facts.card).toEqual(['seal_of_sylvanas']);

  await pickCharacter(page, 'warrior');
  await openView(page, 'dungeon');
  await page.locator('#dungeon-pills').getByRole('button', { name: /Shadowfang/ }).click();
  await expect(page.getByTestId('boss-drops')).toContainText('Seal of Sylvanas');
  expect(errors).toEqual([]);
});
