// P-1 (4): an anon client (public key, no sign-in) must receive no Realtime events.
// Run: node tests/anon-realtime.mjs [seconds]   (no dependencies; Node 22+ has WebSocket)
// While it listens, make a write as admin (FUTURE_WORK P-1 has the exact SQL: insert and delete
// a throwaway `owned` row). Pass = no event carries row data. Seen 2026-12-04: the join is accepted
// and notices do arrive, but INSERT comes as "Error 401: Unauthorized" with an empty record and
// DELETE with an empty old_record (table and time only; README "What we've verified").
// Prints field names and counts only, never row contents.
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const URL_ = html.match(/const SUPABASE_URL = '([^']+)'/)[1];
const KEY = html.match(/const SUPABASE_KEY = '([^']+)'/)[1];
const SECONDS = Number(process.argv[2] || 90);
const TABLES = ['members', 'join_requests', 'characters', 'slots', 'owned', 'build_editors'];

const ws = new WebSocket(`${URL_.replace('https://', 'wss://')}/realtime/v1/websocket?apikey=${encodeURIComponent(KEY)}&vsn=1.0.0`);
let ref = 0, joinStatus = 'no reply', changes = 0;
const send = (topic, event, payload) => ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref), join_ref: '1' }));

ws.addEventListener('open', () => {
  send('realtime:anon-check', 'phx_join', {
    config: { broadcast: { self: false }, presence: { key: '' }, postgres_changes: TABLES.map(table => ({ event: '*', schema: 'public', table })) },
  });
  console.log(`connected; listening ${SECONDS}s on ${TABLES.length} tables`);
});
const hb = setInterval(() => ws.readyState === 1 && send('phoenix', 'heartbeat', {}), 25000);

ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.event === 'phx_reply' && m.topic === 'realtime:anon-check' && joinStatus === 'no reply') {
    joinStatus = m.payload.status + (m.payload.response && m.payload.response.reason ? ` (${m.payload.response.reason})` : '');
    console.log('join reply:', joinStatus);
  } else if (m.event === 'system') {
    console.log('system:', m.payload.status, String(m.payload.message || '').slice(0, 120));
  } else if (m.event === 'postgres_changes') {
    // Field NAMES and how many carry a value; never the values themselves.
    const d = m.payload.data || {};
    const shape = r => r && typeof r === 'object' ? `${Object.keys(r).join(',') || '(empty)'} [${Object.values(r).filter(v => v !== null && v !== '').length} non-empty]` : String(r);
    const leaked = [d.record, d.old_record].some(r => r && Object.values(r).some(v => v !== null && v !== ''));
    if (leaked) changes++;
    console.log(`event: ${d.table} ${d.type}; errors=${JSON.stringify(d.errors ?? null)}; record=${shape(d.record)}; old_record=${shape(d.old_record)}; ${leaked ? 'CARRIES DATA' : 'no data'}`);
  } else if (m.event === 'phx_error' || m.event === 'phx_close') {
    console.log('channel:', m.event);
  }
});
ws.addEventListener('error', () => console.log('socket error'));

setTimeout(() => {
  clearInterval(hb);
  ws.close();
  console.log(`RESULT: join=${joinStatus}; events carrying row data=${changes}; ${changes === 0 ? 'PASS' : 'FAIL: anon received data'}`);
  process.exit(changes === 0 ? 0 : 1);
}, SECONDS * 1000);
