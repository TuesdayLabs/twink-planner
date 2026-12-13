// The site's flow (2026-12-04 redesign): Home roster, New character, the header switcher and search,
// item icons, the Items list and item panel, and client data winning over the hand-typed draft.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, writes, OWNER, FRIEND, openView, pickCharacter } from './helpers.mjs';

// The admin's group plus a third character: a gnome mage that Friend owns.
const withMage = () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.characters.push({ id: 'c-mage01', name: 'Fizzle Sparkbottom', class: 'mage', race: 'gnome', profile: 'Damage', level: 19, owner_id: FRIEND });
  return s;
};

test('Home lists every character by name with class, and offers New character', async ({ page }) => {
  await openPlanner(page, withMage);
  const home = page.locator('#view-home');
  await expect(home).toBeVisible();
  await expect(home).toContainText('Welcome back, Owner');
  const yours = home.locator('section', { hasText: 'Your characters' });
  await expect(yours.locator('[data-char="priest"]')).toContainText('Pastor Bedtime');
  await expect(yours.locator('[data-char="priest"]')).toContainText('Level 18 Undead Priest');
  const group = home.locator('section', { hasText: 'The group' });
  await expect(group.locator('[data-char="c-mage01"]')).toContainText('Fizzle Sparkbottom');
  await expect(group.locator('[data-char="c-mage01"]')).toContainText('Level 19 Gnome Mage');
  await expect(group.locator('[data-char="warrior"]')).toContainText('Tauren Warrior');
  await expect(yours.getByRole('button', { name: /New character/ })).toBeVisible();
  // A card opens that character's gear.
  await group.locator('[data-char="c-mage01"]').click();
  await expect(page.locator('#view-paperdoll')).toBeVisible();
  await expect(page.locator('#gear-charbar')).toContainText('Fizzle Sparkbottom');
  await expect(page.locator('#access-badge')).toHaveText('Read-only');
});

test('New character: name, Horde, Troll, Mage, Healer creates the row and opens its gear', async ({ page }) => {
  await openPlanner(page, withMage);
  await page.locator('#view-home').getByRole('button', { name: '+ New character', exact: true }).click();
  const dlg = page.locator('#newchar-overlay');
  await expect(dlg).toBeVisible();
  // Missing fields are named, and nothing is written.
  await dlg.getByRole('button', { name: 'Create character' }).click();
  await expect(page.locator('#nc-error')).toContainText('name');
  await page.locator('#nc-name').fill('Grim Teacup');
  await dlg.getByRole('button', { name: 'Create character' }).click();
  await expect(page.locator('#nc-error')).toContainText('race');
  expect((await writes(page)).filter(w => w.table === 'characters')).toEqual([]);

  // Alliance races hide Horde ones.
  await page.locator('#nc-faction-alliance').click();
  await expect(page.locator('#nc-races')).toContainText('Night Elf');
  await expect(page.locator('#nc-races')).not.toContainText('Troll');
  await page.locator('#nc-faction-horde').click();
  await page.locator('#nc-races').getByRole('button', { name: 'Troll' }).click();
  await page.locator('#nc-classes').getByRole('button', { name: 'Mage' }).click();
  await page.locator('#nc-role').selectOption('Healer');
  await dlg.getByRole('button', { name: 'Create character' }).click();

  await expect.poll(async () => (await writes(page)).find(w => w.table === 'characters' && w.op === 'insert')?.payload)
    .toMatchObject({ name: 'Grim Teacup', class: 'mage', race: 'troll', profile: 'Healer', level: 19, owner_id: OWNER });
  const id = (await writes(page)).find(w => w.table === 'characters').payload.id;
  expect(id).toMatch(/^[a-z0-9_-]{2,40}$/);
  await expect(dlg).toBeHidden();
  await expect(page.locator('#view-paperdoll')).toBeVisible();
  await expect(page.locator('#gear-charbar')).toContainText('Grim Teacup');
  await expect(page.locator('#gear-charbar')).toContainText('Level 19 Troll Mage');
  await expect(page.locator('#access-badge')).toHaveText('You can edit');
  await expect(page.locator('#char-switcher-name')).toHaveText('Grim Teacup');
  // No base stats for a troll mage: the totals say so instead of guessing.
  await expect(page.locator('#live-stats-panel')).toContainText('Gear and buffs only');
  // It is in the switcher, under your characters.
  await page.locator('#char-switcher').click();
  await expect(page.locator('#char-menu')).toContainText('Your characters');
  await expect(page.locator(`#btn-char-${id}`)).toContainText('Grim Teacup');
});

