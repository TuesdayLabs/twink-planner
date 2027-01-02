// Raid loot tab (WoW P-138): soft-reserve picks per spec and boss. The ranking is checked on a small fixture with
// known answers; the page is checked on the real raid-loot.json.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView } from './helpers.mjs';

const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('../docs/raid-loot.js', import.meta.url), 'utf8'), ctx);
const REAL = JSON.parse(readFileSync(new URL('../docs/data/raid-loot.json', import.meta.url), 'utf8'));
const ids = list => Array.from(list, d => d.id);

// gains: [change, margin, slot, damage-taken change, replaces, two-hander]; drops: [item, seen, kills].
const fixture = (gains, drops, kind = 'damage', others = []) => ({
  raids: [{ id: 'r', name: 'R', size: 20, bosses: drops.map((d, i) => ({ id: 'b' + i, name: 'B' + i, wing: '', kills: 1000, drops: d })) }],
  specs: [{ id: 'me', name: 'Me', kind, unit: 'DPS', gains, tokens: {} }, ...others],
});

test('ranking: a likely drop beats a bigger rare one; noise is never an upgrade', () => {
  const data = fixture({ 1: [30, 5, 'head', null], 2: [12, 5, 'feet', null], 3: [4, 5, 'neck', null], 4: [10, 5, 'back', null] },
    [[[1, 20, 1000], [2, 500, 1000]], [[3, 900, 1000], [4, 100, 1000]]]);
  const p = ctx.rlPlan(data, 'r', 'me', { count: 2 });
  expect(ids(p.reserve)).toEqual(['2', '4']);
  expect(ids(p.backup)).toEqual(['1']);
  expect(ids(p.skip)).toEqual(['3']);
});

test('ranking: a second pick for the same slot counts for less; two rings both count', () => {
  const at = slot => fixture({ 1: [20, 1, slot, null], 2: [19, 1, slot, null], 3: [12, 1, 'feet', null] },
    [[[1, 500, 1000], [2, 500, 1000], [3, 500, 1000]]]);
  expect(ids(ctx.rlPlan(at('chest'), 'r', 'me', {}).reserve)).toEqual(['1', '3']);
  expect(ids(ctx.rlPlan(at('finger'), 'r', 'me', {}).reserve)).toEqual(['1', '2']);
});

test('ranking: an unticked boss, an owned piece and a contested drop each change the picks', () => {
  const gains = { 1: [20, 1, 'head', null], 2: [15, 1, 'feet', null], 3: [14, 1, 'head', null] };
  const drops = [[[1, 300, 1000]], [[2, 300, 1000], [3, 300, 1000]]];
  expect(ids(ctx.rlPlan(fixture(gains, drops), 'r', 'me', { bosses: ['b1'], count: 1 }).reserve)).toEqual(['2']);
  const owned = ctx.rlPlan(fixture(gains, drops), 'r', 'me', { have: ['1'] });
  expect(ids(owned.reserve)).toEqual(['2']);
  expect(ids(owned.have)).toEqual(['1']);
  expect(ids(owned.skip)).toEqual(['3']);          // +14 is no gain over an owned +20 head
  const rivals = [1, 2, 3].map(n => ({ id: 'o' + n, name: 'O' + n, kind: 'damage', unit: 'DPS', gains: { 1: [50, 1, 'head', null] }, tokens: {} }));
  const contested = ctx.rlPlan(fixture(gains, drops, 'damage', rivals), 'r', 'me', { count: 1 });
  expect(ids(contested.reserve)).toEqual(['2']);
  expect(Array.from([...contested.backup, ...contested.roll].find(d => d.id === '1').rivalSpecs)).toEqual(['O1', 'O2', 'O3']);
});

