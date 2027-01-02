/* =========================================================================
   RAID LOOT (WoW P-138, 2027-01-01): what to soft reserve, for any spec, in any of the three raids. Owner: "how to
   triage all items from hyjal for all classes, so this is quicker next time", then "all 3 raids".

   Data: raid-loot.json (WoW repo's scripts/build-raid-loot.py): drops and drop counts per boss, and what each drop
   is worth to each spec over its pre-raid list. Classic WoW Forever's numbers under CC BY 4.0, so the credit line
   on this page is a licence term: keep it. Feral tank is ours, in points.

   How a reserve is picked (rlPlan): the set of N drops with the most expected gain, which is
   gain x drop chance x your chance to win the roll. Two drops for one slot don't both count in full: the second only
   matters when the first didn't come. Rivals are an estimate (rlDemand): each other spec splits its reserves over its
   own upgrades, mostly the best few, and that is scaled to the raid's size. A yes-or-no count swung the order too much.
   Rolling needs no reserve, so every other real upgrade is "Just roll".

   The top half is plain functions with no page in them: tools/reserve.mjs runs this same file for answers in chat.
   ========================================================================= */

const RL_RING = { finger: 1, trinket: 1 };       // two of each are worn, so two picks don't clash
const RL_SURVIVAL_NOISE = 5;                     // damage taken has no published margin; under 5 counts as no change
const RL_FEW_KILLS = 50;                         // fewer kills than this: the drop chance is a guess

// What a drop is worth to a spec: threat, damage or healing as published, or damage taken turned round for a tank.
function rlWorth(spec, g, aim) {
  const survival = aim === 'survival' && spec.kind === 'threat' && g[3] != null;
  return survival ? { gain: -g[3], noise: RL_SURVIVAL_NOISE, unit: 'damage/s avoided' } : { gain: g[0], noise: g[1], unit: spec.unit };
}

// Chance per kill. A few kills say little, so it leans toward 1 in 10 until there are many.
const rlChance = (seen, kills) => (seen + 1) / (kills + 10);

// Every drop from the picked bosses the spec has a number for. Something owned in a slot raises what the rest must beat.
function rlDrops(data, raid, spec, { bosses = null, have = [], aim = 'survival' } = {}) {
  const owned = {};
  for (const id of have) {
    const g = spec.gains[id];
    if (g) (owned[g[2]] ||= []).push(Math.max(0, rlWorth(spec, g, aim).gain));
  }
  const beat = slot => {
    const o = (owned[slot] || []).sort((a, b) => b - a);
    return RL_RING[slot] ? (o.length > 1 ? o[1] : 0) : (o[0] || 0);
  };
  const out = [];
  for (const b of raid.bosses) {
    if (bosses && !bosses.includes(b.id)) continue;
    for (const [id, seen, kills] of b.drops) {
      const g = spec.gains[id];
      if (!g) continue;
      const w = rlWorth(spec, g, aim), gain = w.gain - beat(g[2]);
      out.push({ id: String(id), boss: b.name, bossId: b.id, slot: g[2], twoHand: !!g[5], gain, noise: w.noise, unit: w.unit,
        seen, kills, chance: rlChance(seen, kills), owned: have.includes(String(id)), up: gain > 0 && gain >= w.noise, rivals: 0 });
    }
  }
  return out;
}

const rlClash = (a, b) => !RL_RING[a.slot] && (a.slot === b.slot
  || (a.twoHand && b.slot === 'offhand') || (b.twoHand && a.slot === 'offhand'));
const rlWin = d => d.chance / (1 + d.rivals);

// Expected gain of reserving all of these: best first, each one counting only when no better one for its slot came.
function rlExpected(set) {
  const s = [...set].sort((a, b) => b.gain - a.gain);
  return s.reduce((sum, d, i) => sum + d.gain * rlWin(d) * s.slice(0, i).reduce((p, e) => rlClash(d, e) ? p * (1 - rlWin(e)) : p, 1), 0);
}

