// UI logic against the mocked Supabase: sign-in states, read-only guards, approvals,
// live updates, escaping of member-supplied text, and a clean console.
import { test, expect } from '@playwright/test';
import { openPlanner, SCENARIOS, writes, NEWBIE, openView, pickCharacter } from './helpers.mjs';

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
  await expect(page.locator('#view-home')).toBeVisible();   // a new visitor lands on Home
  await openView(page, 'paperdoll');
  // The priest belongs to Owner: read-only for Friend.
  await pickCharacter(page, 'priest');
  await expect(page.locator('#access-badge')).toHaveText('Read-only');
  await page.locator('#btn-level-toggle').click();
  await expect(page.locator('#toast')).toContainText('Read-only');
  // Nothing written. The one call allowed is the addon sync's status read on load (P-100), which writes nothing.
  expect((await writes(page)).filter(w => w.rpc !== 'addon_sync_status')).toEqual([]);
  // Friend's own build is editable, and an edit is written.
  await pickCharacter(page, 'warrior');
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
  await openView(page, 'paperdoll');
  await pickCharacter(page, 'priest');
  await page.evaluate(() => window.__FAKE_SB__.emit('slots', { new: { char_id: 'priest', slot: 'head', equipped_item: 'spellbinders_hood', enchant: 'none' } }));
  await expect(page.locator('#inspector-body').locator('div', { hasText: /^\s*Spellbinder's Hood/ }).first()).toBeVisible();
  await expect(page.locator('#inspector-body')).toContainText('IN PLAN');
});

test('escaping: hostile names render as text, never as markup', async ({ page }) => {
  await openPlanner(page, SCENARIOS.hostile);
  await page.locator('#btn-group').click();
  await expect(page.locator('#group-body')).toContainText('<img src=x');
  await expect(page.locator('img:not([data-icon])')).toHaveCount(0);   // item icons carry data-icon; nothing else is an image
  await expect(page.locator('#btn-char-warrior')).toContainText('<img');
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

test('P-20: admin sees a gold banner for waiting requests; Review opens Group', async ({ page }) => {
  await openPlanner(page, SCENARIOS.admin);
  await expect(page.locator('#join-banner')).toBeVisible();
  await expect(page.locator('#join-banner-text')).toHaveText('1 person waiting to join');
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.locator('#group-overlay')).toBeVisible();
  await expect(page.locator('#group-body')).toContainText('Newbie');
  // Request time is 12-hour: 20:00 UTC is 1:00 PM in America/Denver.
  await expect(page.locator('#group-body')).toContainText('asked Dec 4, 1:00 PM');
});

test('P-20: a non-admin never sees the banner (the page asks for requests only as admin)', async ({ page }) => {
  const s = SCENARIOS.member();
  s.tables.join_requests = [{ user_id: NEWBIE, display_name: 'Newbie', account_label: 'x', requested_at: '2026-12-04T20:00:00Z' }];
  await openPlanner(page, s);
  await expect(page.locator('#join-banner')).toBeHidden();
  await expect(page.locator('#group-pending')).toBeHidden();
});

test('P-20: sync stamp is 12-hour and moves on a Realtime event', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-04T21:20:00-07:00'));   // project timezone is America/Denver
  await openPlanner(page, SCENARIOS.member);
  const stamp = page.locator('#sync-time');
  await expect(stamp).toHaveText('Live data synced 9:20 PM');
  await page.clock.setFixedTime(new Date('2026-12-04T09:05:00-07:00'));
  await page.evaluate(() => window.__FAKE_SB__.emit('owned', { eventType: 'INSERT', new: { char_id: 'warrior', item_id: 'x' } }));
  await expect(stamp).toHaveText('Live data synced 9:05 AM');
});

test('P-43: Export for the in-game addon downloads class, picks as client ids and looted ids, no account data', async ({ page }) => {
  const s = SCENARIOS.admin();
  s.tables.join_requests = [];
  s.tables.owned = [{ char_id: 'priest', item_id: 'battle_healers_cloak' }];
  await openPlanner(page, s);
  await expect.poll(() => page.evaluate(() => !!INV && INV.size > 0)).toBe(true);
  await page.locator('#btn-user').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export for the in-game addon' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('wow-forever-twink-addon.json');
  // Set ADDON_EXPORT_OUT to keep the file, e.g. to try the WoW repo's build-companion-data.py on real page output.
  if (process.env.ADDON_EXPORT_OUT) await download.saveAs(process.env.ADDON_EXPORT_OUT);
  const text = await readUtf8(await download.createReadStream());
  const doc = JSON.parse(text);
  expect(doc).toMatchObject({ format: 'twink-planner-addon', schema: 1 });
  expect(doc.client_build).toMatch(/^1\.\d+/);
  const priest = doc.builds.find(b => b.id === 'priest'), warrior = doc.builds.find(b => b.id === 'warrior');
  expect(priest).toMatchObject({ name: 'Pastor Bedtime', class: 'priest', race: 'undead', level: 18, mode: 'twink', mine: true });
  expect(warrior).toMatchObject({ class: 'warrior', mine: false });
  const back = priest.targets.find(t => t.slot === 'back');
  expect(back).toMatchObject({ pick: 'battle_healers_cloak', name: "Battle Healer's Cloak", have: true });
  expect(typeof back.item).toBe('number');
  expect(priest.looted).toEqual([back.item]);
  // Every pick is either a client id or marked unverified, never both or neither.
  for (const t of priest.targets) expect(typeof t.item === 'number').toBe(!t.unverified);
  expect(text).not.toMatch(/u-owner|u-friend|@/);
});

async function readUtf8(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

test('console: no errors on load', async ({ page }) => {
  const { errors } = await openPlanner(page, SCENARIOS.member);
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});