test('ranking: a tank by survival uses damage taken, by threat uses threat', () => {
  const data = fixture({ 1: [20, 1, 'head', 15], 2: [-3, 1, 'feet', -25] }, [[[1, 300, 1000], [2, 300, 1000]]], 'threat');
  expect(ids(ctx.rlPlan(data, 'r', 'me', { aim: 'survival' }).reserve)).toEqual(['2']);
  expect(ids(ctx.rlPlan(data, 'r', 'me', { aim: 'threat' }).reserve)).toEqual(['1']);
});

test('data: all three raids and 28 specs, every gain drops somewhere, every spec gets a pick', () => {
  expect(REAL.raids.map(r => [r.id, r.bosses.length])).toEqual([['barrow-deeps', 9], ['hyjal-summit', 13], ['onyxias-lair', 1]]);
  expect(REAL.specs).toHaveLength(28);
  const dropped = new Set(REAL.raids.flatMap(r => r.bosses.flatMap(b => b.drops.map(d => String(d[0])))));
  for (const s of REAL.specs) {
    expect(Object.keys(s.gains).filter(i => !dropped.has(i) || !REAL.items[i]), s.id).toEqual([]);
    expect(ctx.rlPlan(REAL, 'hyjal-summit', s.id, {}).reserve.length, s.id).toBeGreaterThan(0);
  }
});

test('page: pick a spec and bosses, mark a piece owned, and it is remembered', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await openView(page, 'raidloot');
  await page.locator('#rl-spec').selectOption('enhancement-shaman');
  const reserve = page.locator('[data-rl-list="reserve"]');
  for (const w of ['Southern Peaks', 'Rootspire']) await page.locator(`[data-rl-wing="${w}"]`).click();
  await expect(reserve.locator('[data-rl-item]')).toHaveCount(2);
  await expect(reserve).toContainText('Abysswalker Greathammer');
  await expect(reserve).toContainText("Wyr'raendor, the Rotcleaver");
  await expect(page.locator('[data-rl-credit] a').first()).toHaveAttribute('href', /^https:\/\/classicwowforever\.com\/raid-loot\//);
  await reserve.getByRole('button', { name: "I have Wyr'raendor" }).click();
  await expect(page.locator('[data-rl-list="have"]')).toContainText('Rotcleaver');
  await expect(reserve).not.toContainText('Abysswalker');
  await page.reload();
  await openView(page, 'raidloot');
  await expect(page.locator('#rl-spec')).toHaveValue('enhancement-shaman');
  await expect(page.locator('[data-rl-list="have"]')).toContainText('Rotcleaver');
  expect(errors).toEqual([]);
});

test('page: a tank can rank by threat, every raid opens, and nothing overflows', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await openView(page, 'raidloot');
  await page.locator('#rl-spec').selectOption('protection-paladin');
  await expect(page.locator('[data-rl-list="reserve"]')).toContainText('damage/s avoided');
  await page.locator('#rl-aim').selectOption('threat');
  await expect(page.locator('[data-rl-list="reserve"]')).toContainText('threat DPS');
  for (const r of ['barrow-deeps', 'onyxias-lair', 'hyjal-summit']) {
    await page.locator(`[data-rl-raid="${r}"]`).click();
    await expect(page.locator('[data-rl-list="reserve"] [data-rl-item]').first()).toBeVisible();
  }
  const rolls = page.locator('[data-rl-list="roll"] [data-rl-item]');
  await expect(rolls).toHaveCount(10);
  await page.locator('[data-rl-more]').click();
  expect(await rolls.count()).toBeGreaterThan(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await test.info().attach('raid-loot.png', { body: await page.screenshot({ fullPage: true, path: test.info().outputPath('raid-loot.png') }), contentType: 'image/png' });
});

test('page: a failed load says so', async ({ page }) => {
  await page.route(/\/data\/raid-loot\.json/, r => r.fulfill({ status: 404, body: 'no' }));
  await openPlanner(page, SCENARIOS.member);
  await openView(page, 'raidloot');
  await expect(page.locator('[data-rl-status]')).toContainText('did not load');
});
