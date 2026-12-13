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
  xpoff: { label: 'xpoff.com, "STV Fishing Tourny: A Guide for Low Level Twinks" (Classic Era, edited 2023-11-27)', url: 'https://xpoff.com/threads/vanilla-som-stv-fishing-tourny-a-guide-for-low-level-twinks.48773/' },
  ffco: { label: 'foreverfishing.co, Fishing in Stranglethorn Vale (Forever)', url: 'https://foreverfishing.co/fishing/stranglethorn-vale/' },
  ffmap: { label: 'foreverfishing.co, interactive map: all 54 Tastyfish schools (Forever)', url: 'https://foreverfishing.co/?at=stranglethorn-vale' },
};

// Guide maps made by others, shown from where they're hosted (not copied into this repo), each credited and
// linked. Checked by eye 2026-12-12: each image is what its caption says.
const FISH_MAPS = [
  { id: 'twink-guide', src: 'https://xpoff.com/attachments/fishin-jpg.15230/', src_label: 'xpoff', credit: 'by cathy, in the xpoff twink guide (Classic Era)',
    title: 'Twink guide: the safe zones',
    caption: '1 = Yojamba Isle, "totally safe". 2 = Crystal Shore, on the east side of the cape north-east of Booty Bay: safe except Gorlash (level-47 elite, about 8-minute respawn) and gorillas and pirates at its top and bottom ends. The beach is full of passive level-41 Southern Sand Crabs: they leave you alone. Blue dots: small safe points. Insets: the mobs at each end with their coordinates.' },
  { id: 'buddy-line', src: 'https://xpoff.com/attachments/stv-fishing-map-jpg.15197/', src_label: 'xpoff', credit: 'from the xpoff twink guide (Classic Era)',
    title: 'Where schools spawn, and where you need a bodyguard',
    caption: 'Yellow: coast where you fish with a buddy protecting you. Red circle: Yojamba Isle, the twink spot.' },
  { id: 'all-schools', src: 'https://www.warcrafttavern.com/wp-content/uploads/2025/01/School-of-Tastyfish-Map-Locations-WoW-Classic.jpg', src_label: 'tavern', credit: 'Warcraft Tavern (ClassicDB data)',
    title: 'Every School of Tastyfish location',
    caption: 'Each yellow diamond is a spot a school can appear. Note the cluster on the east side of the cape (the Crystal Shore) and the line south of Booty Bay.' },
];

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
  { key: 'escort', icon: 'inv_misc_groupneedmore', name: 'Optional: a level-60 friend in your party', why: 'Not needed at the twink spots (see below). Handy anywhere else: every mob on the coast is level 35-47. Since the 2026-11-13 hotfix, kills that are trivial to anyone in the party give the party no XP.' },
  { key: 'speed', icon: 'inv_potion_95', name: 'Speed: Boots - Minor Speed, a Swiftness Potion', why: 'Schools vanish after a few casts; the next one is a run away.', price: 2459 },
  { key: 'bags', icon: 'inv_misc_bag_08', name: 'Empty bag space', why: 'Schools give Speckled Tastyfish and other fish, not only the rare ones.' },
  { key: 'hearth', icon: 'inv_misc_rune_01', name: 'Hearthstone set in Booty Bay', why: 'Innkeeper Skindle, at the inn. From any fishing spot one hearth takes you to Fishbot 5000 with the rare fish.' },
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

