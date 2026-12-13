/* =========================================================================
   PROFESSIONS (WoW P-107, 2026-12-13): every recipe of a profession at any skill, with what it earns at the
   auction house. Owner: "a singular profession page that shows all and you can filter by professions", kept in
   step with the AH prices. Phase 1 was Blacksmithing; phase 2 (2026-12-13) added every profession with recipes.
   An enchant (item null in crafts.json) makes nothing to sell: its row compares the mats with the scroll that casts
   the same enchant at the AH (the P-98 route), and Sellable only hides it.

   Data: crafts.json (scripts/build-crafts.py, client data: product, reagents, skill, cooldown, the plan with the
   skill to learn it and its specialization) and prices.json (scripts/build-prices.py, the owner's Auctionator
   scans: last minimum buyout, how many were up, and for crafted products the daily lows of the last scan days).
   Profit is worked out here, so a new scan plus build-prices.py updates the page with nothing else rebuilt.

   A classic script loaded before the page's main script: it only defines things. Everything it calls (esc,
   state, iconImg, fetchData, daysAgo, ...) lives in index.html and is looked up when renderProfessions runs.
   Not tied to a character: the filters are a view setting saved on this device.
   ========================================================================= */

const PROF_STORE = 'twink-planner-professions-v1';
const PROF_AH_CUT = 0.05;                 // the auction house keeps 5% of a sale
const PROF_PAGE = 40;
const PROF_DEFAULTS = { profs: [], min: 0, max: 300, spec: '', sellable: true, profitable: false, steady: false, q: '', sort: 'profit' };
let PROF_DATA = 'idle';                   // crafts.json, or 'loading' / 'failed'
let PROF_PRICES = 'idle';                 // prices.json, or null when it didn't load
let profShown = PROF_PAGE;

function profPrefs() {
  try { return Object.assign({}, PROF_DEFAULTS, JSON.parse(localStorage.getItem(PROF_STORE) || '{}')); }
  catch (e) { return Object.assign({}, PROF_DEFAULTS); }
}
function profSet(patch) {
  const p = Object.assign(profPrefs(), patch);
  try { localStorage.setItem(PROF_STORE, JSON.stringify(p)); } catch (e) { /* private mode: still works this visit */ }
  profShown = PROF_PAGE;
  renderProfessions();
}
function profToggle(name) {
  const p = profPrefs(), on = p.profs.includes(name);
  profSet({ profs: on ? p.profs.filter(x => x !== name) : [...p.profs, name] });
}

function profLoad() {
  if (PROF_DATA !== 'idle') return;
  PROF_DATA = 'loading';
  Promise.allSettled([fetchData('crafts.json'), fetchData('prices.json')]).then(([c, p]) => {
    PROF_DATA = c.status === 'fulfilled' ? c.value : 'failed';
    PROF_PRICES = p.status === 'fulfilled' ? p.value : null;
    if (c.status !== 'fulfilled') console.warn('Professions tab: crafts.json did not load.', c.reason);
    if (p.status !== 'fulfilled') console.warn('Professions tab: AH prices did not load.', p.reason);
    renderProfessions();
  });
}

const profPrice = id => (PROF_PRICES && PROF_PRICES.prices && PROF_PRICES.prices[String(id)]) || null;

// Copper as gold text, with a sign for profits.
function profMoney(cp, signed = false) {
  const neg = cp < 0, v = Math.round(Math.abs(cp));
  const g = Math.floor(v / 10000), s = Math.floor(v / 100) % 100, c = v % 100;
  const t = g ? `${g.toLocaleString()}g ${s}s` : s ? `${s}s ${c}c` : `${c}c`;
  return (neg ? '−' : signed ? '+' : '') + t;
}

const profIsEnchant = r => r.item == null && r.enchant != null;

// The skill a recipe needs: its plan's learn skill when client data has one, else yellow (never above the real
// figure: a trainer recipe is learnable at or below yellow).
const profSkill = r => (r.plan && r.plan.learn) || r.yellow || 0;

