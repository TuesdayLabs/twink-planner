/* =========================================================================
   FISHING (WoW P-95, 2026-12-12): the Stranglethorn Fishing Extravaganza for a twink. The two gear rewards
   (Lucky Fishing Hat, Nat Pagle's Extreme Anglin' Boots), whether a level 19 can fish there, the skill sum,
   what to bring, how to get to Booty Bay, where to fish, and what to do on the day.

   A classic script loaded before the page's main script: it only defines things. Everything it calls (esc,
   state, getItem, iconImg, ...) lives in index.html and is looked up when renderFishing runs.
   Facts carry their source in FISH_SOURCES. Item numbers (skill, lure duration, required skill, icons) are the
   game's own data, client 1.60.1.71346, read 2026-12-12. Spot advice is our reading of where the schools spawn
   and what stands near them; the spawn list itself is not published here.
   ========================================================================= */

const FISH_CHECKED = '2026-12-12';
const FISH_STORE = 'twink-planner-fishing-v1';   // per device: { [characterId]: { skill, pole, lure, got: { key: true } } }

const FISH_SOURCES = {
  method: { label: 'method.gg, Fishing Extravaganza in WoW Forever (2026-11-15)', url: 'https://www.method.gg/wow-forever/stranglethorn-fishing-extravaganza-in-wow-forever-what-it-is-how-to-win' },
  wiki: { label: 'warcraft.wiki.gg, Forever fishing techniques (edited 2026-11-21)', url: 'https://warcraft.wiki.gg/wiki/Forever_fishing_techniques' },
  forum: { label: 'Blizzard forums, "The Stranglethorn Fishing Extravaganza desperately needs adjustments" (2026-12-06)', url: 'https://us.forums.blizzard.com/en/wow/t/the-stranglethorn-fishing-extravaganza-desperately-needs-adjustments/2441606' },
  whBoots: { label: 'Wowhead Forever, Rare Fish - Brownell\'s Blue Striped Racer', url: 'https://www.wowhead.com/forever/quest=8225' },
  whHat: { label: 'Wowhead Classic, Rare Fish - Keefer\'s Angelfish', url: 'https://www.wowhead.com/classic/quest=8221/rare-fish-keefers-angelfish' },
  tavern: { label: 'Warcraft Tavern, Stranglethorn Vale Fishing Extravaganza (Classic)', url: 'https://www.warcrafttavern.com/wow-classic/guides/stranglethorn-vale-fishing-extravaganza/' },
  fbot: { label: 'warcraft.wiki.gg, Fishbot 5000', url: 'https://warcraft.wiki.gg/wiki/Fishbot_5000' },
};

// The two gear rewards, each from one rare fish turned in to Fishbot 5000 on the Booty Bay docks.
const FISH_GOALS = [
  { key: 'lucky_fishing_hat', slot: 'head', clientId: 19972, fish: 'Keefer\'s Angelfish', fishIcon: 'inv_misc_fish_08', quest: 8221 },
  { key: 'nat_pagles_boots', slot: 'feet', clientId: 19969, fish: 'Brownell\'s Blue Striped Racer', fishIcon: 'inv_misc_fish_10', quest: 8225 },
];

// Poles and lures a level 18-19 can use. bonus/minutes/needs: client data. Big Iron Fishing Pole (+20) needs level 25.
const FISH_POLES = [
  { id: 6256, name: 'Fishing Pole', bonus: 0 },
  { id: 6365, name: 'Strong Fishing Pole', bonus: 5 },
];
const FISH_LURES = [
  { id: 0, name: 'No lure', bonus: 0, minutes: 0, needs: 0 },
  { id: 6529, name: 'Shiny Bauble', bonus: 25, minutes: 10, needs: 0, icon: 'inv_misc_orb_03' },
  { id: 6530, name: 'Nightcrawlers', bonus: 50, minutes: 10, needs: 50, icon: 'inv_misc_monstertail_03' },
  { id: 6532, name: 'Bright Baubles', bonus: 75, minutes: 10, needs: 100, icon: 'inv_misc_gem_variety_02' },
  { id: 6533, name: 'Aquadynamic Fish Attractor', bonus: 100, minutes: 5, needs: 100, icon: 'inv_misc_food_26' },
];
const FISH_EVENT_MIN = 120;   // Sundays 2-4 PM region time (wiki, method.gg)

