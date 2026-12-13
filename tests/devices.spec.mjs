// Phones and tablets standard (P-19), checked on every device project:
// no sideways scroll, tap targets >= 44 px, inputs >= 16 px, tooltips reachable by tap,
// no text below 10 px, and one screenshot per tab kept as a CI artifact.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS } from './helpers.mjs';

const TABS = ['home', 'paperdoll', 'dungeon', 'checklist', 'enchanting', 'crafting', 'consumables', 'items'];
// Consumables (P-87) print each effect in the row itself, so there is no stats button to tap.
const WITH_ITEM_STATS = TABS.filter(t => t !== 'home' && t !== 'consumables' && t !== 'enchanting');   // Enchanting lists enchants, not items (P-114)

// Signed-in member who owns the priest and has looted one item (so the obtained badge shows).
const scenario = () => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.owned = [{ char_id: 'priest', item_id: 'lucky_fishing_hat' }];
  return s;
};

async function openTab(page, tab) {
  await openPlanner(page, scenario);
  await page.locator(`#tab-${tab}`).click();
  await expect(page.locator(`#view-${tab}`)).toBeVisible();
  // Crafting draws its lists only once items and recipes load (P-79); check the drawn tab, not the loading line.
  if (tab === 'crafting') await page.locator('#craft-make-list li').first().waitFor();
  if (tab === 'enchanting') await page.locator('[data-ench-slot]').first().waitFor();
  if (tab === 'consumables') await page.locator('[data-cons]').first().waitFor();
}

for (const tab of TABS) {
  test.describe(`${tab} tab`, () => {
    test('never scrolls sideways', async ({ page }, info) => {
      await openTab(page, tab);
      // Compare with the device's own width, not innerWidth: mobile browsers widen the layout
      // viewport to fit oversized content, so innerWidth grows with the very bug we look for.
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      await info.attach(`${tab}.png`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      expect(sw, 'page width vs device width').toBeLessThanOrEqual(info.project.use.viewport.width);
    });

    test('tap targets are at least 44x44 px', async ({ page }, info) => {
      test.skip(!info.project.use.hasTouch, 'touch devices only');
      await openTab(page, tab);
      const small = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('button, select, input, a[href], [role=button]')) {
          const target = el.closest('label') || el;
          const r = target.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
          if (r.width < 44 || r.height < 44) out.push(`${el.tagName.toLowerCase()}#${el.id || ''} "${(target.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        return out;
      });
      expect(small, small.join('\n')).toEqual([]);
    });

    test('button labels fit inside their buttons (no overlapping text)', async ({ page }) => {
      await openTab(page, tab);
      const clipped = await page.evaluate(() => [...document.querySelectorAll('button')]
        .filter(b => b.getClientRects().length && b.scrollWidth > b.clientWidth + 1)
        .map(b => `"${b.textContent.trim().slice(0, 30)}" ${b.scrollWidth}>${b.clientWidth}`));
      expect(clipped, clipped.join('\n')).toEqual([]);
    });

    test('inputs are at least 16 px (no iOS zoom)', async ({ page }, info) => {
      test.skip(!info.project.use.hasTouch, 'touch devices only');
      await openTab(page, tab);
      const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]), select, textarea')]
        .filter(el => el.getBoundingClientRect().width > 0)
        .map(el => ({ id: el.id || el.tagName, px: parseFloat(getComputedStyle(el).fontSize) }))
        .filter(x => x.px < 16));
      expect(small).toEqual([]);
    });

    test('no visible text below 10 px', async ({ page }) => {
      await openTab(page, tab);
      const tiny = await page.evaluate(() => {
        const out = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const n = walk.currentNode, el = n.parentElement;
          if (!n.textContent.trim() || !el || !el.getClientRects().length) continue;
          const px = parseFloat(getComputedStyle(el).fontSize);
          if (px < 10) out.push(`${px}px "${n.textContent.trim().slice(0, 20)}"`);
        }
        return out;
      });
      expect(tiny).toEqual([]);
    });
  });
}

for (const tab of WITH_ITEM_STATS) {
  test(`${tab}: item stats open on tap and close on an outside tap`, async ({ page }, info) => {
    test.skip(!info.project.use.hasTouch, 'touch devices only');
    await openTab(page, tab);
    const tip = page.locator('#wow-tooltip');
    const opener = page.getByRole('button', { name: /^Show stats for / }).first();
    await opener.scrollIntoViewIfNeeded();
    await opener.tap();
    await expect(tip).toBeVisible();
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    const box = await tip.boundingBox();
    expect(box.x, 'sheet inside the screen').toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(info.project.use.viewport.width + 1);
    if (tab === 'paperdoll') await info.attach('tooltip-open.png', { body: await page.screenshot(), contentType: 'image/png' });
    await page.locator('header h1').tap();
    await expect(tip).toBeHidden();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
  });
}

test('keyboard: Enter opens item stats, Escape closes and returns focus', async ({ page }) => {
  await openTab(page, 'checklist');
  const opener = page.getByRole('button', { name: /^Show stats for / }).first();
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#wow-tooltip')).toBeVisible();
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#wow-tooltip')).toBeHidden();
  await expect(opener).toBeFocused();
});

test('the stats button does not equip or select the item it sits on', async ({ page }) => {
  await openTab(page, 'paperdoll');
  const card = page.locator('#inspector-body [onclick^="equipItem"]').filter({ hasNotText: 'IN PLAN' }).first();
  await card.getByRole('button', { name: /^Show stats for / }).click();
  await expect(page.locator('#wow-tooltip')).toBeVisible();
  expect(await page.evaluate(() => window.__FAKE_SB__.writes.filter(w => w.table === 'slots').length)).toBe(0);
});
