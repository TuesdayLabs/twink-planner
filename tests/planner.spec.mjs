// UI logic against the mocked Supabase: sign-in states, read-only guards, approvals,
// live updates, escaping of member-supplied text, and a clean console.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, writes, NEWBIE } from './helpers.mjs';

test('signed out: the login overlay offers Discord sign-in', async ({ page }) => {
  await openPlanner(page, SCENARIOS.signedOut, { waitFor: 'none' });
  await expect(page.getByRole('button', { name: 'Sign in with Discord' })).toBeVisible();
  await expect(page.locator('#login-overlay')).toBeVisible();
});

test('non-member: Ask to join files a join request', async ({ page }) => {
  await openPlanner(page, SCENARIOS.nonMember, { waitFor: 'none' });
  const ask = page.getByRole('button', { name: 'Ask to join' });
  await expect(ask).toBeVisible();
  await ask.click();
  await expect.poll(() => writes(page)).toContainEqual(expect.objectContaining({ table: 'join_requests', op: 'insert' }));
  await expect(page.getByRole('button', { name: 'Withdraw my request' })).toBeVisible();
  await expect(page.locator('#login-overlay')).toBeVisible();   // still no planner until approved
});

test('member: planner shows; another member\'s build is read-only', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await expect(page.locator('#view-paperdoll')).toBeVisible();
  // Default build is the priest, owned by Owner: read-only for Friend.
  await expect(page.locator('#access-badge')).toHaveText('Read-only');
  await page.locator('#btn-level-toggle').click();
  await expect(page.locator('#toast')).toContainText('Read-only');
  expect(await writes(page)).toEqual([]);
  // Friend's own build is editable, and an edit is written.
  await page.locator('#btn-char-warrior').click();
  await expect(page.locator('#access-badge')).toHaveText('You can edit');
  await page.locator('#btn-level-toggle').click();
  await expect.poll(() => writes(page)).toContainEqual(expect.objectContaining({ table: 'characters', op: 'update' }));
});

test('admin with one request: Group count is 1 and Approve calls approve_member', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await expect(page.locator('#group-pending')).toHaveText('1');
  await page.locator('#btn-group').click();
  await expect(page.locator('#group-body')).toContainText('Newbie');
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect.poll(() => writes(page)).toContainEqual({ rpc: 'approve_member', args: { p_user_id: NEWBIE } });
});

test('realtime: a change from another member re-renders the page', async ({ page }) => {
  await openPlanner(page, SCENARIOS.member);
  await expect(page.locator('#sync-status')).toContainText('Live');
  await page.evaluate(() => window.__FAKE_SB__.emit('characters', { new: { id: 'priest', name: 'Renamed Build', level: 18, owner_id: 'u-owner-0000' } }));
  await expect(page.locator('#btn-char-priest')).toContainText('Renamed Build');
  await page.evaluate(() => window.__FAKE_SB__.emit('slots', { new: { char_id: 'priest', slot: 'head', equipped_item: 'pristine_circlet', enchant: 'none' } }));
  await expect(page.locator('#inspector-body').locator('div', { hasText: /^\s*Pristine Circlet/ }).first()).toBeVisible();
  await expect(page.locator('#inspector-body')).toContainText('EQUIPPED');
});

test('escaping: hostile names render as text, never as markup', async ({ page }) => {
  await openPlanner(page, SCENARIOS.hostile);
  await page.locator('#btn-group').click();
  await expect(page.locator('#group-body')).toContainText('<img src=x');
  await expect(page.locator('img')).toHaveCount(0);
  await expect(page.locator('#btn-char-warrior')).toContainText('<img');
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

test('console: no errors on load', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});
