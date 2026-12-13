// P-38: enchants, dungeon bands and bosses, buff values and drop sources come from docs/data/ (client data and
// the fact overlay); the hand-typed draft stands in only when a file fails to load, and says so.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, writes, openView, pickCharacter } from './helpers.mjs';

const statValue = (page, name) =>
  page.locator('#live-stats-panel div.flex', { has: page.locator('span', { hasText: new RegExp(`^${name}$`) }) }).locator('span').nth(1);
const num = async loc => Number((await loc.innerText()).replace(/[^\d]/g, ''));
// The admin owns the priest; the member (Friend) owns the warrior.
const owner = () => { const s = SCENARIOS.admin(); s.tables.join_requests = []; return s; };

async function gearFor(page, scenario, charId) {
  await openPlanner(page, scenario);
  await openView(page, 'paperdoll');
  await pickCharacter(page, charId);
  await expect(page.locator('#gear-charbar')).toBeVisible();
}
async function openSlot(page, key) {
  await page.evaluate(k => selectSlot(k), key);
  await expect(page.locator('#enchant-select')).toBeVisible();
}

test('enchants come from client data, named by recipe, and a draft pick maps to its client enchant', async ({ page }) => {
  await gearFor(page, SCENARIOS.member, 'priest');
  await openSlot(page, 'wrist');
  await expect(page.locator('label[for="enchant-select"]')).toContainText('client data 1.60.1');
  const sel = page.locator('#enchant-select');
  // The draft's 'stam9' default resolves to client enchant 1886.
  await expect(sel).toHaveValue('1886');
  await expect(sel.locator('option:checked')).toHaveText(/^Bracer - Superior Stamina \(\+9 Stamina\)( · ~\S+( \S+)?)?$/);   // P-114: a price may follow
  await expect(sel.locator('option[value="2566"]')).toHaveText(/^Bracer - Healing Power \(\+24 Healing, \+8 Spell Damage\)( · ~\S+( \S+)?)?$/);
  // Other slots' enchants are not offered.
  await expect(sel.locator('option', { hasText: 'Cloak' })).toHaveCount(0);
});

test('changing an enchant changes the totals and writes the client id', async ({ page }) => {
  await gearFor(page, SCENARIOS.member, 'warrior');
  await openSlot(page, 'wrist');
  const stam = statValue(page, 'Stamina'), str = statValue(page, 'Strength');
  const [s0, t0] = [await num(stam), await num(str)];
  await page.locator('#enchant-select').selectOption('1885');   // Bracer - Superior Strength (+9 Strength)
  await expect.poll(() => num(stam)).toBe(s0 - 9);
  await expect.poll(() => num(str)).toBe(t0 + 9);
  await expect.poll(async () => (await writes(page)).find(w => w.table === 'slots' && w.payload.slot === 'wrist')?.payload)
    .toMatchObject({ char_id: 'warrior', slot: 'wrist', enchant: '1885' });
});

test('a saved enchant the game data lacks shows as an old pick and counts nothing', async ({ page }) => {
  const s = () => {
    const x = SCENARIOS.member();
    x.tables.slots = [{ char_id: 'warrior', slot: 'neck', equipped_item: 'scouts_medallion', enchant: 'stam4' }];
    return x;
  };
  await gearFor(page, s, 'warrior');
  await openSlot(page, 'neck');
  const sel = page.locator('#enchant-select');
  await expect(sel).toHaveValue('stam4');
  await expect(sel.locator('option:checked')).toContainText('Old pick');
  await expect(sel.locator('option:checked')).toContainText('not counted');
  await expect(page.locator('#enchant-note')).toContainText("isn't in the game's data");
  const stam = statValue(page, 'Stamina');
  const before = await num(stam);
  await sel.selectOption('none');
  await expect.poll(() => num(stam)).toBe(before);   // the old +4 was never counted
});

