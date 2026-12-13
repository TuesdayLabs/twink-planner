// P-100: Sync the addon on your PC. Once a member links a sync, the page uploads the same string Copy for the addon
// makes (PCP1:<adler32 hex>:<base64 JSON>) whenever the plan changes; the WoW repo's scripts/planner-sync.py fetches
// it with the token. Nothing is uploaded for a member who never linked one.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, writes } from './helpers.mjs';

const TOKEN = 'pcs_' + '0123456789abcdef'.repeat(4);
const ROW = { token_made: '2026-12-12T20:00:00Z', token_used: null, exported_at: null, updated_at: null };

const puts = async page => (await writes(page)).filter(w => w.rpc === 'addon_sync_put');
const decode = text => {
  const m = /^PCP1:([0-9a-f]{8}):([A-Za-z0-9+/]+={0,2})$/.exec(text);
  expect(m, 'a PCP1 string').not.toBeNull();
  return JSON.parse(Buffer.from(m[2], 'base64').toString('utf8'));
};
const scenario = linked => () => ({
  ...SCENARIOS.admin(),
  rpc: { addon_sync_status: { data: linked ? [ROW] : [], error: null }, addon_sync_put: { data: true, error: null } },
});

test('sync: nothing is uploaded until a token is made; then the plan goes up as a PCP1 string', async ({ page }) => {
  const { errors } = await openPlanner(page, scenario(false));
  await page.waitForFunction(() => window.__FAKE_SB__.writes.some(w => w.rpc === 'addon_sync_status'));
  await page.waitForTimeout(800);
  expect(await puts(page)).toHaveLength(0);

  await page.locator('#btn-user').click();
  await page.getByRole('menuitem', { name: 'Sync the addon on your PC' }).click();
  const dlg = page.locator('#addon-sync-overlay');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Not linked');
  await expect(page.locator('#addon-sync-unlink')).toBeHidden();

  // The server makes the token and from then on reports the sync as linked.
  await page.evaluate(({ tok, row }) => {
    window.__FAKE_SB__.rpc.addon_sync_link = { data: tok, error: null };
    window.__FAKE_SB__.rpc.addon_sync_status = { data: [row], error: null };
  }, { tok: TOKEN, row: ROW });
  await page.locator('#addon-sync-link').click();
  await expect(page.locator('#addon-sync-token')).toHaveValue(TOKEN);
  await expect(dlg).toContainText('Linked');
  await expect(page.locator('#addon-sync-link')).toHaveText('Make a new token (the old one stops)');

  await page.waitForFunction(() => window.__FAKE_SB__.writes.some(w => w.rpc === 'addon_sync_put'));
  const [put] = await puts(page);
  const doc = decode(put.args.p_payload);
  expect(doc.format).toBe('planner-companion');
  expect(doc.schema).toBe(1);
  expect(put.args.p_exported).toBe(doc.exported);
  expect(doc.builds.map(b => b.id).sort()).toEqual(['priest', 'warrior']);
  expect(doc.builds.find(b => b.id === 'priest').mine).toBe(true);

  // Closing the dialog drops the token from the page.
  await page.locator('#addon-sync-overlay [aria-label="Close"]').click();
  await expect(dlg).toBeHidden();
  expect(await page.locator('#addon-sync-token').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('sync: a linked member uploads once on load, not on unrelated events, and again when the plan changes', async ({ page }) => {
  const { errors } = await openPlanner(page, scenario(true));
  await page.waitForFunction(() => window.__FAKE_SB__.writes.some(w => w.rpc === 'addon_sync_put'));
  expect(await puts(page)).toHaveLength(1);

  // A Realtime event that changes no plan (a join request) uploads nothing.
  await page.evaluate(() => window.__FAKE_SB__.emit('join_requests', { new: { user_id: 'x' } }));
  await page.waitForTimeout(6000);
  expect(await puts(page)).toHaveLength(1);

  // A plan change from another device uploads again, after the debounce.
  await page.evaluate(() => window.__FAKE_SB__.emit('characters', {
    new: { id: 'priest', name: 'Pastor Bedtime', level: 17, owner_id: 'u-owner-0000' } }));
  await page.waitForFunction(() => window.__FAKE_SB__.writes.filter(w => w.rpc === 'addon_sync_put').length === 2,
    null, { timeout: 15000 });
  const second = (await puts(page))[1];
  expect(decode(second.args.p_payload).builds.find(b => b.id === 'priest').level).toBe(17);
  expect(errors).toEqual([]);
});

test('sync: unlink, and a malformed token answer is refused', async ({ page }) => {
  const { errors } = await openPlanner(page, scenario(true));
  await page.locator('#btn-user').click();
  await page.getByRole('menuitem', { name: 'Sync the addon on your PC' }).click();
  await expect(page.locator('#addon-sync-overlay')).toContainText('Linked');

  await page.evaluate(() => { window.__FAKE_SB__.rpc.addon_sync_link = { data: '<img src=x onerror="window.__pwned=1">', error: null }; });
  await page.locator('#addon-sync-link').click();
  await expect(page.locator('#toast')).toContainText('Could not make a token');
  await expect(page.locator('#addon-sync-token-box')).toBeHidden();

  await page.evaluate(() => { window.__FAKE_SB__.rpc.addon_sync_status = { data: [], error: null }; });
  await page.locator('#addon-sync-unlink').click();
  await expect(page.locator('#addon-sync-overlay')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('Sync unlinked');
  expect((await writes(page)).some(w => w.rpc === 'addon_sync_unlink')).toBe(true);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('sync: a member who never links uploads nothing, whatever changes', async ({ page }) => {
  const { errors } = await openPlanner(page, scenario(false));
  await page.evaluate(() => window.__FAKE_SB__.emit('characters', {
    new: { id: 'priest', name: 'Pastor Bedtime', level: 17, owner_id: 'u-owner-0000' } }));
  await page.waitForTimeout(6500);
  expect(await puts(page)).toHaveLength(0);
  expect(errors).toEqual([]);
});
