// Builds /pexport strings the way the PlannerExport addon does (WoW repo addons/PlannerExport/Codec.lua:
// PEX1:<adler32 hex>:<base64 JSON>), plus a warrior export fixture. Shared by import and mode tests.
import { expect } from '@playwright/test';

function adler32(buf) {
  let a = 1, b = 0;
  for (const x of buf) { a = (a + x) % 65521; b = (b + a) % 65521; }
  return b.toString(16).padStart(4, '0') + a.toString(16).padStart(4, '0');
}
export function pex(payload) {
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  return `PEX1:${adler32(buf)}:${buf.toString('base64')}`;
}

// Client item ids of some picks, read from the loaded page (they come from docs/data/items.json).
export const KEYS = ['golemguard_chest', 'cruel_barb', 'first_mate_band', 'insignia_horde', 'blackened_defias_armor', 'cultists_armguards', 'direhammer_leggings'];
export async function clientIds(page) {
  await page.waitForFunction(() => INV && INV.size > 0);
  const ids = await page.evaluate(keys => Object.fromEntries(keys.map(k => [k, ITEMS[k] && ITEMS[k].genId])), KEYS);
  for (const k of KEYS) expect(ids[k], `${k} has a client id`).toBeTruthy();
  return ids;
}

export function warriorExport(ids, overrides = {}) {
  return {
    schema: 'planner-export/1', addon: 'PlannerExport', exportedAt: '2026-12-05 20:15:00',
    character: { name: 'Brisket', class: 'WARRIOR', className: 'Warrior', race: 'Tauren', raceName: 'Tauren', level: 19 },
    equipped: [
      { slot: 5, slotName: 'chest', itemID: ids.golemguard_chest, name: 'Golemguard Chest' },     // differs from the plan
      { slot: 16, slotName: 'mainhand', itemID: ids.cruel_barb, name: 'Cruel Barb' },            // matches
      { slot: 11, slotName: 'finger1', itemID: ids.first_mate_band, name: 'First Mate Band' },   // the plan has it in finger2
      { slot: 13, slotName: 'trinket1', itemID: ids.insignia_horde, name: 'Insignia' },          // plan slot emptied in a test
      { slot: 1, slotName: 'head', itemID: 999999, name: '<b>Not ours</b>' },                     // not in our data
    ],
    bags: [
      { bag: 0, slot: 1, itemID: ids.blackened_defias_armor, count: 1 },
      { bag: 0, slot: 2, itemID: 6948, count: 1 },   // Hearthstone: not gear
    ],
    bank: { at: '2026-12-05 20:10:00', character: [{ bag: -2, slot: 1, itemID: ids.cultists_armguards }], account: [{ bag: -3, slot: 1, itemID: ids.direhammer_leggings }] },
    quests: [],
    ...overrides,
  };
}