function rlBestSet(drops, n) {
  const pool = drops.filter(d => d.up && !d.owned).sort((a, b) => b.gain * rlWin(b) - a.gain * rlWin(a)).slice(0, 14);
  let best = [], top = 0;
  const walk = (from, set) => {
    if (set.length) { const v = rlExpected(set); if (v > top + 1e-9) { top = v; best = [...set]; } }
    if (set.length === n) return;
    for (let i = from; i < pool.length; i++) walk(i + 1, [...set, pool[i]]);
  };
  walk(0, []);
  return best.sort((a, b) => b.gain * rlWin(b) - a.gain * rlWin(a));
}

// How a spec would likely spread n reserves: { item id: 0 to 1 }, by expected gain squared, so the best few lead.
function rlDemand(drops, n) {
  const up = drops.filter(d => d.up), w = up.map(d => (d.gain * d.chance) ** 2), sum = w.reduce((a, b) => a + b, 0);
  return Object.fromEntries(up.map((d, i) => [d.id, Math.min(1, n * w[i] / sum)]));
}

/* { reserve, backup, roll, skip, have }: every drop the spec can use from the picked bosses, in one of five lists.
   opts: bosses (ids, null = all), have (item ids), aim ('survival' or 'threat', tanks only), count (reserves each). */
function rlPlan(data, raidId, specId, opts = {}) {
  const raid = data.raids.find(r => r.id === raidId), spec = data.specs.find(s => s.id === specId);
  const n = opts.count || 2;
  const drops = rlDrops(data, raid, spec, opts);
  const wants = {};
  for (const s of data.specs) {
    if (s.id === specId) continue;
    for (const [id, share] of Object.entries(rlDemand(rlDrops(data, raid, s, { bosses: opts.bosses }), n))) {
      const w = wants[id] ||= { sum: 0, specs: [] };
      w.sum += share;
      if (share >= 0.25) w.specs.push(s.name);
    }
  }
  for (const d of drops) {
    const w = wants[d.id];
    d.rivalSpecs = w ? w.specs : [];
    d.rivals = w ? w.sum * raid.size / data.specs.length : 0;
  }
  const open = drops.filter(d => !d.owned);
  const reserve = rlBestSet(open, n);
  const backup = rlBestSet(open.filter(d => !reserve.includes(d)), n);
  const byGain = (a, b) => b.gain - a.gain;
  return {
    raid, spec, reserve, backup,
    roll: open.filter(d => d.up && !reserve.includes(d) && !backup.includes(d)).sort(byGain),
    skip: open.filter(d => !d.up).sort(byGain),
    have: drops.filter(d => d.owned).sort(byGain),
  };
}

const rlGain = d => `${d.gain < 0 ? '−' : '+'}${Math.abs(d.gain).toFixed(Math.abs(d.gain) < 10 ? 1 : 0)}`;
const rlDropText = d => d.kills < RL_FEW_KILLS ? `drop chance unknown (${d.kills} kills recorded)` : `${Math.max(1, Math.round(100 * d.seen / d.kills))}% drop`;

/* ---- the page ---------------------------------------------------------- */

const RL_STORE = 'twink-planner-raidloot-v1';
const RL_QUALITY = ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary'];
const RL_SLOT = { head: 'Head', neck: 'Neck', shoulder: 'Shoulder', back: 'Back', chest: 'Chest', wrist: 'Wrist', hands: 'Hands',
  waist: 'Waist', legs: 'Legs', feet: 'Feet', finger: 'Ring', trinket: 'Trinket', mainhand: 'Weapon', offhand: 'Off hand', ranged: 'Ranged or relic' };
let RL_DATA = 'idle';                            // raid-loot.json, or 'loading' / 'failed'
const RL_PAGE = 10;                              // rolls shown before "Show all"
let rlAllRolls = false;

