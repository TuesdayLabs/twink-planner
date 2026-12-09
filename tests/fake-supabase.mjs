// Fake supabase-js, served by the tests in place of
// docs/vendor/supabase-js-<version>.js (page.route; helpers.mjs wraps it as a classic script setting window.supabase).
// It runs in the browser. Each test seeds window.__FAKE_SB__ with addInitScript:
//   { session: {user:{id, user_metadata}} | null,
//     tables: { members: [...], join_requests: [...], characters: [...], slots: [...], owned: [...], build_editors: [...] },
//     rpc: { approve_member: {data, error} }, errors: { 'members.select': {message} } }
// Every write and rpc call is recorded in window.__FAKE_SB__.writes.
// window.__FAKE_SB__.emit(table, payload) simulates a Realtime postgres_changes event.

const S = (window.__FAKE_SB__ ||= {});
S.tables ||= {};
S.writes ||= [];
S.rpc ||= {};
S.errors ||= {};
S.handlers ||= [];
S.authListeners ||= [];

const tick = () => new Promise(r => setTimeout(r, 0));
const table = name => (S.tables[name] ||= []);

class Query {
  constructor(name) { this.name = name; this.op = 'select'; this.filters = []; this.orderBy = null; this.payload = null; this.opts = null; }
  select() { if (this.op === 'select') this.op = 'select'; return this; }
  insert(v) { this.op = 'insert'; this.payload = v; return this; }
  upsert(v, o) { this.op = 'upsert'; this.payload = v; this.opts = o || null; return this; }
  update(v) { this.op = 'update'; this.payload = v; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.filters.push([c, v]); return this; }
  match(o) { Object.entries(o).forEach(([c, v]) => this.filters.push([c, v])); return this; }
  order(c) { this.orderBy = c; return this; }
  matches(row) { return this.filters.every(([c, v]) => row[c] === v); }
  async run() {
    await tick();
    const err = S.errors[`${this.name}.${this.op}`];
    if (err) return { data: null, error: err };
    const rows = table(this.name);
    if (this.op === 'select') {
      let out = rows.filter(r => this.matches(r)).map(r => ({ ...r }));
      if (this.orderBy) out.sort((a, b) => String(a[this.orderBy]).localeCompare(String(b[this.orderBy])));
      return { data: out, error: null };
    }
    S.writes.push({ table: this.name, op: this.op, payload: this.payload, filters: this.filters, opts: this.opts });
    if (this.op === 'insert' || this.op === 'upsert') {
      const uid = S.session && S.session.user && S.session.user.id;
      [].concat(this.payload).forEach(p => rows.push(this.name === 'join_requests' ? { user_id: uid, requested_at: new Date().toISOString(), ...p } : { ...p }));
    } else if (this.op === 'delete') {
      S.tables[this.name] = rows.filter(r => !this.matches(r));
    } else if (this.op === 'update') {
      rows.filter(r => this.matches(r)).forEach(r => Object.assign(r, this.payload));
    }
    return { data: null, error: null };
  }
  then(res, rej) { return this.run().then(res, rej); }
}

class Channel {
  constructor(name) { this.name = name; this.subs = []; }
  on(type, filter, cb) { this.subs.push({ type, filter, cb }); return this; }
  subscribe(cb) {
    S.handlers.push(this);
    setTimeout(() => cb && cb('SUBSCRIBED'), 0);
    return this;
  }
}

S.emit = (tableName, payload) => {
  S.handlers.forEach(ch => ch.subs
    .filter(s => s.type === 'postgres_changes' && (!s.filter.table || s.filter.table === tableName))
    .forEach(s => s.cb({ schema: 'public', table: tableName, eventType: 'UPDATE', ...payload })));
};

export function createClient() {
  return {
    from: name => new Query(name),
    async rpc(name, args) {
      await tick();
      S.writes.push({ rpc: name, args });
      return S.rpc[name] || { data: null, error: null };
    },
    channel: name => new Channel(name),
    removeChannel(ch) { S.handlers = S.handlers.filter(h => h !== ch); },
    auth: {
      async getSession() { await tick(); return { data: { session: S.session || null }, error: null }; },
      onAuthStateChange(cb) {
        S.authListeners.push(cb);
        setTimeout(() => cb('INITIAL_SESSION', S.session || null), 0);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signOut() {
        S.session = null;
        S.authListeners.forEach(cb => cb('SIGNED_OUT', null));
        return { error: null };
      },
      async signInWithOAuth(o) { S.writes.push({ oauth: o.provider }); return { data: {}, error: null }; },
    },
  };
}