// What to have with you. `price` ids are looked up in prices.json (the owner's Auctionator scans).
const FISH_BRING = [
  { key: 'skill', icon: 'inv_fishingpole_02', name: 'Fishing skill 150', why: 'The most a character under 20 can have: Journeyman, from any fishing trainer. Expert (225) is a book that needs level 20.' },
  { key: 'pole', icon: 'inv_fishingpole_02', name: 'Strong Fishing Pole (+5)', why: 'Sold by fishing supply vendors (the wiki lists Old Man Heming in Booty Bay); needs level 5.', price: 6365 },
  { key: 'lures', icon: 'inv_misc_food_26', name: 'Lures for 2 hours', why: 'Aquadynamic Fish Attractor (+100, 5 min, about 24) or Bright Baubles (+75, 10 min, about 12). Both need skill 100 to use. Bright Baubles are sold by Old Man Heming; Aquadynamic is an Engineering craft, so check the AH.', price: 6533 },
  { key: 'escort', icon: 'inv_misc_groupneedmore', name: 'A level-60 friend in your party', why: 'Every mob near the schools is level 35-47. Since the 2026-11-13 hotfix, kills that are trivial to anyone in the party give the party no XP, so the 60 can clear around you.' },
  { key: 'speed', icon: 'inv_potion_95', name: 'Speed: Boots - Minor Speed, a Swiftness Potion', why: 'Schools vanish after a few casts; the next one is a run away.', price: 2459 },
  { key: 'bags', icon: 'inv_misc_bag_08', name: 'Empty bag space', why: 'Schools give Speckled Tastyfish and other fish, not only the rare ones.' },
  { key: 'hearth', icon: 'inv_misc_rune_01', name: 'Hearthstone: your choice', why: 'Set it in Booty Bay (Innkeeper Skindle) if you\'ll come back for several Sundays; otherwise keep it home for the trip back.' },
];

function fishPrefs(cid) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(FISH_STORE) || '{}') || {}; } catch (e) { all = {}; }
  const p = all[cid] && typeof all[cid] === 'object' ? all[cid] : {};
  const skill = Number.isFinite(p.skill) ? Math.max(0, Math.min(300, Math.round(p.skill))) : 150;
  return {
    skill,
    pole: FISH_POLES.some(x => x.id === p.pole) ? p.pole : 6365,
    lure: FISH_LURES.some(x => x.id === p.lure) ? p.lure : 6533,
    got: p.got && typeof p.got === 'object' ? p.got : {},
  };
}
function fishSave(cid, change) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(FISH_STORE) || '{}') || {}; } catch (e) { all = {}; }
  all[cid] = { ...fishPrefs(cid), ...change };
  try { localStorage.setItem(FISH_STORE, JSON.stringify(all)); } catch (e) {}
  renderFishing();
}
function setFishSkill(v) { const n = parseInt(v, 10); fishSave(state.char, { skill: Number.isFinite(n) ? n : 150 }); }
function setFishPole(v) { fishSave(state.char, { pole: Number(v) }); }
function setFishLure(v) { fishSave(state.char, { lure: Number(v) }); }
function toggleFishBring(key) {
  const p = fishPrefs(state.char);
  fishSave(state.char, { got: { ...p.got, [key]: !p.got[key] } });
}

// AH prices: the same prices.json the Consumables tab reads, fetched once on first open.
let FISH_PRICES = 'idle';
function fishLoadPrices() {
  if (FISH_PRICES !== 'idle') return;
  FISH_PRICES = 'loading';
  fetchData('prices.json').then(p => { FISH_PRICES = p; }, () => { FISH_PRICES = null; }).then(renderFishing);
}
function fishPrice(id) {
  if (!id || !FISH_PRICES || typeof FISH_PRICES !== 'object') return '';
  const p = FISH_PRICES.prices && FISH_PRICES.prices[String(id)];
  if (!p) return '';
  return `<span class="text-[11px] text-slate-400" data-fish-price="${id}">AH <span class="text-wowgold font-semibold">${goldText(p.m)}</span>${p.seen ? ` · seen ${daysAgo(p.seen)}` : ''}</span>`;
}