// Steady, falling or rising: the newest daily low against the median of the days before it.
function profTrend(e) {
  const d = (e && e.d) || [];
  if (d.length < 3) return { tag: 'thin', text: d.length ? `${d.length} scan day${d.length > 1 ? 's' : ''} only` : 'no history' };
  const prior = d.slice(0, -1).map(x => x[1]).sort((a, b) => a - b);
  const mid = prior.length % 2 ? prior[(prior.length - 1) / 2] : (prior[prior.length / 2 - 1] + prior[prior.length / 2]) / 2;
  const last = d[d.length - 1][1], ratio = last / mid;
  if (ratio < 0.85) return { tag: 'falling', text: `falling: ${Math.round((1 - ratio) * 100)}% under its usual ${profMoney(mid)}` };
  if (ratio > 1.15) return { tag: 'rising', text: `rising: ${Math.round((ratio - 1) * 100)}% over its usual ${profMoney(mid)}` };
  return { tag: 'steady', text: `steady over ${d.length} scan days` };
}

// Everything a row shows that depends on prices. profit is null unless the product sells and every mat is priced.
function profCalc(r) {
  let mats = 0, missing = 0;
  const lines = (r.reagents || []).map(g => {
    const e = profPrice(g.item);
    if (e) mats += e.m * g.count; else missing++;
    return { g, e };
  });
  const sellable = !profIsEnchant(r) && r.bind !== 'BoP' && r.bind !== 'quest item';
  const pe = sellable ? profPrice(r.item) : null;
  const revenue = pe ? pe.m * r.count * (1 - PROF_AH_CUT) : null;
  const profit = revenue != null && !missing ? revenue - mats : null;
  const days = (pe && pe.d) || [];
  const lows = days.map(x => x[1]);
  return {
    lines, mats, missing, sellable, pe, profit,
    margin: profit != null && mats > 0 ? profit / mats : null,
    lo: lows.length ? Math.min(...lows) : null, hi: lows.length ? Math.max(...lows) : null,
    trend: pe ? profTrend(pe) : null,
    scroll: r.scroll ? profPrice(r.scroll.item) : null,
  };
}

const PROF_SORTS = {
  profit: ['Profit per craft, high first', (a, b) => (b.c.profit ?? -Infinity) - (a.c.profit ?? -Infinity)],
  margin: ['Margin over mats, high first', (a, b) => (b.c.margin ?? -Infinity) - (a.c.margin ?? -Infinity)],
  skill: ['Skill, high first', (a, b) => profSkill(b.r) - profSkill(a.r) || a.r.name.localeCompare(b.r.name)],
  name: ['Name', (a, b) => a.r.name.localeCompare(b.r.name)],
};
const PROF_TREND_CLS = { steady: 'text-emerald-300 border-emerald-400/50', rising: 'text-sky-300 border-sky-400/50',
  falling: 'text-rose-300 border-rose-400/50', thin: 'text-slate-400 border-slate-600' };

// What each profession calls the item that teaches a recipe, as the game names them ("Pattern: Runecloth Bag").
const PROF_PLAN_WORD = { Alchemy: 'Recipe', Blacksmithing: 'Plans', Cooking: 'Recipe', Enchanting: 'Formula',
  Engineering: 'Schematic', 'First Aid': 'Manual', Leatherworking: 'Pattern', Tailoring: 'Pattern' };
const PROF_PLAN_PREFIX = /^(Plans|Pattern|Recipe|Formula|Schematic|Manual|Blueprint|Design|Handbook): (.+)$/;
// { word, name }: the plan's own prefix when its name has one, else the profession's word.
function profPlanWord(r) {
  const m = r.plan && PROF_PLAN_PREFIX.exec(r.plan.name);
  return m ? { word: m[1], name: m[2] } : { word: PROF_PLAN_WORD[r.profession] || 'Plan', name: r.plan ? r.plan.name : '' };
}

function profPlanHTML(r) {
  const { word, name } = profPlanWord(r);
  if (!r.plan) return `<span class="text-slate-400" data-plan="trainer" data-plan-word="${esc(word)}">No ${esc(word.toLowerCase())} needed: a trainer teaches it, or it comes with the skill</span>`;
  const p = r.plan, e = profPrice(p.item);
  const bits = [];
  if (p.bind === 'BoP') bits.push('<span class="text-amber-300">binds on pickup, so it is never on the AH (a drop, vendor or Favor)</span>');
  else if (e) bits.push(`AH <span class="text-wowgold font-semibold">${profMoney(e.m)}</span>${e.n != null ? ` (${e.n} up)` : ''}`);
  else bits.push('not on the AH in the last scans');
  if (p.learn) bits.push(`learn at ${p.learn}`);
  if (p.spec) bits.push(`<span class="text-violet-300">${esc(p.spec)} only</span>`);
  const srcs = (p.sources || []).map(s => esc([s.kind, s.npc || s.name, s.dungeon].filter(Boolean).join(': '))).join('; ');
  return `<span data-plan="${p.item}" data-plan-word="${esc(word)}"><span class="text-slate-400">${esc(word)}:</span> ${iconImg(p.icon, 16, 'inline-block align-text-bottom')} ${esc(name)} · ${bits.join(' · ')}${srcs ? ` · ${srcs}` : ''}
    · <a href="https://www.wowhead.com/forever/item=${p.item}" target="_blank" rel="noopener noreferrer" class="text-slate-400 hover:text-wowgold"
      aria-label="Where ${esc(p.name)} comes from, on Wowhead">where from ↗</a></span>`;
}

