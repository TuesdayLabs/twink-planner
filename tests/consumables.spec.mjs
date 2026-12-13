// Consumables tab (WoW P-87, 2026-12-10): common raid consumables by role from our hand list, an Explore-all view
// over every consumable in client data, and the AH price from the owner's Auctionator scans under each item.
// Client data and the raid list are the real generated files; prices are a fixed fixture so the numbers hold.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView, pickCharacter } from './helpers.mjs';

// The friend's build becomes a level-60 Protection Paladin; the admin's priest stays an 18 twink.
const scenario = () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  Object.assign(s.tables.characters[1], { name: 'Test Paladin', class: 'paladin', race: 'undead', spec: 'protection', level: 60 });
  return s;
};

// The UTC date n days back, and the page clock pinned to UTC: daysAgo() reads a scan date as noon in the browser's
// zone, so a UTC date read by a browser in another zone said "today" or "2 days ago" for part of each day.
const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
test.use({ timezoneId: 'UTC' });
const PRICES = () => ({
  schema: 1, source: 'auctionator', generated: day(0), scanned: day(1),
  prices: {
    13510: { m: 469900, seen: day(1), n: 352 },      // Flask of the Titans: 46g 99s
    13446: { m: 5499, seen: day(1), n: 4611 },       // Major Healing Potion: 54s 99c
    13457: { m: 15099, seen: day(3), n: 235 },       // Greater Fire Protection Potion
    2455: { m: 42, seen: day(1), n: 9 },             // Minor Mana Potion (required level 5)
  },
});

async function openConsumables(page, { char = 'warrior', prices = PRICES() } = {}) {
  await page.route(/\/data\/prices\.json/, route => prices
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prices) })
    : route.fulfill({ status: 404, body: 'missing' }));
  const run = await openPlanner(page, scenario);
  await page.waitForFunction(() => SPECS && CHARACTERS.warrior && CHARACTERS.warrior.spec === 'protection');
  if (char !== 'priest') await pickCharacter(page, char);
  await openView(page, 'consumables');
  await page.locator('[data-cons]').first().waitFor();
  return run;
}
const row = (page, id) => page.locator(`[data-cons="${id}"]`).first();