test('equipped slots show the item\'s icon from Blizzard\'s icon server', async ({ page }) => {
  await openPlanner(page, withMage);
  await openView(page, 'paperdoll');
  // The priest's head is Lucky Fishing Hat: client icon inv_helmet_50.
  const head = page.getByRole('button', { name: /^Head: Lucky Fishing Hat$/ });
  await expect(head.locator('img[data-icon]')).toHaveAttribute('src', 'https://render.worldofwarcraft.com/us/icons/56/inv_helmet_50.jpg');
});

test('client data wins over the draft: Lucky Fishing Hat is uncommon, item level 40', async ({ page }) => {
  await openPlanner(page, withMage);
  await page.waitForFunction(() => INV && INV.size > 1000);
  const hat = await page.evaluate(() => ({ q: ITEMS.lucky_fishing_hat.quality, ilvl: ITEMS.lucky_fishing_hat.ilvl, id: ITEMS.lucky_fishing_hat.genId }));
  expect(hat).toEqual({ q: 'uncommon', ilvl: 40, id: 19972 });
  // A pick the client data doesn't have stays, marked unverified (a random-suffix roll: client data has the base item).
  expect(await page.evaluate(() => !!ITEMS.scouting_gloves_stam.unverified)).toBe(true);
});

test('header search finds an item; its panel equips it on your character', async ({ page }) => {
  await openPlanner(page, withMage);
  await page.waitForFunction(() => INV && INV.size > 1000);
  const box = page.locator('#global-search');
  if (!(await box.isVisible())) await page.locator('#btn-search-open').click();   // phones: search opens as a row
  await box.fill('bloody apr');
  const hit = page.locator('#search-results').getByRole('option', { name: /Bloody Apron/ });
  await expect(hit).toBeVisible();
  await expect(hit.locator('img[data-icon]')).toHaveAttribute('src', /inv_chest_cloth_24\.jpg$/);
  await hit.click();
  const panel = page.locator('#item-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Razorclaw the Butcher');
  await expect(panel.getByRole('link', { name: /Wowhead/ })).toHaveAttribute('href', 'https://www.wowhead.com/forever/item=6226');
  await panel.getByRole('button', { name: /Equip on Pastor Bedtime \(Chest\)/ }).click();
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'slots')?.payload)
    .toMatchObject({ char_id: 'priest', slot: 'chest', equipped_item: '6226' });
  await expect(page.locator('#view-paperdoll')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Chest: Bloody Apron$/ })).toBeVisible();
});

test('search finds characters too; picking one switches to its gear', async ({ page }) => {
  await openPlanner(page, withMage);
  const box = page.locator('#global-search');
  if (!(await box.isVisible())) await page.locator('#btn-search-open').click();
  await box.fill('fizzle');
  await page.locator('#search-results').getByRole('option', { name: /Fizzle Sparkbottom/ }).click();
  await expect(page.locator('#gear-charbar')).toContainText('Fizzle Sparkbottom');
});

test('Items: filters by slot and class; a plate item is hidden from a mage', async ({ page }) => {
  await openPlanner(page, withMage);
  await openView(page, 'items');
  await expect(page.locator('#items-stamp')).toContainText('client 1.60.1');
  await page.locator('#items-q').fill('Bloody Apron');
  await expect(page.locator('#items-list')).toContainText('Bloody Apron');
  await page.locator('#items-slot').selectOption('feet');
  await expect(page.locator('#items-list')).toContainText('No items match');
  await page.locator('#items-slot').selectOption('');
  await page.locator('#items-q').fill('Blackened Defias Armor');   // leather
  await page.locator('#items-class').selectOption('mage');
  await expect(page.locator('#items-list')).toContainText('No items match');
  await page.locator('#items-class').selectOption('warrior');
  await expect(page.locator('#items-list')).toContainText('Blackened Defias Armor');
});

