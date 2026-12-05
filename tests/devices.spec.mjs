// Phones and tablets standard (P-19), checked on every device project:
// no sideways scroll, tap targets >= 44 px, inputs >= 16 px, tooltips reachable by tap,
// no text below 10 px, and one screenshot per tab kept as a CI artifact.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS } from './helpers.mjs';

const TABS = ['paperdoll', 'dungeon', 'checklist'];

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
}

for (const tab of TABS) {
  test.describe(`${tab} tab`, () => {
    test('never scrolls sideways', async ({ page }, info) => {
      await openTab(page, tab);
      const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      await info.attach(`${tab}.png`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      expect(sw, 'page width vs viewport').toBeLessThanOrEqual(iw);
    });

    test('tap targets are at least 44x44 px', async ({ page }, info) => {
      test.skip(!info.project.use.hasTouch, 'touch devices only');
      test.fail(true, 'P-19: small buttons, checkboxes and selects; flip when the page fix lands');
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

    test('inputs are at least 16 px (no iOS zoom)', async ({ page }, info) => {
      test.skip(!info.project.use.hasTouch, 'touch devices only');
      test.fail(tab !== 'dungeon', 'P-19: text-xs inputs and selects; flip when the page fix lands');
      await openTab(page, tab);
      const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]), select, textarea')]
        .filter(el => el.getBoundingClientRect().width > 0)
        .map(el => ({ id: el.id || el.tagName, px: parseFloat(getComputedStyle(el).fontSize) }))
        .filter(x => x.px < 16));
      expect(small).toEqual([]);
    });

    test('no visible text below 10 px', async ({ page }) => {
      test.fail(tab === 'paperdoll', 'P-20 (3): the 9 px obtained badge; flip when fixed');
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

test('item stats open on tap (no hover-only information)', async ({ page }, info) => {
  test.skip(!info.project.use.hasTouch, 'touch devices only');
  test.fail(true, 'P-19: tooltips open only on mouse hover; flip when the tap openers land');
  await openTab(page, 'paperdoll');
  const opener = page.getByRole('button', { name: /^Show stats/ }).first();
  await opener.tap({ timeout: 3000 });
  await expect(page.locator('#wow-tooltip')).toBeVisible();
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
});