function profRowHTML({ r, c }) {
  const made = r.count > 1 ? ` ×${r.count}` : '';
  const chips = [
    `<span class="chip text-slate-300" title="Skill to learn it${r.plan && r.plan.learn ? '' : ' (yellow: trainer recipes are learnable at or below this)'}; turns yellow at ${r.yellow}, grey at ${r.grey}">Skill ${profSkill(r)}</span>`,
    r.bind === 'BoP' ? '<span class="chip text-amber-300 border-amber-400/50">Bind on pickup</span>' : '',
    r.req ? `<span class="chip text-slate-400">Req ${r.req}</span>` : '',
    r.cooldown_ms ? `<span class="chip text-sky-300 border-sky-400/50" data-cooldown>Cooldown ${Math.round(r.cooldown_ms / 3600000)}h</span>` : '',
    profIsEnchant(r) ? `<span class="chip text-violet-300 border-violet-400/50" data-enchant="${r.enchant}">${r.temporary ? 'Temporary enchant' : 'Enchant'}</span>` : '',
  ].join('');
  const matChips = c.lines.map(({ g, e }) => `<span class="chip text-slate-200" data-mat="${g.item}">${g.count} × ${esc(g.name)} ${e
    ? `<span class="text-slate-400">@ ${profMoney(e.m)}</span>` : '<span class="text-amber-300">(not on the AH)</span>'}</span>`).join('');
  let sells;
  if (profIsEnchant(r)) {
    const se = c.scroll;
    sells = '<span class="text-slate-400" data-sells="enchant">An enchant goes on the item, so there is nothing to sell on the AH.</span>';
    if (se) sells += ` <span data-scroll="${se.m}">Its scroll is on the AH at <span class="text-wowgold font-semibold">${profMoney(se.m)}</span>`
      + `${se.n != null ? ` (${se.n} up)` : ''}${se.seen ? `, seen ${daysAgo(se.seen)}` : ''}`
      + `${c.missing ? '' : se.m >= c.mats ? `: making it saves ${profMoney(se.m - c.mats)}` : `: ${profMoney(c.mats - se.m)} cheaper than the mats`}.</span>`;
    else if (r.scroll) sells += ' <span class="text-slate-500" data-scroll="none">Its scroll was not on the AH in the last scans.</span>';
  } else if (!c.sellable) sells = '<span class="text-slate-400" data-sells="bop">Can\'t be sold: binds on pickup.</span>';
  else if (!c.pe) sells = '<span class="text-slate-400" data-sells="none">Not seen on the AH in the last scans.</span>';
  else sells = `<span data-sells="${c.pe.m}">Sells for <span class="text-wowgold font-semibold">${profMoney(c.pe.m)}</span>${made ? ' each' : ''}`
    + `${c.pe.seen ? ` · seen ${daysAgo(c.pe.seen)}` : ''}${c.pe.n != null ? ` · ${c.pe.n} up` : ''}`
    + `${c.lo != null && c.hi !== c.lo ? ` · ${profMoney(c.lo)} to ${profMoney(c.hi)} over ${c.pe.d.length} days` : ''}</span>`
    + ` <span class="chip ${PROF_TREND_CLS[c.trend.tag]}" data-trend="${c.trend.tag}">${esc(c.trend.text)}</span>`;
  const profit = c.profit == null
    ? `<span class="text-slate-500" data-profit="none">${profIsEnchant(r) ? 'Profit: — (an enchant is a service, not an AH sale)' : c.sellable && c.pe && c.missing ? `Profit unknown: ${c.missing} mat${c.missing > 1 ? 's' : ''} not on the AH` : 'Profit: —'}</span>`
    : `<span data-profit="${Math.round(c.profit)}" class="font-semibold ${c.profit > 0 ? 'text-emerald-300' : 'text-rose-300'}">${profMoney(c.profit, true)} per craft</span>`
      + (c.margin != null ? ` <span class="text-slate-400">(${c.margin >= 0 ? '+' : ''}${Math.round(c.margin * 100)}% over mats)</span>` : '');
  return `<li class="py-3 flex gap-3 items-start" data-craft-spell="${r.spell}" data-craft-prof="${esc(r.profession)}">
      ${iconImg(r.icon, 36, `icon-q-${r.quality}`)}
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <a href="https://www.wowhead.com/forever/${profIsEnchant(r) ? 'spell=' + r.spell : 'item=' + r.item}" target="_blank" rel="noopener noreferrer" class="font-bold q-${r.quality} hover:underline">${esc(r.item_name)}${made}</a>
          ${chips}
        </div>
        <div class="text-[11px]">${profit}</div>
        <div class="text-[11px] text-slate-300">${sells}</div>
        <div class="flex flex-wrap items-center gap-1 text-[11px]"><span class="text-slate-400" data-mats="${c.missing ? 'partial' : c.mats}">Mats ${c.missing ? (c.mats ? `${profMoney(c.mats)} + ${c.missing} unpriced` : `${c.missing} unpriced`) : profMoney(c.mats)}:</span>${matChips || '<span class="text-slate-500">none</span>'}</div>
        <div class="text-[11px] text-slate-300">${profPlanHTML(r)}</div>
      </div>
    </li>`;
}

