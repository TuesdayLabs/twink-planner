// Fishing tab (WoW P-95, 2026-12-12): the Stranglethorn Fishing Extravaganza for a twink. The hat and boots with
// the shared Acquired tick, the skill sum (client numbers), the bring list saved per device, the route, the spot
// map, and the next event in the viewer's own time.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, openView } from './helpers.mjs';

const scenario = () => { const s = SCENARIOS.admin(); s.tables.join_requests = []; return s; };

async function openFishing(page) {
  await page.route(/\/data\/prices\.json/, route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ schema: 1, scanned: '2026-12-10', prices: { 6533: { m: 1250, seen: '2026-12-10', n: 40 } } }) }));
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
  await expect(page.locator('[data-fish-route] [data-fish-step]')).toHaveCount(4);
  await expect(page.locator('[data-fish-map] [data-fish-spot="east"]')).toHaveCount(1);
  await expect(page.locator('[data-fish-town="bootybay"]')).toContainText('Booty Bay');
  await expect(page.locator('[data-fish-sources] a')).toHaveCount(7);
  // AH price from the scan, on the lure row.
  await expect(page.locator('[data-fish-bring="lures"] [data-fish-price="6533"]')).toContainText('12s 50c');
  await test.info().attach('fishing.png', { body: await page.screenshot({ fullPage: true, path: test.info().outputPath('fishing.png') }), contentType: 'image/png' });
  expect(errors).toEqual([]);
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