test('raid picks follow the character\'s role: a Protection Paladin sees tank picks, prices underneath', async ({ page }) => {
  const { errors } = await openConsumables(page);
  await expect(page.locator('#cons-role')).toHaveValue('tank');
  await expect(page.locator('#cons-title')).toHaveText('Consumables · Test Paladin');
  const titans = row(page, 13510);
  await expect(page.locator('[data-cons-cat="flask"]')).toContainText('Flask of the Titans');
  await expect(titans.locator('[data-tier]')).toHaveText('Progression');
  await expect(titans.locator('[data-price]')).toHaveText('AH 46g 99s · seen yesterday · 352 up');
  await expect(titans).toContainText('Increases the player\'s maximum health by 1200');   // client text
  await expect(titans.locator('[data-why]')).toContainText('stays through death');       // our note
  // Forever's names, not Classic's: 13445 is Elixir of Greater Defense here.
  await expect(row(page, 13445)).toContainText('Elixir of Greater Defense');
  // An item the scan didn't see says so; healer-only picks are not in the tank list.
  await expect(row(page, 13455).locator('[data-price]')).toHaveText('AH price: not seen in the last Auctionator scan');
  await expect(page.locator('[data-cons="13511"]')).toHaveCount(0);
  // One of each core pick, priced ones only: Major Healing Potion is the one core tank pick in the fixture.
  await expect(page.locator('[data-core-total]')).toHaveText('54s 99c');
  await expect(page.locator('#cons-summary')).toContainText('not seen on the AH');
  await test.info().attach('raid-picks.png', { body: await page.screenshot({ fullPage: true, path: test.info().outputPath('raid-picks.png') }), contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('the role picker switches the list; a healer gets mana picks', async ({ page }) => {
  await openConsumables(page);
  await page.locator('#cons-role').selectOption('healer');
  await expect(row(page, 13511)).toContainText('Flask of Distilled Wisdom');
  await expect(page.locator('[data-cons="13510"]')).toHaveCount(0);
  await expect(row(page, 13444)).toContainText('Major Mana Potion');
});

test('a twink sees level gates on raid picks, and run-time placeholders never show', async ({ page }) => {
  await openConsumables(page, { char: 'priest' });
  await expect(page.locator('#cons-role')).toHaveValue('healer');      // a priest with no spec heals
  await expect(row(page, 13446).locator('[data-too-high]')).toHaveText('Needs level 45');
  await page.locator('#cons-role').selectOption('melee');
  const squid = row(page, 13928);                                    // food: "$o1" and a class-only clause in client text
  await expect(squid).toContainText('Restores health over 30 sec');
  expect(await page.locator('#cons-list').textContent()).not.toMatch(/\$[\w?@{\/]/);
});

test('Explore all: search by name or effect, level filter, price sort, priced only', async ({ page }) => {
  await openConsumables(page, { char: 'priest' });
  await page.locator('#cons-mode-explore').click();
  await expect(page.locator('#cons-mode-explore')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#cons-raid-controls')).toBeHidden();
  // Up to my level (18): a level-48 potion is filtered out until Any level.
  await page.locator('#cons-q').fill('fire protection');
  await expect(page.locator('[data-cons="13457"]')).toHaveCount(0);
  await page.locator('#cons-level').selectOption('all');
  await expect(row(page, 13457)).toContainText('Greater Fire Protection Potion');
  await expect(row(page, 13457).locator('[data-tier]')).toHaveText('Situational');     // raid picks keep their chip
  await expect(page.locator('#cons-count')).toHaveText(/^\d+ consumables$/);
  // Effect text is searchable too.
  await page.locator('#cons-q').fill('immune to stun');
  await expect(row(page, 5634)).toContainText('Free Action Potion');
  // Price, low first: priced items lead, cheapest first.
  await page.locator('#cons-q').fill('');
  await page.locator('#cons-sort').selectOption('cheap');
  await expect(page.locator('#cons-explore-list [data-cons]').first()).toHaveAttribute('data-cons', '2455');
  await page.locator('#cons-priced').check();
  await expect(page.locator('#cons-explore-list [data-cons]')).toHaveCount(4);
  await expect(page.locator('#cons-count')).toHaveText('4 consumables');
  await test.info().attach('explore.png', { body: await page.screenshot({ fullPage: true, path: test.info().outputPath('explore.png') }), contentType: 'image/png' });
});

test('without prices the tab still works and says so', async ({ page }) => {
  const { errors } = await openConsumables(page, { prices: null });
  await expect(page.locator('#cons-stamp')).toContainText('AH prices did not load.');
  await expect(row(page, 13510).locator('[data-price]')).toHaveText('AH price: prices did not load');
  expect(errors.filter(e => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('the shipped data: every raid pick is in the consumables files, and prices carry no realm or account', async ({ request }) => {
  const get = async f => (await request.get('/data/' + f)).json();
  const [low, high, raid, prices, recipes, enchants, crafts, quests] = await Promise.all(['consumables.json', 'consumables-60.json',
    'raid-consumables.json', 'prices.json', 'recipes.json', 'enchants.json', 'crafts.json', 'enchant-quests.json'].map(get));
  const ids = new Set([...low.consumables, ...high.consumables].map(c => c.id));
  for (const p of raid.picks) expect(ids.has(p.id), `${p.id} ${p.name}`).toBe(true);
  // P-98: enchanting reagents and the items that apply an enchant are priced too; nothing else.
  const allowed = new Set(ids);
  for (const r of recipes.recipes) if (r.enchant) for (const x of r.reagents || []) allowed.add(x.item);
  for (const e of enchants.enchants) for (const s of e.sources || []) if (s.kind === 'item') allowed.add(s.item);
  // P-116: the tradeable items of the Libram quests that make Arcanums.
  for (const q of quests.quests) for (const x of q.items) if (x.bind !== 'bop') allowed.add(x.item);
  // P-107: every reagent, product, plan and enchant scroll in crafts.json; only the products carry daily lows (d).
  const products = new Set(crafts.recipes.map(r => r.item));
  for (const r of crafts.recipes) {
    allowed.add(r.item);
    for (const x of r.reagents || []) allowed.add(x.item);
    if (r.plan) allowed.add(r.plan.item);
    if (r.scroll) allowed.add(r.scroll.item);       // phase 2: an enchant's scroll
  }
  expect(Object.keys(prices).sort()).toEqual(['generated', 'generator', 'prices', 'scanned', 'schema', 'source', 'what']);
  for (const [id, e] of Object.entries(prices.prices)) {
    expect(allowed.has(Number(id)), id).toBe(true);
    expect(Object.keys(e).every(k => ['m', 'seen', 'n', 'd'].includes(k))).toBe(true);
    if (e.d) {
      expect(products.has(Number(id)), `${id} has history but is not a crafted product`).toBe(true);
      for (const x of e.d) expect(x.length === 3 && /^\d{4}-\d{2}-\d{2}$/.test(x[0]) && x[1] > 0).toBe(true);
    }
  }
});