// One guide map: the hosted image (click for full size at the source), its caption and credit. If the host refuses
// the image, the figure keeps the caption and a link to the guide instead.
function fishMapFigure(m) {
  const page = FISH_SOURCES[m.src_label];
  return `<figure class="space-y-1.5" data-fish-map="${m.id}">
      <figcaption class="text-sm font-semibold text-amber-100">${esc(m.title)}</figcaption>
      <a href="${esc(m.src)}" target="_blank" rel="noopener noreferrer" title="Open full size">
        <img src="${esc(m.src)}" alt="${esc(m.title)}: ${esc(m.caption)}" loading="lazy" referrerpolicy="no-referrer"
          onerror="this.closest('a').classList.add('hidden'); this.closest('figure').querySelector('[data-fish-map-missing]').classList.remove('hidden')"
          class="w-full rounded-lg border border-wowborder bg-obsidian" /></a>
      <p class="hidden text-xs text-amber-300" data-fish-map-missing>The image didn't load here; open it on the guide's page.</p>
      <p class="text-xs text-slate-300">${esc(m.caption)}</p>
      <p class="text-[11px] text-slate-500">Image ${esc(m.credit)}${page ? ': ' + fishSrc(m.src_label) : ''}.</p>
    </figure>`;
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
        <li><b>For:</b> foreverfishing.co's Forever Stranglethorn page: "Cast 130 · Safe 225" for nearly all of the zone's water (${fishSrc('ffco')}).</li>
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
        ${step(4, 'Do the 1-minute check, bind your hearthstone', 'Cast into the harbour from the docks (see above), and visit <b>Old Man Heming</b> at the very bottom of Booty Bay by the fishing sign for poles and Bright Baubles. Set your hearthstone at the inn (Innkeeper Skindle): from any fishing spot, a hearth brings you straight back to Fishbot 5000.')}
        ${step(5, 'To the Crystal Shore', 'Leave Booty Bay by the tunnel on the land side and head to the east coast of the cape. Stay off the beach ends (pirates to the south, gorillas and Gorlash to the north).')}
      </ol>
      <p class="text-xs text-slate-400" data-fish-route-yojamba><b>Yojamba Isle instead:</b> take the zeppelin from Orgrimmar or Undercity to Grom'gol, then follow the coast north-west to the island in the far corner (about 15, 17), keeping in the water where you can. Hearth to Booty Bay to hand in.</p>
    </div>

    <div class="panel p-4 space-y-3" data-fish-spots>
      <h3 class="font-serif font-bold text-amber-100">Where to fish: the twink spots</h3>
      <ul class="text-xs text-slate-300 space-y-1.5">
        <li data-fish-spot-text="crystal"><span class="font-bold text-emerald-300">Crystal Shore (best bet, closest to Booty Bay).</span> The east side of the cape, north-east of Booty Bay, between about 33.7, 73.4 (a level-42 pirate at the south end) and 37.6, 63.1 (a level-42 gorilla at the north end). Gorlash, a level-47 elite, stands near 36.4, 69.1. Fish the middle, stay out of the ends. Our spawn data agrees: the fewest mobs per school on the whole coast.</li>
        <li data-fish-spot-text="yojamba"><span class="font-bold text-emerald-300">Yojamba Isle ("totally safe").</span> The small island off the far north-west corner, about 15, 17. The twink guide's safe spot, but the school map below shows no school on the island itself, so look before you settle there: if none appear, move to the Crystal Shore.</li>
        <li data-fish-spot-text="avoid"><span class="font-bold text-rose-300">Avoid:</span> south of Booty Bay (pirates stand at every school) and the north coast near Grom'gol (crocolisks, trolls and basilisks everywhere).</li>
      </ul>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">${FISH_MAPS.map(fishMapFigure).join('')}
        <div class="space-y-1.5 text-xs text-slate-300" data-fish-map-live>
          <div class="text-sm font-semibold text-amber-100">Live map for Forever</div>
          <p>${fishSrc('ffmap')} plots the 54 school spots on Forever's map and lets you zoom in. Its Stranglethorn page gives the skill: cast from 130, nothing gets away from 225 (${fishSrc('ffco')}).</p>
          <p class="text-[11px] text-slate-500">The guide images are Classic Era; Forever uses the same 54 spots as far as our data shows. Mob levels are Classic's.</p>
        </div>
      </div>
    </div>

    <div class="panel p-4 space-y-2" data-fish-solo>
      <h3 class="font-serif font-bold text-amber-100">Solo, or with a bodyguard?</h3>
      <p class="text-sm text-emerald-300 font-semibold">Solo works at the twink spots. A bodyguard is nice to have, not needed, and only for the 2 hours on Sunday, not all day.</p>
      <ul class="text-xs text-slate-300 list-disc pl-5 space-y-1">
        <li>The twink guides: Yojamba Isle is "totally safe"; the Crystal Shore is safe except at its ends and Gorlash. "You can always solo it at your own risk" (${fishSrc('xpoff')}).</li>
        <li>Everything along the coast is level 35-47, so a few hits kill you and you can't outrun it. Stand at the water's edge and watch the beach between casts: beasts don't follow you into the water (a Forever player's video, via ${fishSrc('ffco')}).</li>
        <li>Dying costs a corpse run and some repair, not XP, and the rare fish stay in your bags.</li>
        <li>Where a bodyguard helps: fishing the yellow-line coast, or if players from the other faction come to kill you (on a PvP realm, anywhere). With a level 60 in your party, their kills give you no XP.</li>
        <li>Plan on more than one Sunday: each rare fish is roughly a 1-in-400 to 1-in-1,000 catch, and twinks report 2-4 tournaments per fish (${fishSrc('xpoff')}). The guide also lists the hat and boots turn-ins as 0 XP.</li>
      </ul>
    </div>

    <div class="panel p-4 space-y-3" data-fish-day>
      <h3 class="font-serif font-bold text-amber-100">On the day</h3>
      <ol class="space-y-3">
        ${step(1, 'Be on the shore before 2 PM Pacific', 'A zone-wide yell starts it and the schools appear along the coast. If a 60 is coming, group up first.')}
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