// { raid, spec, count, aim, all, off: { raid: [boss ids unticked] }, have: { spec: [item ids] } }
function rlPrefs() {
  const base = { raid: 'hyjal-summit', spec: '', count: 2, aim: 'survival', all: false, off: { 'barrow-deeps': ['umbrinoth'] }, have: {} };
  try { return Object.assign(base, JSON.parse(localStorage.getItem(RL_STORE) || '{}')); } catch (e) { return base; }
}
function rlSet(patch) {
  const p = Object.assign(rlPrefs(), patch);
  try { localStorage.setItem(RL_STORE, JSON.stringify(p)); } catch (e) { /* private mode: nothing is remembered */ }
  if (!patch.have) rlAllRolls = false;
  renderRaidLoot();
}
// The spec picked here, else the open character's, else the first.
function rlSpecId(p) {
  const has = id => RL_DATA.specs.some(s => s.id === id);
  if (has(p.spec)) return p.spec;
  const ch = typeof CHARACTERS !== 'undefined' && state.char ? CHARACTERS[state.char] : null;
  const mine = ch && ch.spec ? `${{ feral_damage: 'feral' }[ch.spec] || ch.spec.replace(/_/g, '-')}-${ch.class}` : '';
  return has(mine) ? mine : RL_DATA.specs[0].id;
}
function rlToggleBosses(ids) {
  const p = rlPrefs(), off = new Set(p.off[p.raid] || []);
  const allOn = ids.every(i => !off.has(i));
  ids.forEach(i => allOn ? off.add(i) : off.delete(i));
  rlSet({ off: { ...p.off, [p.raid]: [...off] } });
}
function rlToggleHave(id) {
  const p = rlPrefs(), s = rlSpecId(p), have = p.have[s] || [];
  rlSet({ have: { ...p.have, [s]: have.includes(id) ? have.filter(x => x !== id) : [...have, id] } });
}
function rlCurrent() {
  const p = rlPrefs();
  const raid = RL_DATA.raids.find(r => r.id === p.raid) || RL_DATA.raids[0], specId = rlSpecId(p), off = p.off[raid.id] || [];
  const bosses = raid.bosses.map(b => b.id).filter(b => !off.includes(b));
  return { p, raid, bosses, plan: rlPlan(RL_DATA, raid.id, specId, { bosses, have: p.have[specId] || [], aim: p.aim, count: p.count }) };
}
async function rlCopy() {
  const { plan, raid } = rlCurrent();
  const line = d => `${RL_DATA.items[d.id].name} (${d.boss})`;
  const text = `${raid.name}, ${plan.spec.name}. Reserve: ${plan.reserve.map(line).join(', ') || 'nothing'}.`
    + (plan.backup.length ? ` Backup: ${plan.backup.map(line).join(', ')}.` : '');
  showToast(await copyText(text) ? 'Copied the picks' : 'Could not copy: select the text instead');
}

function rlLoad() {
  if (RL_DATA !== 'idle') return;
  RL_DATA = 'loading';
  fetchData('raid-loot.json').then(j => { RL_DATA = j && j.schema === 'raid-loot/1' ? j : 'failed'; })
    .catch(e => { RL_DATA = 'failed'; console.warn('Raid loot tab: raid-loot.json did not load.', e); })
    .then(renderRaidLoot);
}

function rlRowHTML(d, spec, tag) {
  const it = RL_DATA.items[d.id], q = RL_QUALITY[it.q] || 'common', piece = it.token && spec.tokens[d.id];
  const rivals = d.rivalSpecs.length;
  return `<li class="py-2.5 flex gap-3 items-start" data-rl-item="${d.id}" data-rl-tag="${tag}">
      ${iconImg(it.icon, 36, `icon-q-${q}`)}
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <a href="https://www.wowhead.com/forever/item=${d.id}" target="_blank" rel="noopener noreferrer" class="font-bold q-${q} hover:underline">${esc(it.name)}</a>
          <span class="chip text-slate-300">${RL_SLOT[d.slot] || esc(d.slot)}</span>
        </div>
        <div class="text-xs text-slate-300">${esc(d.boss)} · ${rlDropText(d)}</div>
        ${piece ? `<div class="text-[11px] text-slate-400">Turns into ${esc(piece[1])}, after a quest</div>` : ''}
        ${rivals && d.up ? `<div class="text-[11px] text-slate-400" title="${esc(d.rivalSpecs.join(', '))}">Also a top pick for ${rivals <= 3 ? esc(d.rivalSpecs.join(', ')) : `${rivals} other specs`}</div>` : ''}
      </div>
      <div class="text-right shrink-0">
        <div class="text-sm font-bold ${d.up ? 'text-emerald-300' : 'text-slate-400'}" data-rl-gain>${rlGain(d)}</div>
        <div class="text-[10px] text-slate-400">${esc(d.unit)}</div>
        <button type="button" onclick="rlToggleHave('${d.id}')" aria-pressed="${d.owned}" aria-label="I have ${esc(it.name)}"
          class="mt-1 px-2 py-0.5 rounded border text-[11px] ${d.owned ? 'border-wowgold text-wowgold' : 'border-wowborder text-slate-300 hover:border-wowgold/60'}">${d.owned ? 'Have it ✓' : 'Have it'}</button>
      </div>
    </li>`;
}

