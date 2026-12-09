// supabase-js is pinned and served from this site (WoW P-7 (1), 2026-12-08). The bundle is the npm package's own
// dist/umd/supabase.js for the version in its file name; npm checked the tarball against the registry's sha512.
// This test pins its hash, so a changed file fails CI until the README's update steps are followed.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openPlanner, SCENARIOS } from './helpers.mjs';

const VENDOR = new URL('../docs/vendor/', import.meta.url);
const PINNED = { file: 'supabase-js-2.120.0.js', sha384: '52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV' };

test('the vendored supabase-js is the pinned file, and the page loads that one', async () => {
  const bundles = readdirSync(VENDOR).filter(f => /^supabase-js-.*\.js$/.test(f));
  expect(bundles).toEqual([PINNED.file]);
  const body = readFileSync(new URL(PINNED.file, VENDOR));
  expect(createHash('sha384').update(body).digest('base64')).toBe(PINNED.sha384);
  expect(body.toString('utf8')).toContain('2.120.0');
  const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  expect(page).toContain(`const SUPABASE_JS = 'vendor/${PINNED.file}';`);
});

test('the real bundle loads in the page and starts the client (database blocked, signed out)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/^https:\/\/[^/]*\.supabase\.co\//, route => route.abort());
  await page.route(/^https:\/\/render\.worldofwarcraft\.com\//, route => route.abort());
  await page.goto('/');
  await page.waitForFunction(() => typeof sb !== 'undefined' && sb && typeof sb.from === 'function' && typeof sb.channel === 'function');
  expect(await page.evaluate(() => typeof window.supabase.createClient)).toBe('function');
  await expect(page.locator('#login-overlay')).toBeVisible();
  await expect(page.locator('#login-overlay')).toContainText(/Discord/);
  expect(errors).toEqual([]);
});

test('no script comes from jsDelivr any more', async ({ page }) => {
  const cdn = [];
  page.on('request', r => { if (/cdn\.jsdelivr\.net/.test(r.url())) cdn.push(r.url()); });
  await openPlanner(page, SCENARIOS.member);
  expect(cdn).toEqual([]);
});