// The next event start: Sunday 14:00 in America/Los_Angeles, shown in the viewer's own time zone. Guides give
// Pacific time for the US region; the in-game Calendar is the final word.
function fishZoneOffset(ms, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric',
    day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return asUTC - Math.floor(ms / 1000) * 1000;
}
function fishNextEvent(now = Date.now()) {
  const zone = 'America/Los_Angeles';
  const local = new Date(now + fishZoneOffset(now, zone));   // wall-clock in LA, read with getUTC*
  for (let add = 0; add <= 7; add++) {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + add, 14, 0, 0));
    if (d.getUTCDay() !== 0) continue;
    const start = d.getTime() - fishZoneOffset(d.getTime(), zone);
    if (start + FISH_EVENT_MIN * 60000 > now) return { start, end: start + FISH_EVENT_MIN * 60000, live: start <= now };
  }
  return null;
}

function fishSrc(k) {
  const s = FISH_SOURCES[k];
  return s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" class="text-sky-300 hover:underline">${esc(s.label)}</a>` : '';
}

// A schematic of Stranglethorn's map coordinates (x 15-45, y 10-90): where Booty Bay and Grom'gol are, and which
// stretches of coast are quiet or crowded with mobs. Not the game's map art: positions only.
function fishMapSVG() {
  const X = x => (x - 14) * 10, Y = y => (y - 8) * 5;   // 0..310 by 0..420
  const stretch = (pts, tone, label, lx, ly, id) => {
    const col = { good: '#34d399', warn: '#fbbf24', bad: '#f87171' }[tone];
    return `<g data-fish-spot="${id}"><polyline points="${pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>
      <text x="${X(lx)}" y="${Y(ly)}" fill="${col}" font-size="13" font-weight="700">${esc(label)}</text></g>`;
  };
  const town = (x, y, label, sub, id, left = false) => {
    const tx = left ? X(x) - 11 : X(x) + 11, anchor = left ? 'end' : 'start';
    return `<g data-fish-town="${id}"><circle cx="${X(x)}" cy="${Y(y)}" r="7" fill="#c8a258" stroke="#0b0c10" stroke-width="2"/>
      <text x="${tx}" y="${Y(y) + 4}" text-anchor="${anchor}" fill="#f1e3b5" font-size="13" font-weight="700">${esc(label)}</text>
      ${sub ? `<text x="${tx}" y="${Y(y) + 19}" text-anchor="${anchor}" fill="#94a3b8" font-size="11">${esc(sub)}</text>` : ''}</g>`;
  };
  const grid = [];
  for (let x = 15; x <= 45; x += 5) grid.push(`<line x1="${X(x)}" y1="0" x2="${X(x)}" y2="420" stroke="#1e2433"/><text x="${X(x) + 2}" y="414" fill="#475569" font-size="10">${x}</text>`);
  for (let y = 10; y <= 90; y += 10) grid.push(`<line x1="0" y1="${Y(y)}" x2="390" y2="${Y(y)}" stroke="#1e2433"/><text x="2" y="${Y(y) - 2}" fill="#475569" font-size="10">${y}</text>`);
  return `<svg viewBox="0 0 390 420" role="img" aria-label="Schematic of Stranglethorn Vale map coordinates with the fishing stretches marked" class="w-full max-w-md bg-obsidian rounded-lg border border-wowborder" data-fish-map>
      ${grid.join('')}
      ${stretch([[19, 14], [23, 19], [28, 22], [30, 28], [35, 33], [35, 36]], 'bad', 'North coast: 100+ mobs', 24, 12.5, 'north')}
      ${stretch([[32, 36], [27, 39], [27, 46], [24, 50], [22, 56], [25, 58]], 'warn', 'West coast: level 39-44', 28.5, 48, 'west')}
      ${stretch([[24, 62], [25, 67]], 'warn', 'Pirates', 16, 64, 'west-south')}
      ${stretch([[36.4, 70], [35.5, 72.6], [34, 74.7], [33.9, 77.9]], 'good', 'East shore: quietest', 37.5, 72, 'east')}
      ${stretch([[31.7, 82], [30.4, 83.6], [27.7, 84.2], [26, 84.2]], 'bad', 'South: pirates at every school', 15.5, 89, 'south')}
      ${town(32.5, 29.3, 'Grom\'gol', 'Horde camp, flight path', 'gromgol', true)}
      ${town(27.2, 77, 'Booty Bay', 'turn-in, flight path', 'bootybay', true)}
    </svg>`;
}

