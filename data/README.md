# Planner data

**Last verified:** 2026-12-04 on live client build 1.60.1.71309 (generated files and A1-A3, A6, A10-A13);
other rows on 71139.

The planner's game data: items, enchants, dungeons and rules. Each file states its `client_build`, `generated` date
and `source`. Platform checks (auth, RLS, hosting) are in the top-level README under "What we've verified"; this
file covers the game data.

**Two folders, one copy of each file.** GitHub Pages serves only `docs/`, so the generated files live in
`docs/data/` and nowhere else: `scripts/build-inventory.py` in the WoW repo writes them there from local client data
(FUTURE_WORK P-4 (a)). Hand-written files stay in this folder (`data/`). The page reads `docs/data/`.

Rebuild after a new client build (Git Bash or PowerShell, normal user, any directory):
`py -I C:/Users/blink/Documents/WoW/scripts/wowq.py status --check`, then `wowq.py sync` if it says so, then
`py -I C:/Users/blink/Documents/WoW/scripts/build-inventory.py`. A rerun with nothing new changes no file (not even
the date), so `git diff docs/data/` is the patch log. `--check` writes nothing and exits 1 if a file would change.

## Files

| File | Made by | Source |
|---|---|---|
| `../docs/data/items.json` | Generator | Wearable items, required level <= 19, common and up, every class: stats and armor computed, `usable` (each class's level from which it can wear it), `effects` (Use/Equip spells), icon name, set, faction evidence, plus a `classes` block (skill gates) and a `stat_keys` legend |
| `../docs/data/items-60.json` | Generator (P-41, 2026-12-04) | The same fields for required level 20-60 (7,931 items on 71309); the page loads it only for a character above 19. No-requirement level-60 gear (Soulforge Armor, raid drops) is in `items.json` because its required level is 0 |
| `specs.json` (this folder) | Hand-written (P-41, 2026-12-04) | Talent specs per class (the three Classic trees; Feral split into tank and cat) with **our rough stat weights**, not simulations. Forever's client lists one specialization per class, so nothing here is client data. The generator checks every stat key against `stat_keys` and copies it to `../docs/data/specs.json`; the page ranks gear with it and `wowq.py fit` answers chat questions with the same numbers |
| `../docs/data/enchants.json` | Generator | Enchants a level-19 item can carry, each with its sources (recipe or item) and target slots |
| `../docs/data/consumables.json` | Generator | Potions, elixirs, scrolls, food, bandages, item enhancements, explosives, devices; required level <= 19 |
| `../docs/data/recipes.json` | Generator | Recipes that make any of the above: profession, skill-up thresholds, reagents, tools, the pattern items that teach them |
| `../docs/data/dungeons.json` | Generator (took over this folder's hand-written `dungeons.json`, same field names, 2026-12-04) | Group Finder bands for dungeons and battlegrounds with min <= 19, plus SFK and BFD (`in_bracket: false`), boss order, faction gate; also Forever zone bands (`zones`) |
| `../docs/data/bands.json` | Generator (P-46, 2026-12-07) | Every Group Finder band in client data at every level: `dungeons`, `raids`, `battlegrounds` (one row per bracket) and `zones` (with continent), each with `gf_activity`, `min`, `max` and a faction gate where the client has one. The page doesn't read it yet; `research/horde-leveling.md` points here instead of copying numbers |
| `../docs/data/goals-60.json` | `scripts/build-goals.py` in the WoW repo (P-52, 2026-12-05); rerun it after `build-inventory.py` | Best level-60 pre-raid items per slot for every class and spec, best first (top 5 per faction plus the spec's best Tier 0 and 0.5 piece), ranked by `specs.json`'s rough weights. Only items client data or a confirmed/corroborated fact proves obtainable without a raid: the class's own tier pieces (where they come from is not in client data, P-54), crafted, reputation. Left out and listed in `excluded_items`: PvP rank, raid-faction rewards, recipes that need a raid material in Classic. Dungeon drops with a corroborated or confirmed `facts.jsonl` source are in (WoW P-55, 2026-12-06: six Forever-only items). A drop whose boss comes only from Classic data (fan sites label these "in Classic") stays a `lead` and out of the list |
| `../docs/data/manifest.json` | Generator | Build, date and counts, for the page's "item data as of" stamp (P-6 (6)) |
| `guide-picks.json` | Written by hand | Our verdicts on items a published fan guide pointed us to, with client checks and a credit link. Not the guide's list or layout (its Terms) |
| `build-undead-priest-19.json` | Written by hand (P-23; seed for P-13's build) | The owner's priest twink: gear per slot, dungeon route. Labelled per fact, including `fan_addon` (ForeverDungeonJournal tables read locally, a few facts only) |
| `build-tauren-warrior-19.json` | Written by hand (WoW P-56, 2026-12-05) | A friend's Tauren warrior twink, Arms: gear per slot from `wowq fit` with `specs.json`'s weights, pruned to what a 19 can get. Drop sources are leads (one fan site or Classic knowledge) until they are facts in `facts.jsonl` |
| `build-undead-paladin-60.json` | Written by hand from `goals-60.json` (WoW P-52, 2026-12-05) | The owner's Undead paladin at 60, Protection, Main: Lightforge then Soulforge's Protection version in each tier slot, and crafted or reputation pieces elsewhere. Read by the WoW repo's `build-companion-data.py --build` for the in-game addon |
| `facts.jsonl` | Written by hand (P-14, the fact store), one fact per line, sorted by id; checked by `py -I C:/Users/blink/Documents/WoW/scripts/factstore.py check` | Facts client data lacks: Blizzard hotfixes (the source of `../docs/data/hotfixes.json`), tooltip-only stats, corroborated drop and quest sources. Each fact has a status: `confirmed` (Blizzard, client, tooltip or owner), `corroborated` (two fan sites), `logged` (one loot log), `lead` and `wrong` (kept, never shown). The generator joins only the first three; client data wins any conflict. warcraftdb's loot logs (R-45) are local only (its terms forbid public display, owner 2026-12-04): they live in the WoW repo's gitignored `cache/warcraftdb/` and are read only with `--local`, never into this repo |
| `../docs/data/hotfixes.json` | Generator, from `facts.jsonl` (kind `hotfix`), since 2026-12-04 | Blizzard hotfixes newest first, with machine-readable `rule` values and a label per entry. Replaced the hand-written `data/hotfixes.json`, retired 2026-12-04 (owner; P-14 (b)); add or fix a hotfix in `facts.jsonl` and rebuild |
| Fact overlay in the generated files (P-4 (b), part 1, 2026-12-04) | Generator joins `facts.jsonl`'s eligible facts (public file only) | A fact fills a stat client data lacks (`stats.<key>`, with `labels["stats.<key>"]`: status, checked, fact id, sources and their links) or adds an item `sources[]` entry (`kind` drop, quest or vendor, plus the fact's value and a `label`). Client data wins: a disagreeing fact goes to the file's top-level `conflicts` (counts in `manifest.json`), each one a FUTURE_WORK row. Every file carries `facts_checked`. Still to come: weapon damage and vendors (no facts yet; such fields are counted in `rules.facts_unhandled`, never dropped silently) |

## Labels

- **Client data:** read from the game's own data tables for the stated build. Exact for that build.
- **Tooltip:** read from a live item tooltip. Used where client data lacks the value (weapon damage, some "Equip:"
  lines such as spell power).
- **Blizzard:** an official post, dated.
- **Loot log:** a drop, quest or vendor source seen in a fan site's sniffed server data (warcraftdb, FUTURE_WORK
  R-45), stored with its sample size for drops (for example 2 drops in 9 kills), the date fetched and a link back.
  It is one source, so it is shown as less certain, and it never overrides client data. **Local only:** warcraftdb's
  terms forbid public display (owner 2026-12-04), so loot-log facts stay in the WoW repo's gitignored
  `cache/warcraftdb/` and never reach this repo or the public page; only a local build (`--local`) reads them.
  Samples are small (7 to 10 kills on the priest's three targets, 2026-12-04), so a chance is always shown with its n.

## Fixing a wrong value

Generated files are never edited by hand: fix the input and rebuild, and the git diff shows what changed. A
hand-written file is edited with the source and date. A fact found to be wrong is marked wrong, not deleted, so it
can't return in a later rebuild.

## Assumptions

The ones that could change a decision come first. Status is one of: verified by test, docs only, unverified, false.

| # | Assumption | Decision it drives | How checked | Status |
|---|---|---|---|---|
| A1 | The loot-log site shows Forever drops, not Classic's | Whether its drop data can be used at all | 2026-12-04 (R-45): items that exist only in Forever drop where Forever puts them (Rotmender's Treads from Rath'mael, Ruins of Lordaeron; Ogre Loincloth from Rhahk'Zor), and vendors stand in a Forever-only zone (Zephras Isle). Coverage is thin for drops: of 2,023 in-scope items fetched (all uncommon-and-up wearables), 31 have drop rows and 50 vendor rows, but 1,312 have quest rows | verified by test; drop coverage under 2% |
| A2 | Stats and armor computed from client data match tooltips | Client data as the base for item stats | 2026-12-04 on 71309: 12 items against warcraftdb tooltips, every value matched (armor on a cloth robe, mail legs, mail helm; about 20 stats over 9 stat codes, bows, a gun, wands, off-hands, a trinket, a main hand). It found one bug, fixed: bows used the chest budget column, about 4x too high (`wowq_core.rpp_column`). **Spread check 2026-12-04 (R-45 step 5, 71309):** `items.json` against 953 warcraftdb tooltips captured in game (the site's own rendered tooltips were left out: they drop resistances). Armor matched on leather 169/169, mail 113/113, plate 23/23, shields 26/26, cloth 222/226; stats 1,665 matched, 3 differed. The misses: three back-slot items whose `items.json` armor is too high (Golem War Cloak 96 vs 24, Crystal Thread Cloak 61 vs 21, Wispy Cloak 10 vs 8; FUTURE_WORK R-46), Cleansed Vilebranch Medallion's attack power (R-46), and Chestnut Mantle, whose capture predates the 71309 hotfix that made it rare (client data right). It also found negative stats one point short (`stat_value`, fixed by A the same day) | verified by test across slots and armor types; back-slot armor open (R-46) |
| A3 | Spell power and healing "Equip:" lines are often missing from client data | Taking those lines from tooltips | Scale measured 2026-12-04 (R-45 step 5, 71309): of 953 items with an in-game tooltip capture, `items.json` lacks 49 Equip values on about 45 items (about 5%), nearly all spell power on staves, wands and daggers (Celestial Stave +46, Black Crystal Dagger +52, Thane's Hammer +38). The values are in the local warcraftdb facts as leads; publicly they need a second source or a live tooltip | verified by test; about 5% of items |
| A4 | Weapon damage can't be computed from client data | Taking damage from tooltips | One staff: computed 47-71 vs tooltip 35-53 | verified by test on 1 item |
| A5 | The item's race mask gives its faction | Faction filter | 5,666 of 5,671 wearable items at level 19 or below allow every race | **false**: faction has to come from the quest or vendor side |
| A6 | Icons can be named from client data | Item icons | The client's own `ManifestInterfaceData` turns the file ID into a name (no community list needed); items whose `Item` row has no icon use their appearance's default icon. 21 of 4,543 items have none. Names matched the expected icons on 5 items (Bloody Apron `inv_chest_cloth_24`) | verified by test |
| A7 | "Usable at 19" can be derived per class | Class filter | Weapon and armor skills with level gates are in client data (polearms at 20, mail for hunters and shamans at 40) | verified by test |
| A8 | Group Finder bands are the dungeon level ranges | Dungeon list and level ranges | Client data, unchanged from beta to live | verified by test |
| A9 | Profession skill tops out at 150 before level 20 | Which crafted items a twink can make | Trainer gates (skill 50 at level 10, 125 at 20) come from fan sites | docs only |
| A10 | An item with required level 0 can be worn at 19 | Which items the page offers a twink | True as a rule, but the gate is getting the item: 1,532 items in `items.json` have req 0 at item level above 30, 1,456 of them BoP drops from high content (Icebane Leggings, item level 80). Classic Era 1.15.9 client data has req 0 on the same items, so this isn't a Forever change. The 36 BoE ones (Engineering goggles) really are twink gear. Until sources land (P-4 (b)), the page should not present those BoP items as obtainable. Widened 2026-12-05 to item level 25 and up (P-56): quest rewards carry no level either, the quest does (Brutal Hauberk, item level 30, quest needs 20). That adds 173 items at item level 25-30 (23 rare), a few of which a 19 may earn; a source fact lifts each | verified by test (client data); obtainability waits for sources |
| A11 | The stat codes named in `items.json` mean what their key says | Stat totals | 45 (`spell_power`, damage and healing both), 84-89 (school spell damage), 113 (Mining), 127 and 131 (attack power vs Demons, Beasts): one tooltip each on 71309. 20 Forever-only codes (on 53 items) stay `stat_N` until checked. Rating codes (hit, crit, dodge and so on) keep their standard names; how Forever words them is unchecked | verified by test for the named codes |
| A12 | Shaman dual wield from level 1 | Off-hand weapons for shamans | `SkillRaceClassInfo` gives Dual Wield to shamans with no level gate (warriors and hunters 20, rogues 10). Unusual for a Classic-based game; may need a talent the data doesn't show | unverified; parked 2026-12-04 (owner has no shaman). Revives when anyone checks a shaman's spellbook, or a Forever source (trainer list, patch note) settles it. Until then the page should not offer shamans an off-hand weapon below the level a source gives |
| A13 | Use-effect text is complete | Consumable and item tooltips on the page | 187 of 1,223 texts keep a token client data can't fill, flagged `text_incomplete`: food totals (server-side, e.g. Tough Jerky "72 health over 18 sec" vs 21 per tick in client data) and Season-of-Discovery rune formulas. Some rune-engraving items in `consumables.json` may not exist in Forever at all | verified by test (count); rune items' existence unverified |
| A14 | A level-1 BoE epic is twink gear | Slot picker suggestions and the Items list | Not shown so far. Forever 1.60.1.71309 holds 108 epic copies of Molten Core's loot (Tier 1 sets, Bonereaver's Edge, Quel'Serrar, Benediction and the rest; ids 288823-289303) at item level 30-40 with required level 1, most of them BoE and added by that build's hotfixes. The level-60 originals are mostly absent from the client data, and Wowhead (2026-12-04) lists no drop, vendor or quest for them. Until a source lands in the fact overlay, the page labels any epic with required level 0-1, no source and no profession requirement (shirts and tabards excepted: no stats, and some are real rewards) "Source unknown", leaves it out of the slot picker, and hides it in Items behind the same checkbox as A10. A rule, not an id range, so new copies are caught. Today it catches those 108 plus one developer item (Invisible Dagger) | open: no source yet; the rule is verified by test |

Redundancy per rebuild: a second source on key fields where one exists, five items spot-checked in game by the owner
(one minute), and the rebuild diff as the patch log.
