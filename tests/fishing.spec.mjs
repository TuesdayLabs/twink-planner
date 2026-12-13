// Fishing tab (WoW P-95, 2026-12-12): the Stranglethorn Fishing Extravaganza for a twink. The hat and boots with
// the shared Acquired tick, the skill sum (client numbers), the bring list saved per device, the route, the spot
// map, and the next event in the viewer's own time.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView } from './helpers.mjs';

const scenario = () => { const s = SCENARIOS.admin(); s.tables.join_requests = []; return s; };

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

async function openFishing(page, { mapsDown = false } = {}) {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ schema: 1, scanned: '2026-12-10', prices: { 6533: { m: 1250, seen: '2026-12-10', n: 40 } } }) }));
  // The guide maps are hosted by xpoff and Warcraft Tavern; tests never reach them.
  await page.route(/^https:\/\/(xpoff\.com|www\.warcrafttavern\.com)\//, route => mapsDown
    ? route.fulfill({ status: 404, body: 'gone' })
    : route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
  const run = await openPlanner(page, scenario);
  await openView(page, 'fishing');
  await page.locator('[data-fish-goal]').first().waitFor();
  return run;
}

test('the tab shows both rewards, the evidence, the route, the map and the sources', async ({ page }) => {
  const { errors } = await openFishing(page);
  await expect(page.locator('#fish-title')).toHaveText('Fishing · Pastor Bedtime');
  await expect(page.locator('[data-fish-goal="lucky_fishing_hat"]')).toContainText('Keefer\'s Angelfish');
  await expect(page.locator('[data-fish-goal="nat_pagles_boots"]')).toContainText('Brownell\'s Blue Striped Racer');
  await expect(page.locator('[data-fish-evidence]')).toContainText('level 10');
  await expect(page.locator('[data-fish-route] [data-fish-step]')).toHaveCount(5);
  await expect(page.locator('[data-fish-route-yojamba]')).toContainText('Grom\'gol');
  // The three guide maps, each with its image, caption and a credit linking to its guide.
  await expect(page.locator('[data-fish-map]')).toHaveCount(3);
  await expect(page.locator('[data-fish-map="twink-guide"] img')).toBeVisible();
  await expect(page.locator('[data-fish-map="twink-guide"]')).toContainText('Yojamba Isle');
  await expect(page.locator('[data-fish-map="all-schools"]')).toContainText('Warcraft Tavern');
  await expect(page.locator('[data-fish-spot-text="crystal"]')).toContainText('Gorlash');
  await expect(page.locator('[data-fish-solo]')).toContainText('Solo works');
  await expect(page.locator('[data-fish-sources] a')).toHaveCount(10);
  // AH price from the scan, on the lure row.
  await expect(page.locator('[data-fish-bring="lures"] [data-fish-price="6533"]')).toContainText('12s 50c');
  await test.info().attach('fishing.png', { body: await page.screenshot({ fullPage: true, path: test.info().outputPath('fishing.png') }), contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('a guide map its host refuses leaves the caption and a link, not a broken image', async ({ page }) => {
  const { errors } = await openFishing(page, { mapsDown: true });
  const fig = page.locator('[data-fish-map="twink-guide"]');
  await fig.scrollIntoViewIfNeeded(); // the image is lazy; the figure stays visible when the image hides
  await expect(fig.locator('[data-fish-map-missing]')).toBeVisible();
  await expect(fig.locator('img')).toBeHidden();
  await expect(fig).toContainText('Crystal Shore');
  await expect(fig.locator('a[href*="xpoff.com/threads"]')).toHaveCount(1);
  expect(errors.filter(e => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('skill sum: 150 + Strong pole + lure, lure counts for 2 hours, a lure above your skill is not counted', async ({ page }) => {
  const { errors } = await openFishing(page);
  const total = page.locator('[data-fish-total]'), verdict = page.locator('[data-fish-verdict]');
  await expect(total).toHaveText('255');                       // 150 + 5 + Aquadynamic 100
  await expect(verdict).toHaveAttribute('data-fish-verdict', 'good');
  await expect(page.locator('[data-fish-lure-count]')).toHaveText('24');
  await page.locator('#fish-lure').selectOption('6532');      // Bright Baubles +75, 10 min
  await expect(total).toHaveText('230');
  await expect(page.locator('[data-fish-lure-count]')).toHaveText('12');
  await page.locator('#fish-lure').selectOption('6529');      // Shiny Bauble +25
  await expect(total).toHaveText('180');
  await expect(verdict).toHaveAttribute('data-fish-verdict', 'warn');
  await page.locator('#fish-lure').selectOption('6532');
  await page.locator('#fish-skill').fill('60');
  await page.locator('#fish-skill').press('Enter');
  await expect(total).toHaveText('65');                        // Bright Baubles need skill 100
  await expect(page.locator('[data-fish-lure-locked]')).toBeVisible();
  await expect(verdict).toHaveAttribute('data-fish-verdict', 'bad');
  expect(errors).toEqual([]);
});

test('bring ticks stay on this device; the Acquired tick is the same one the checklist uses', async ({ page }) => {
  const { errors } = await openFishing(page);
  await page.locator('[data-fish-bring="pole"] input').check();
  await expect(page.locator('[data-fish-bring-count]')).toHaveText('1 of 7 ready');
  await page.locator('[data-fish-goal="lucky_fishing_hat"] input').check();
  await expect(page.locator('[data-fish-goal="lucky_fishing_hat"] [data-fish-status]')).toHaveAttribute('data-fish-status', 'got');
  expect(await page.evaluate(() => !!state.obtained.lucky_fishing_hat)).toBe(true);
  await page.reload();
  await page.locator('#login-overlay').waitFor({ state: 'hidden' });
  await page.locator('[data-fish-goal]').first().waitFor();   // the tab is remembered
  await expect(page.locator('[data-fish-bring="pole"] input')).toBeChecked();
  expect(errors).toEqual([]);
});

test('next event: Sunday 2 PM Pacific, in summer and winter time, live during the two hours', async ({ page }) => {
  await openFishing(page);
  const at = iso => page.evaluate(t => { const e = fishNextEvent(Date.parse(t)); return e && { start: new Date(e.start).toISOString(), live: e.live }; }, iso);
  expect(await at('2026-12-13T21:30:00Z')).toEqual({ start: '2026-12-13T22:00:00.000Z', live: false });   // PST, Sunday 13:30
  expect(await at('2026-12-13T23:00:00Z')).toEqual({ start: '2026-12-13T22:00:00.000Z', live: true });
  expect(await at('2026-12-14T00:30:00Z')).toEqual({ start: '2026-12-20T22:00:00.000Z', live: false }); // after 4 PM
  expect(await at('2026-07-01T12:00:00Z')).toEqual({ start: '2026-07-05T21:00:00.000Z', live: false }); // PDT
});