function renderFishing() {
  const root = document.getElementById('fish-root');
  if (!root || state.view !== 'fishing') return;
  fishLoadPrices();
  const cid = state.char, ch = CHARACTERS[cid];
  if (!ch) { root.innerHTML = '<div class="panel p-4"><p class="text-sm text-slate-400">Create a character first.</p></div>'; return; }
  const edit = canEdit(cid), name = charName(cid), lvl = state.levels[cid] || null;
  const prefs = fishPrefs(cid), eq = state.equipped[cid] || {};
  const pole = FISH_POLES.find(x => x.id === prefs.pole), lure = FISH_LURES.find(x => x.id === prefs.lure);
  const lureOk = prefs.skill >= lure.needs;
  const total = prefs.skill + pole.bonus + (lureOk ? lure.bonus : 0);
  const verdict = total >= 225 ? ['good', 'No fish get away (225 or more).']
    : total >= 150 ? ['warn', 'You can cast, but some fish will get away below 225. Add a stronger lure.']
    : ['bad', 'Below 150: in Classic you could not cast in Stranglethorn at all. Raise skill or add a lure.'];
  const tone = { good: 'text-emerald-300 border-emerald-400/50', warn: 'text-amber-300 border-amber-400/50', bad: 'text-rose-300 border-rose-400/50' };
  const ev = fishNextEvent();
  const when = ev ? new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : null;
  const endFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  const goalCard = g => {
    const it = getItem(g.key) || getItem(String(g.clientId));
    if (!it) return '';
    const inPlan = eq[g.slot] === g.key;
    const got = !!state.obtained[g.key];
    const stats = it.stats ? Object.entries(it.stats).filter(([k]) => k !== 'armor').map(([k, v]) => `+${v} ${k === 'stam' ? 'Stamina' : esc(k)}`).join(', ') : '';
    return `<li class="py-3 flex gap-3 items-start" data-fish-goal="${g.key}">
        <label class="tap-box pt-1"><input type="checkbox" ${got ? 'checked' : ''} ${edit ? '' : 'disabled'} onchange="toggleObtained('${g.key}')"
          aria-label="Acquired ${esc(it.name)}" class="accent-emerald-500 w-4 h-4 cursor-pointer" /></label>
        ${itemIcon(it, 40)}
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-1.5">${infoButton(g.key)}
            <span class="font-bold q-${it.quality} ${got ? 'line-through opacity-60' : ''}">${esc(it.name)}</span>
            <span class="text-[10px] text-slate-400">${esc(SLOTS[g.slot].label)}${stats ? ' · ' + stats : ''}</span></div>
          <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
            ${got ? '<span class="chip text-emerald-300 border-emerald-400/50" data-fish-status="got">Acquired</span>'
              : inPlan ? '<span class="chip text-wowgold border-wowgold/50" data-fish-status="plan">In the plan, still to get</span>'
              : '<span class="chip text-slate-400" data-fish-status="not-planned">Not in the plan</span>'}
            <span class="inline-flex items-center gap-1 text-slate-300">${iconImg(g.fishIcon, 18)} Catch a <b>${esc(g.fish)}</b>, hand it to Fishbot 5000</span>
          </div>
          <div class="text-[11px] text-slate-400">Turn-in XP: none listed on Wowhead. Still read the XP line in the quest window before you click Complete.</div>
        </div>
      </li>`;
  };

  const bringRow = b => {
    const got = !!prefs.got[b.key];
    return `<li class="py-2.5 flex gap-3 items-start" data-fish-bring="${b.key}">
        <label class="tap-box pt-1"><input type="checkbox" ${got ? 'checked' : ''} onchange="toggleFishBring('${b.key}')" aria-label="Have: ${esc(b.name)}" class="accent-emerald-500 w-4 h-4 cursor-pointer" /></label>
        ${iconImg(b.icon, 32)}
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline gap-2"><span class="font-semibold text-slate-100 ${got ? 'line-through opacity-60' : ''}">${esc(b.name)}</span>${fishPrice(b.price)}</div>
          <div class="text-[11px] text-slate-400">${esc(b.why)}</div>
        </div>
      </li>`;
  };
  const bringDone = FISH_BRING.filter(b => prefs.got[b.key]).length;

  const step = (n, title, body) => `<li class="flex gap-3" data-fish-step="${n}"><span class="shrink-0 w-6 h-6 rounded-full bg-amber-500/20 border border-wowgold/60 text-wowgold text-xs font-bold flex items-center justify-center">${n}</span>
      <div class="min-w-0"><div class="font-semibold text-amber-100">${title}</div><div class="text-xs text-slate-300 space-y-1">${body}</div></div></li>`;

  root.innerHTML = `
    <div class="panel p-4 space-y-2">
      <div class="flex flex-wrap items-end justify-between gap-2">
        <div class="min-w-0">
          <h2 id="fish-title" class="font-serif text-lg font-bold text-wowgold">Fishing · ${esc(name)}</h2>
          <p class="text-xs text-slate-400">The Stranglethorn Fishing Extravaganza: two twink gear pieces, what to bring, how to get there and where to fish. Checked ${FISH_CHECKED}.</p>
        </div>
        ${ev ? `<div class="text-right text-xs" data-fish-when="${ev.live ? 'live' : 'next'}">
          <div class="${ev.live ? 'text-emerald-300 font-bold' : 'text-slate-300'}">${ev.live ? 'On now, until ' + esc(endFmt.format(new Date(ev.end))) : 'Next: ' + esc(when.format(new Date(ev.start)))}</div>
          <div class="text-[11px] text-slate-500">Sundays 2-4 PM Pacific (US region), shown in your time. The in-game Calendar has the final word.</div></div>` : ''}
      </div>
    </div>

    <div class="panel p-4">
      <div class="flex flex-wrap items-baseline justify-between gap-2"><h3 class="font-serif font-bold text-amber-100">What you're fishing for</h3>
        <span class="text-xs text-slate-400">The rare fish come only from School of Tastyfish pools during the event; they are soulbound, so nobody can catch one for you.</span></div>
      <ul class="divide-y divide-slate-800/70">${FISH_GOALS.map(goalCard).join('')}</ul>
      <p class="text-[11px] text-slate-500">Rare fish are random catches: on the forums one player got two in one event, another got none (${fishSrc('forum')}). A rare fish expires after 4 hours and must be handed in during the event you caught it in (${fishSrc('method')}).</p>
    </div>

    <div class="panel p-4 space-y-2" data-fish-evidence>
      <h3 class="font-serif font-bold text-amber-100">Can a level 19 fish in Stranglethorn?</h3>
      <p class="text-sm text-emerald-300 font-semibold">Most likely yes, with 150 skill and a lure. Confirm it with one cast in the Booty Bay harbour before Sunday.</p>
      <ul class="text-xs text-slate-300 list-disc pl-5 space-y-1">
        <li><b>For:</b> a player on Blizzard's Forever forum (2026-12-06) complained about a level 10 fishing the tournament pools beside them. A level 10 can't have Expert Fishing (${fishSrc('forum')}).</li>
        <li><b>For:</b> the wiki's Forever fishing page says each zone has a skill requirement and once you meet it every catch succeeds. Lures count toward it (${fishSrc('wiki')}).</li>
        <li><b>Against:</b> method.gg says only an Expert Fisherman (225 cap) can fish in Stranglethorn on Forever, and the Expert book needs level 20 (game data). Several other guides repeat that line (${fishSrc('method')}).</li>
        <li><b>Classic baseline:</b> Stranglethorn needed 150 skill to cast and 225 so no fish get away; lures count (${fishSrc('tavern')}).</li>
      </ul>
      <p class="text-xs text-slate-400"><b>The 1-minute check:</b> on your first trip to Booty Bay, equip a pole and cast into the harbour. A catch or a "got away" means you're fine. A refusal message means method.gg is right: note its exact words.</p>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="panel p-4 space-y-3" data-fish-skill>
        <h3 class="font-serif font-bold text-amber-100">Your fishing skill</h3>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-300">
          <label class="space-y-1"><span>Skill (max 150 under 20)</span>
            <input id="fish-skill" type="number" min="0" max="300" value="${prefs.skill}" onchange="setFishSkill(this.value)"
              class="w-full bg-obsidian border border-wowborder rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-wowgold" /></label>
          <label class="space-y-1"><span>Pole</span>
            <select id="fish-pole" onchange="setFishPole(this.value)" class="w-full bg-obsidian border border-wowborder rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-wowgold">
              ${FISH_POLES.map(p => `<option value="${p.id}" ${p.id === pole.id ? 'selected' : ''}>${esc(p.name)} (+${p.bonus})</option>`).join('')}</select></label>
          <label class="space-y-1"><span>Lure</span>
            <select id="fish-lure" onchange="setFishLure(this.value)" class="w-full bg-obsidian border border-wowborder rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-wowgold">
              ${FISH_LURES.map(l => `<option value="${l.id}" ${l.id === lure.id ? 'selected' : ''}>${esc(l.name)}${l.bonus ? ` (+${l.bonus}, ${l.minutes} min)` : ''}</option>`).join('')}</select></label>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-2xl font-bold text-slate-100" data-fish-total="${total}">${total}</span>
          <span class="chip ${tone[verdict[0]]}" data-fish-verdict="${verdict[0]}" style="white-space: normal; border-radius: 8px">${verdict[1]}</span>
        </div>
        ${lureOk ? '' : `<p class="text-xs text-rose-300" data-fish-lure-locked>${esc(lure.name)} needs skill ${lure.needs} to use, so it isn't counted.</p>`}
        ${lure.minutes ? `<p class="text-xs text-slate-400">For the 2-hour event: about <b data-fish-lure-count>${Math.ceil(FISH_EVENT_MIN / lure.minutes)}</b> ${esc(lure.name)}.</p>` : ''}
        <p class="text-[11px] text-slate-500">Skill, pole and lure numbers are the game's own data (client 1.60.1.71346). The hat and boots add +5 each once you have them. Big Iron Fishing Pole (+20) needs level 25.</p>
      </div>

      <div class="panel p-4" data-fish-bring-panel>
        <div class="flex flex-wrap items-baseline justify-between gap-2"><h3 class="font-serif font-bold text-amber-100">What to bring</h3>
          <span class="text-xs text-slate-400" data-fish-bring-count>${bringDone} of ${FISH_BRING.length} ready</span></div>
        <ul class="divide-y divide-slate-800/70">${FISH_BRING.map(bringRow).join('')}</ul>
        <p class="text-[11px] text-slate-500">Ticks are saved on this device. AH prices come from the last Auctionator scan.</p>
      </div>
    </div>

    <div class="panel p-4 space-y-3" data-fish-route>
      <h3 class="font-serif font-bold text-amber-100">Getting to Booty Bay from the Crossroads</h3>
      <p class="text-xs text-slate-400">Take the boat, not the zeppelin. The zeppelin lands at Grom'gol in the north, and the road south runs past level 30-45 mobs; the boat lands you in Booty Bay itself.</p>
      <ol class="space-y-3">
        ${step(1, 'Fly to Ratchet', 'At the Crossroads wind rider master (Devrak) take the flight to Ratchet. No Ratchet flight path yet? Follow the road east from the Crossroads to the coast.')}
        ${step(2, 'Take the boat at Ratchet\'s dock', 'The goblin boat runs between Ratchet and Booty Bay, free for both factions. Wait on the pier. <b>Don\'t take the dock quests</b> (Wharfmaster Dizzywig and others): they give XP.')}
        ${step(3, 'Arrive in Booty Bay', 'You discover Booty Bay as you arrive (one small exploration XP gain). Talk to <b>Gringer</b>, the wind rider master in Booty Bay, to learn the flight path for later trips.')}
        ${step(4, 'Do the 1-minute check', 'Cast into the harbour from the docks (see above), and visit <b>Old Man Heming</b> at the very bottom of Booty Bay by the fishing sign for poles and Bright Baubles.')}
      </ol>
    </div>

    <div class="panel p-4 space-y-3" data-fish-spots>
      <h3 class="font-serif font-bold text-amber-100">Where to fish</h3>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        ${fishMapSVG()}
        <div class="space-y-2 text-xs text-slate-300">
          <p>Schools of Tastyfish spawn only along the coast outside Booty Bay, never in town (${fishSrc('tavern')}). The map shows map coordinates, the numbers under your minimap. Green is the best bet for a level 19; red is where every school has mobs on top of it.</p>
          <ul class="space-y-1.5">
            <li data-fish-spot-text="east"><span class="font-bold text-emerald-300">East shore, about 34-36 x, 70-78 y.</span> The fewest mobs per school. Pirates (level 39-41) walk the beach, and a level-47 elite gorilla roams the north end near 36, 70. The closest good water to Booty Bay, north-east of town.</li>
            <li data-fish-spot-text="south"><span class="font-bold text-rose-300">South of Booty Bay, about 26-32 x, 82-85 y.</span> Closest to the turn-in, but pirates (level 41-43) stand right at every school, plus a rare elite. Only with your 60 clearing.</li>
            <li data-fish-spot-text="west"><span class="font-bold text-amber-300">West coast, 22-27 x, 38-67 y.</span> Fewer mobs than the north but level 39-44 pirates, naga and stalkers close by; far from Booty Bay.</li>
            <li data-fish-spot-text="north"><span class="font-bold text-rose-300">North coast near Grom'gol.</span> Over 100 mobs within reach of each school. Skip it.</li>
          </ul>
          <p class="text-[11px] text-slate-500">Our reading of fan spawn data (Classic-era positions, not yet seen on Forever), checked ${FISH_CHECKED}. Classic guides say the south-east coast has fewer mobs but more players (${fishSrc('tavern')}).</p>
        </div>
      </div>
    </div>

    <div class="panel p-4 space-y-3" data-fish-day>
      <h3 class="font-serif font-bold text-amber-100">On the day</h3>
      <ol class="space-y-3">
        ${step(1, 'Be on the shore before 2 PM Pacific', 'A zone-wide yell starts it and the schools appear along the coast. Group with your 60 first.')}
        ${step(2, 'Lure on, cast into a school', 'Your bobber has to land inside the school\'s ring: recast if it doesn\'t. A school vanishes after a few casts and comes back somewhere else a few minutes later (Classic: 2-5 casts, about 6 minutes).')}
        ${step(3, 'Keep the rare fish', 'Keefer\'s Angelfish is the hat, Brownell\'s Blue Striped Racer the boots. They last 4 hours.')}
        ${step(4, 'Hand in at Fishbot 5000 on the Booty Bay docks', 'Next to Riggle Bassbait and Jang. Before you click Complete, read the XP line. Wowhead lists only the item as the reward (' + fishSrc('whBoots') + ', ' + fishSrc('whHat') + '). Then tick the item above.')}
      </ol>
      <p class="text-[11px] text-slate-500">The Master Angler prize (40 Speckled Tastyfish to Riggle) goes to the first players to hand in: 50 per the wiki, 250 per method.gg. The hat and boots don't depend on winning.</p>
    </div>

    <div class="panel p-4 space-y-1" data-fish-shots>
      <h3 class="font-serif font-bold text-amber-100">Screenshots</h3>
      <p class="text-xs text-slate-400">None yet. Screenshots from the first trip (the Ratchet dock, the Booty Bay docks, the east shore) go here.</p>
    </div>

    <div class="panel p-4 space-y-1" data-fish-sources>
      <h3 class="font-serif font-bold text-amber-100">Sources</h3>
      <ul class="text-[11px] list-disc pl-5 space-y-0.5">${Object.keys(FISH_SOURCES).map(k => `<li>${fishSrc(k)}</li>`).join('')}</ul>
      <p class="text-[11px] text-slate-500">Item numbers: the game's own data, client 1.60.1.71346. ${lvl ? `${esc(name)} is level ${lvl}.` : ''}</p>
    </div>`;
}
