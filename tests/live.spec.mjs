// Against the real project with the public (publishable) key and no sign-in:
// anon must read nothing and call nothing. No browser, no secrets.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const URL_ = html.match(/const SUPABASE_URL = '([^']+)'/)[1];
const KEY = html.match(/const SUPABASE_KEY = '([^']+)'/)[1];
const headers = { apikey: KEY };
const TABLES = ['members', 'characters', 'slots', 'owned', 'build_editors', 'join_requests'];

test('the project is up and the key is valid (so the checks below mean something)', async ({ request }) => {
  const r = await request.get(`${URL_}/auth/v1/settings`, { headers });
  expect(r.status(), 'paused project or bad key').toBe(200);
});

for (const t of TABLES) {
  test(`anon reads no rows from ${t}`, async ({ request }) => {
    const r = await request.get(`${URL_}/rest/v1/${t}?select=*&limit=5`, { headers });
    if (r.ok()) expect(await r.json()).toEqual([]);
    else expect(r.status()).toBeGreaterThanOrEqual(400);
  });
}

for (const fn of ['approve_member', 'remove_member']) {
  test(`anon cannot call ${fn}`, async ({ request }) => {
    const r = await request.post(`${URL_}/rest/v1/rpc/${fn}`, {
      headers: { ...headers, 'Content-Type': 'application/json' },
      data: { p_user_id: '00000000-0000-0000-0000-000000000000' },
    });
    expect(r.status()).toBeGreaterThanOrEqual(400);
  });
}