test('Items hides no-requirement BoP gear from high content unless asked', async ({ page }) => {
  await openPlanner(page, withMage);
  await openView(page, 'items');
  await page.locator('#items-class').selectOption('');
  // Icy Scale Spaulders: level-60 raid BoP, no level requirement. (Icebane Leggings, a quest reward, moved to
  // items-60.json in P-56.)
  await page.locator('#items-q').fill('Icy Scale Spaulders');
  await expect(page.locator('#items-list')).toContainText('No items match');
  await page.locator('#items-obtainable').uncheck();
  await expect(page.locator('#items-list')).toContainText('Icy Scale Spaulders');
});

test('level-1 epics with no known source: labelled in Items, kept out of the slot picker (A14)', async ({ page }) => {
  await openPlanner(page, withMage);
  await page.waitForFunction(() => INV && INV.size > 1000);
  // The rule catches the Molten Core copies and nothing that has a source, a skill or a real level requirement.
  const caught = await page.evaluate(() => [...INV.values()].filter(it => it.unreachable === 'unknown')
    .map(it => ({ q: it.quality, req: it.reqLevel, src: it.sources.length, skill: !!it.skill, id: it.genId,
      cosmetic: it.slots.some(s => s === 'shirt' || s === 'tabard') })));
  expect(caught.length).toBeGreaterThan(50);
  for (const c of caught) expect(c).toMatchObject({ q: 'epic', src: 0, skill: false, cosmetic: false });
  expect(caught.every(c => c.req <= 1)).toBe(true);
  await openView(page, 'items');
  await page.locator('#items-class').selectOption('');
  await page.locator('#items-q').fill('Choker of Enlightenment');
  await expect(page.locator('#items-list')).toContainText('No items match');
  await page.locator('#items-obtainable').uncheck();
  await expect(page.locator('#items-list')).toContainText('Choker of Enlightenment');
  await expect(page.locator('#items-list')).toContainText('Source unknown');
  await openView(page, 'paperdoll');
  await page.getByRole('button', { name: /^Neck: / }).click();
  await page.locator('#slot-q').fill('Choker');
  await expect(page.locator('#slot-all-list')).not.toContainText('Choker of Enlightenment');
  await expect(page.locator('#slot-all-list')).not.toContainText('Choker of the Fire Lord');
});

test('the slot picker lists every client item that fits, and equips one', async ({ page }) => {
  await openPlanner(page, withMage);
  await page.waitForFunction(() => INV && INV.size > 1000);
  await openView(page, 'paperdoll');
  await page.getByRole('button', { name: /^Chest: / }).click();
  await page.locator('#slot-q').fill('Bloody Apron');
  const row = page.locator('#slot-all-list [onclick^="equipItem"]', { hasText: 'Bloody Apron' });
  await expect(row).toBeVisible();
  await row.click();
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'slots')?.payload)
    .toMatchObject({ char_id: 'priest', slot: 'chest', equipped_item: '6226' });
});

test('the owner can delete a character; others see no Delete button', async ({ page }) => {
  await openPlanner(page, withMage);
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'c-mage01');
  await expect(page.locator('#btn-delete-char')).toHaveCount(0);
  await pickCharacter(page, 'priest');
  page.once('dialog', d => d.accept());
  await page.locator('#btn-delete-char').click();
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'characters' && w.op === 'delete')?.filters)
    .toEqual([['id', 'priest']]);
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#view-home [data-char="priest"]')).toHaveCount(0);
});

test('a character deleted elsewhere disappears live', async ({ page }) => {
  await openPlanner(page, withMage);
  await expect(page.locator('#view-home [data-char="c-mage01"]')).toBeVisible();
  await page.evaluate(() => window.__FAKE_SB__.emit('characters', { eventType: 'DELETE', old: { id: 'c-mage01' } }));
  await expect(page.locator('#view-home [data-char="c-mage01"]')).toHaveCount(0);
});