function renderRaidLoot() {
  const root = document.getElementById('rl-root');
  if (!root || state.view !== 'raidloot') return;
  rlLoad();
  if (typeof RL_DATA === 'string') {
    root.innerHTML = `<div class="panel p-4"><p class="text-sm text-slate-400" data-rl-status>${RL_DATA === 'failed' ? 'Raid loot did not load. Reload the page to try again.' : 'Loading raid loot…'}</p></div>`;
    return;
  }
  const { p, raid, bosses, plan } = rlCurrent(), spec = plan.spec;
  const on = 'border-wowgold text-wowgold bg-amber-500/10', offCls = 'border-wowborder text-slate-300 hover:border-wowgold/60';
  const sel = 'bg-obsidian border border-wowborder rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-wowgold';
  const pill = 'px-2.5 py-1 rounded-full text-xs font-semibold border';
  const wings = [...new Set(raid.bosses.map(b => b.wing))];
  const classes = [...new Set(RL_DATA.specs.map(s => s.class))];
  const list = (title, note, rows, tag, more = '') => rows.length ? `<div class="panel p-4" data-rl-list="${tag}">
      <h3 class="font-serif text-base font-bold text-wowgold">${title}</h3>${note ? `<p class="text-xs text-slate-400">${note}</p>` : ''}
      <ul class="divide-y divide-slate-800/70">${rows.map(d => rlRowHTML(d, spec, tag)).join('')}</ul>${more}</div>` : '';
  const rolls = rlAllRolls ? plan.roll : plan.roll.slice(0, RL_PAGE);
  const days = Math.round((Date.now() - new Date(RL_DATA.updated + 'T12:00:00Z')) / 86400000);
  const tank = spec.kind === 'threat';
  const than = spec.kind === 'rough'
    ? 'Rough: our own stat weights in points, not a simulation. No trinkets or idols.'
    : `Gains are over a full pre-raid set${spec.kind === 'healing' ? ', from a healing score rather than a simulation' : ', simulated'}. Tick "Have it" on raid pieces already worn.`;

  root.innerHTML = `
    <div class="panel p-4 space-y-3">
      <div>
        <h2 class="font-serif text-lg font-bold text-wowgold">Raid loot</h2>
        <p class="text-xs text-slate-400">What to soft reserve. Pick a spec and the bosses your raid kills.</p>
      </div>
      <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Raid">
        ${RL_DATA.raids.map(r => `<button type="button" onclick="rlSet({ raid: '${r.id}' })" aria-pressed="${r === raid}" data-rl-raid="${r.id}" class="${pill} ${r === raid ? on : offCls}">${esc(r.name)}</button>`).join('')}
      </div>
      <div class="flex flex-wrap items-center gap-2 text-xs text-slate-300">
        <select id="rl-spec" aria-label="Spec" onchange="rlSet({ spec: this.value })" class="${sel}">
          ${classes.map(c => `<optgroup label="${esc(c[0].toUpperCase() + c.slice(1))}">${RL_DATA.specs.filter(s => s.class === c).map(s => `<option value="${s.id}" ${s === spec ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>`).join('')}
        </select>
        <select id="rl-count" aria-label="Reserves each" onchange="rlSet({ count: +this.value })" class="${sel}">
          ${[1, 2, 3].map(n => `<option value="${n}" ${n === p.count ? 'selected' : ''}>${n} reserve${n > 1 ? 's' : ''} each</option>`).join('')}
        </select>
        ${tank ? `<select id="rl-aim" aria-label="Rank a tank by" onchange="rlSet({ aim: this.value })" class="${sel}">
          <option value="survival" ${p.aim === 'survival' ? 'selected' : ''}>Rank by survival</option><option value="threat" ${p.aim === 'threat' ? 'selected' : ''}>Rank by threat</option></select>` : ''}
        <button type="button" onclick="rlCopy()" id="rl-copy" class="px-2.5 py-1.5 rounded-lg border border-wowborder hover:border-wowgold text-xs">Copy picks</button>
      </div>
      ${raid.bosses.length > 1 ? `<div class="space-y-1.5" role="group" aria-label="Bosses killed">
        ${wings.map(w => { const bs = raid.bosses.filter(b => b.wing === w); return `<div class="flex flex-wrap items-center gap-1.5">
          ${w && bs.length > 1 ? `<button type="button" onclick='rlToggleBosses(${JSON.stringify(bs.map(b => b.id))})' class="text-[11px] text-slate-400 hover:text-wowgold underline decoration-dotted" data-rl-wing="${esc(w)}">${esc(w)}</button>` : ''}
          ${bs.map(b => `<button type="button" onclick="rlToggleBosses(['${b.id}'])" aria-pressed="${bosses.includes(b.id)}" data-rl-boss="${b.id}" class="${pill} ${bosses.includes(b.id) ? on : offCls + ' opacity-70'}">${esc(b.name)}</button>`).join('')}</div>`; }).join('')}
      </div>` : ''}
      <p class="text-[11px] text-slate-400" data-rl-note>${than}${tank && p.aim === 'survival' ? ' Survival is damage taken per second in the simulation.' : ''}</p>
    </div>
    ${plan.reserve.length ? list('Reserve', '', plan.reserve, 'reserve')
      : `<div class="panel p-4" data-rl-empty><p class="text-sm text-slate-300">${bosses.length ? 'No clear upgrade from these bosses, so save the reserve.' : 'Pick at least one boss.'}</p></div>`}
    ${list('Backup', 'If those are taken, or too many people want them.', plan.backup, 'backup')}
    ${list('Just roll', 'Real upgrades, but not worth a reserve. Biggest first.', rolls, 'roll', plan.roll.length > rolls.length
      ? `<button type="button" onclick="rlAllRolls = true; renderRaidLoot()" data-rl-more class="mt-2 text-xs text-wowgold hover:underline">Show all ${plan.roll.length}</button>` : '')}
    ${list('Already have', '', plan.have, 'have')}
    ${plan.skip.length ? `<label class="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer"><input id="rl-all" type="checkbox" ${p.all ? 'checked' : ''} onchange="rlSet({ all: this.checked })" class="accent-amber-500" /> Show ${plan.skip.length} drops that aren't a clear upgrade</label>` : ''}
    ${p.all ? list('Skip', 'No gain, or too small to tell from chance.', plan.skip, 'skip') : ''}
    <div class="panel p-4 text-[11px] text-slate-400 space-y-1">
      <p>Reserves are the picks with the most expected gain: the upgrade, times its drop chance, times your odds against the other specs likely to want it. Those odds are an estimate; check the real sheet.</p>
      <p data-rl-credit>${spec.kind === 'rough' ? 'Drop chances' : 'Gains and drop chances'}: <a href="${esc(spec.page || RL_DATA.credit.url)}" target="_blank" rel="noopener noreferrer" class="text-wowgold hover:underline">${esc(RL_DATA.credit.name)}</a>
        (<a href="${esc(RL_DATA.credit.licence_url)}" target="_blank" rel="noopener noreferrer" class="hover:underline">${esc(RL_DATA.credit.licence)}</a>), rounded and ranked by us. Updated ${esc(RL_DATA.updated)}${days > 14 ? `, <span class="text-amber-300">${days} days ago: check for a newer loot change</span>` : ''}.</p>
    </div>`;
}
