// Shared fixtures for the mocked tests: who is signed in and what the database holds.
// The page is never changed for tests; only the supabase-js import is swapped.
import { readFileSync } from 'node:fs';

// The page loads the pinned bundle from docs/vendor/ as a classic script that sets window.supabase (P-7 (1)), so
// the fake is served at that path with its one export turned into the same global.
export const SUPABASE_JS = /\/vendor\/supabase-js-[\d.]+\.js$/;
const FAKE_MODULE = readFileSync(new URL('./fake-supabase.mjs', import.meta.url), 'utf8');
if (!/^export function createClient\(/m.test(FAKE_MODULE)) throw new Error('fake-supabase.mjs must export createClient');
const FAKE = '(function () {\n' + FAKE_MODULE.replace(/^export function createClient\(/m, 'function createClient(') +
  '\nwindow.supabase = { createClient };\n})();\n';

export const OWNER = 'u-owner-0000';
export const FRIEND = 'u-friend-0000';
export const NEWBIE = 'u-newbie-0000';

const user = (id, name) => ({ id, user_metadata: { full_name: name } });
const T0 = '2026-12-04T20:00:00Z';

function baseTables() {
  return {
    members: [
      { user_id: OWNER, display_name: 'Owner', is_admin: true, added_at: '2026-12-01T00:00:00Z' },
      { user_id: FRIEND, display_name: 'Friend', is_admin: false, added_at: '2026-12-02T00:00:00Z' },
    ],
    characters: [
      { id: 'priest', name: 'Pastor Bedtime', level: 18, owner_id: OWNER },
      { id: 'warrior', name: 'Tauren Warrior', level: 19, owner_id: FRIEND },
    ],
    slots: [],
    owned: [],
    build_editors: [],
    join_requests: [],
  };
}

export const SCENARIOS = {
  signedOut: () => ({ session: null, tables: baseTables() }),
  nonMember: () => ({ session: { user: user(NEWBIE, 'Newbie') }, tables: baseTables() }),
  member: () => ({ session: { user: user(FRIEND, 'Friend') }, tables: baseTables() }),
  admin: () => {
    const t = baseTables();
    t.join_requests = [{ user_id: NEWBIE, display_name: 'Newbie', account_label: 'newbie_discord', requested_at: T0 }];
    return { session: { user: user(OWNER, 'Owner') }, tables: t };
  },
  hostile: () => {
    const t = baseTables();
    const evil = '<img src=x onerror="window.__pwned=1">';
    t.members[1].display_name = 'Friend' + evil;
    t.characters[1].name = 'Build' + evil;
    t.join_requests = [{ user_id: NEWBIE, display_name: 'Req' + evil, account_label: 'acct' + evil, requested_at: T0 }];
    return { session: { user: user(OWNER, 'Owner') }, tables: t };
  },
};

/** Route the supabase-js import to the fake, block the real project, seed fixtures, open the page. */
export async function openPlanner(page, scenario, { waitFor = 'planner', url = '/' } = {}) {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));

  await page.route(SUPABASE_JS, route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    body: FAKE,
  }));
  await page.route(/^https:\/\/[^/]*\.supabase\.co\//, route => route.abort());
  // Item icons come from Blizzard's icon server; tests never reach it (a 1x1 PNG stands in).
  await page.route(/^https:\/\/render\.worldofwarcraft\.com\//, route => route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));

  const seed = typeof scenario === 'function' ? scenario() : scenario;
  await page.addInitScript(s => { window.__FAKE_SB__ = s; }, seed);
  await page.goto(url);
  if (waitFor === 'planner') await page.locator('#login-overlay').waitFor({ state: 'hidden' });
  return { errors };
}

export const writes = page => page.evaluate(() => window.__FAKE_SB__.writes);

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** Open a section by its tab: home, paperdoll (Gear), dungeon, checklist, items. */
export async function openView(page, view) {
  await page.locator(`#tab-${view}`).click();
  await page.locator(`#view-${view}`).waitFor({ state: 'visible' });
}

/** Switch character through the header's switcher menu. */
export async function pickCharacter(page, id) {
  await page.locator('#char-switcher').click();
  await page.locator(`#btn-char-${id}`).click();
}
