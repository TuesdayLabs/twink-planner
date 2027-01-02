// Soft-reserve picks in the terminal, from the same code and data as the Raid loot tab (WoW P-138).
//   node tools/reserve.mjs "enhancement shaman" hyjal --bosses "ancient,gharalis" --have "Abysswalker" --count 2
// --not "nythus,wild king" leaves bosses out instead; --aim threat ranks a tank by threat. Names match on any part.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const docs = new URL('../docs/', import.meta.url);
const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('raid-loot.js', docs), 'utf8'), ctx);
const data = JSON.parse(readFileSync(new URL('data/raid-loot.json', docs), 'utf8'));

const fail = m => { console.error(m); process.exit(1); };
const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) args[i].startsWith('--') ? opt[args[i].slice(2)] = args[++i] : rest.push(args[i]);
const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, '');
const words = s => norm(s).split(/\s+/).filter(Boolean);
// Exactly one match, or stop: a wrong guess here would be a wrong reserve.
const one = (kind, q, list, name) => {
  const exact = list.filter(x => norm(name(x)) === norm(q));
  const hit = exact.length ? exact : list.filter(x => words(q).every(w => norm(name(x)).includes(w)));
  if (hit.length !== 1) fail(`${kind} "${q}": ${hit.length ? 'matches ' + hit.map(name).join(', ') : 'no match in ' + list.map(name).slice(0, 30).join(', ')}`);
  return hit[0];
};
const split = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
if (rest.length < 2) fail('usage: node tools/reserve.mjs "<spec>" <raid> [--bosses a,b | --not a,b] [--have item,item] [--count 2] [--aim survival|threat]');

const spec = one('spec', rest[0], data.specs, s => s.name), raid = one('raid', rest[1], data.raids, r => r.name);
const boss = q => one('boss', q, raid.bosses, b => b.name).id;
const not = opt.not ? split(opt.not).map(boss) : ['umbrinoth'];
const bosses = opt.bosses ? split(opt.bosses).map(boss) : raid.bosses.map(b => b.id).filter(b => !not.includes(b));
const have = split(opt.have).map(q => one('item', q, Object.keys(data.items), i => data.items[i].name));
const plan = ctx.rlPlan(data, raid.id, spec.id, { bosses, have, count: +(opt.count || 2), aim: opt.aim || 'survival' });

console.log(`${spec.name}, ${raid.name}, ${bosses.length} of ${raid.bosses.length} bosses. Gains dated ${data.updated}, over pre-raid gear; source ${spec.page || 'our rough weights'}`);
for (const k of ['reserve', 'backup', 'roll']) {
  console.log(`\n${k.toUpperCase()}`);
  for (const d of plan[k]) {
    const piece = spec.tokens[d.id];
    console.log(`  ${data.items[d.id].name}${piece ? ` (becomes ${piece[1]})` : ''} | ${d.slot} | ${d.boss} | +${d.gain.toFixed(1)} ${d.unit} (margin ${d.noise}) | ${d.kills < 50 ? 'few kills' : (100 * d.seen / d.kills).toFixed(1) + '%'} | about ${d.rivals.toFixed(1)} rivals${d.rivalSpecs.length ? ': ' + d.rivalSpecs.join(', ') : ''}`);
  }
  if (!plan[k].length) console.log('  none');
}