test('weapon enchants follow the item: 2H enchants need a two-hander', async ({ page }) => {
  await gearFor(page, owner, 'priest');
  await openSlot(page, 'mainhand');
  const sel = page.locator('#enchant-select');
  // Living Root is a staff: the draft's heal100 is the client's 2H Mighty Healing Power, and it counts.
  await expect(sel).toHaveValue('8212');
  await expect(sel.locator('option', { hasText: '2H Weapon - Lesser Intellect' })).toHaveCount(1);
  // Temporary enchants (stones, oils, lures) are not offered.
  await expect(sel.locator('option', { hasText: /Sharpening|Weightstone|Lure/ })).toHaveCount(0);
  const heal = statValue(page, '\\+Healing');
  const h0 = await num(heal);
  await sel.selectOption('none');
  await expect.poll(() => num(heal)).toBe(h0 - 100);
  await sel.selectOption('8212');
  await expect.poll(() => num(heal)).toBe(h0);

  // A one-hander with no stats: the 2H options go, and the saved 2H enchant stops counting.
  const oneHander = await page.evaluate(() => {
    const it = [...INV.values()].find(g => g.inv === 'one-hand' && canWear(g, 'priest', 'mainhand') && !Object.keys(g.stats).length);
    return it && it.id;
  });
  expect(oneHander).toBeTruthy();
  await page.evaluate(id => equipItem('mainhand', id), oneHander);
  await openSlot(page, 'mainhand');
  await expect(sel.locator('option', { hasText: '2H Weapon - Lesser Intellect' })).toHaveCount(0);
  await expect(page.locator('#enchant-note')).toContainText("doesn't go on the item");
  const h1 = await num(heal);
  await sel.selectOption('none');
  await expect(page.locator('#enchant-note')).toHaveCount(0);
  expect(await num(heal)).toBe(h1);   // removing it changes nothing: it wasn't counted
});

test('enchants.json missing: the draft list shows, labelled', async ({ page }) => {
  await page.route(/\/data\/enchants\.json/, r => r.fulfill({ status: 404, body: '' }));
  await gearFor(page, SCENARIOS.member, 'priest');
  await openSlot(page, 'wrist');
  await expect(page.locator('label[for="enchant-select"]')).toHaveText('Enchant (draft list)');
  await expect(page.locator('#enchant-select')).toHaveValue('stam9');
});

test('dungeons: bands and boss names from client data; new dungeons and sourced drops appear', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await openView(page, 'dungeon');
  const pills = page.locator('#dungeon-pills');
  await expect(pills.getByRole('button', { name: /Hall of Thanes/ })).toContainText('(13–20)');
  await pills.getByRole('button', { name: /Wailing Caverns/ }).click();
  await expect(page.getByTestId('game-bosses')).toContainText('Mutanus the Devourer');
  // One card per boss for checked-source drops (WoW P-69).
  await expect(page.getByTestId('sourced-card').filter({ hasText: 'Deviate Faerie Dragon' })).toContainText('Feyscale Cloak');
  await expect(page.getByTestId('sourced-card').filter({ hasText: 'Skum' })).toContainText("Skum's Bucket");
  await pills.getByRole('button', { name: /Ruins of Lordaeron/ }).click();
  await expect(page.getByTestId('sourced-card').filter({ hasText: "Rotmender's Sash" })).toHaveCount(1);
  await pills.getByRole('button', { name: /Ragefire Chasm/ }).click();
  await expect(page.locator('#dungeon-content')).toContainText('Horde only');
});

test('buffs read item values from consumables.json; picks without a sourced fact say draft', async ({ page }) => {
  await gearFor(page, SCENARIOS.member, 'priest');
  const rum = page.locator('#buff-toggles [data-buff="rumsey"]');
  await expect(rum).toContainText('Rumsey Rum Black Label (+15 Stamina)');
  await expect(rum).not.toContainText('draft');
  await expect(page.locator('#buff-toggles [data-buff="fort"]')).toContainText('draft');
  // A consumables file with a different number moves the total by that number.
  await page.route(/\/data\/consumables\.json/, async r => {
    const res = await r.fetch(); const j = await res.json();
    j.consumables.find(c => c.id === 21151).use[0].stats.stam = 99;
    await r.fulfill({ json: j });
  });
  await page.reload();
  await page.locator('#login-overlay').waitFor({ state: 'hidden' });
  await expect(page.locator('#buff-toggles [data-buff="rumsey"]')).toContainText('(+99 Stamina)');
  // Lucky Fishing Hat has no sourced fact: its source line is the draft's, labelled. A client item with one
  // shows the fact's label instead.
  expect(await page.evaluate(() => tooltipHTML(ITEMS.lucky_fishing_hat))).toContain('(draft)');
  const apron = await page.evaluate(() => tooltipHTML(getItem('6226')));
  expect(apron).toContain('Shadowfang Keep — Razorclaw the Butcher');
  expect(apron).toContain('(corroborated)');
});

test('rating stats read as Forever words them: a green Equip line, never a data key', async ({ page }) => {
  await gearFor(page, SCENARIOS.member, 'priest');
  // Guard's Gloves (250509): +3 defense, ItemModType 12. Client GlobalStrings: "Increases defense skill by %s."
  await page.waitForFunction(() => getItem('250509'));   // items.json loads after the page opens
  const tip = await page.evaluate(() => tooltipHTML(getItem('250509')));
  expect(tip).toContain('Equip: Increases defense skill by 3.');
  expect(tip).not.toMatch(/ItemModType|def_rating|not checked/);
});