function renderProfessions() {
  const root = document.getElementById('prof-root');
  if (!root || state.view !== 'professions') return;
  profLoad();
  if (PROF_DATA === 'idle' || PROF_DATA === 'loading') { root.innerHTML = '<div class="panel p-4"><p class="text-sm text-slate-400" data-prof-stamp>Loading recipes and AH prices…</p></div>'; return; }
  if (PROF_DATA === 'failed') { root.innerHTML = '<div class="panel p-4"><p class="text-sm text-slate-400" data-prof-stamp>Recipe data did not load. Reload the page to try again.</p></div>'; return; }

  const p = profPrefs(), all = PROF_DATA.recipes || [], names = PROF_DATA.professions || [];
  const yours = typeof profsOf === 'function' && state.char ? profsOf(state.char) : [];
  const specs = [...new Set(all.map(r => r.plan && r.plan.spec).filter(Boolean))].sort();
  const q = (p.q || '').trim().toLowerCase();
  let rows = all
    .filter(r => !p.profs.length || p.profs.includes(r.profession))
    .filter(r => { const s = profSkill(r); return s >= (+p.min || 0) && s <= (p.max === '' ? 999 : +p.max); })
    .filter(r => !p.spec || (p.spec === 'none' ? !(r.plan && r.plan.spec) : r.plan && r.plan.spec === p.spec))
    .filter(r => !q || r.item_name.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.reagents.some(g => (g.name || '').toLowerCase().includes(q)))
    .map(r => ({ r, c: profCalc(r) }));
  const hiddenEnchants = p.sellable ? rows.filter(x => profIsEnchant(x.r)).length : 0;
  rows = rows
    .filter(x => !p.sellable || x.c.sellable)
    .filter(x => !p.profitable || (x.c.profit != null && x.c.profit > 0))
    .filter(x => !p.steady || (x.c.trend && (x.c.trend.tag === 'steady' || x.c.trend.tag === 'rising')));
  rows.sort((PROF_SORTS[p.sort] || PROF_SORTS.profit)[1]);
  const profitable = rows.filter(x => x.c.profit != null && x.c.profit > 0).length;

  const sel = 'bg-obsidian border border-wowborder rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-wowgold';
  const scan = PROF_PRICES && PROF_PRICES.scanned;
  const stamp = `Recipes from the game's own data (client ${esc(PROF_DATA.client_build || '?')}). `
    + (PROF_PRICES ? `AH prices from Auctionator scans, newest ${scan ? daysAgo(scan) + ' (' + scan + ')' : 'unknown'}: only as fresh as the last scan, and from one region's Horde AH.`
      : 'AH prices did not load, so no profits show.');
  root.innerHTML = `
    <div class="panel p-4 space-y-3">
      <div>
        <h2 class="font-serif text-lg font-bold text-wowgold">Professions</h2>
        <p class="text-xs text-slate-400" data-prof-stamp>${stamp}</p>
        <p class="mt-1 text-[11px] text-slate-500">Profit = the AH price × how many it makes, less the AH's 5% cut, less every mat at its AH price.
          The AH price is the lowest listing in the last scan, one listing deep. "Up" counts listings, not sales, so it shows supply, not how fast it sells.
          Mats you gather yourself still count at their AH price.</p>
      </div>
      <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Professions">
        ${names.map(n => `<button type="button" onclick="profToggle('${esc(n)}')" aria-pressed="${p.profs.includes(n)}" data-prof-chip="${esc(n)}"
          class="px-2.5 py-1 rounded-full text-xs font-semibold border ${p.profs.includes(n) ? 'border-wowgold text-wowgold bg-amber-500/10' : 'border-wowborder text-slate-300 hover:border-wowgold/60'}">${esc(n)}${yours.includes(n) ? ' (yours)' : ''}</button>`).join('')}
        <span class="text-[11px] text-slate-500">${p.profs.length ? '' : 'None picked: all shown.'}</span>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-xs text-slate-300">
        <label class="inline-flex items-center gap-1.5">Skill
          <input id="prof-min" type="number" min="0" max="300" step="5" value="${+p.min || 0}" aria-label="Lowest skill" onchange="profSet({ min: +this.value || 0 })" class="${sel} w-16" />
          to <input id="prof-max" type="number" min="0" max="300" step="5" value="${p.max === '' ? 300 : +p.max}" aria-label="Highest skill" onchange="profSet({ max: this.value === '' ? 300 : +this.value })" class="${sel} w-16" /></label>
        <select id="prof-spec" aria-label="Specialization" onchange="profSet({ spec: this.value })" class="${sel}">
          <option value="">Any specialization</option>
          <option value="none" ${p.spec === 'none' ? 'selected' : ''}>No specialization needed</option>
          ${specs.map(s => `<option value="${esc(s)}" ${p.spec === s ? 'selected' : ''}>${esc(s)} only</option>`).join('')}
        </select>
        <select id="prof-sort" aria-label="Sort" onchange="profSet({ sort: this.value })" class="${sel}">
          ${Object.entries(PROF_SORTS).map(([k, [label]]) => `<option value="${k}" ${p.sort === k ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
        <input id="prof-q" type="search" value="${esc(p.q || '')}" placeholder="Search recipe, item or mat" aria-label="Search recipes" onchange="profSet({ q: this.value })" class="${sel} w-44" />
      </div>
      <div class="flex flex-wrap items-center gap-4 text-xs text-slate-300">
        <label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="prof-sellable" type="checkbox" ${p.sellable ? 'checked' : ''} onchange="profSet({ sellable: this.checked })" class="accent-amber-500" /> Sellable only (hide bind on pickup and enchants)</label>
        <label class="inline-flex items-center gap-1.5 cursor-pointer"><input id="prof-profitable" type="checkbox" ${p.profitable ? 'checked' : ''} onchange="profSet({ profitable: this.checked })" class="accent-amber-500" /> Profitable only</label>
        <label class="inline-flex items-center gap-1.5 cursor-pointer" title="Seen on 3 or more scan days, and the last price is not more than 15% under its usual"><input id="prof-steady" type="checkbox" ${p.steady ? 'checked' : ''} onchange="profSet({ steady: this.checked })" class="accent-amber-500" /> Steady price only</label>
      </div>
      <p class="text-xs text-slate-400" data-prof-count>${rows.length} recipe${rows.length === 1 ? '' : 's'}${PROF_PRICES ? ` · ${profitable} profitable at the last scan` : ''}${hiddenEnchants
        ? ` · <span data-prof-hidden-enchants="${hiddenEnchants}">${hiddenEnchants} enchant${hiddenEnchants === 1 ? '' : 's'} hidden by Sellable only</span>` : ''}</p>
    </div>
    <div class="panel p-4">
      ${rows.length ? `<ul class="divide-y divide-slate-800/70" id="prof-list">${rows.slice(0, profShown).map(profRowHTML).join('')}</ul>
        ${rows.length > profShown ? `<button type="button" onclick="profShown += ${PROF_PAGE}; renderProfessions()" data-prof-more class="mt-2 text-xs text-wowgold hover:underline">Show more (${rows.length - profShown} left)</button>` : ''}`
        : '<p class="text-xs text-slate-400" data-prof-empty>No recipe matches these filters.</p>'}
    </div>`;
}
