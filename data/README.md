# Planner data

**Last verified:** 2026-12-04 on live client build 1.60.1.71139.

The JSON in this folder is what the planner knows about items, dungeons and rules. Each file states its
`client_build`, `generated` date and `source`. Platform checks (auth, RLS, hosting) are in the top-level README under
"What we've verified"; this file covers the game data.

GitHub Pages serves only `docs/`, so the page reads copies under `docs/data/`. This folder is the source of record.
The generator is not built yet; when it is, it copies the files across.

## Files

| File | Made by | Source |
|---|---|---|
| `dungeons.json` | Written by hand; the generator takes it over with the same field names | Client data (Group Finder level bands) |
| `hotfixes.json` | Written by hand | Blizzard's hotfix posts |
| `guide-picks.json` | Written by hand | Our verdicts on items a published fan guide pointed us to, with client checks and a credit link. Not the guide's list or layout (its Terms) |
| `build-undead-priest-19.json` | Written by hand (P-23; seed for P-13's build) | The owner's priest twink: gear per slot, dungeon route. Labelled per fact, including `fan_addon` (ForeverDungeonJournal tables read locally, a few facts only) |
| Items, sources, recipes, enchants, consumables, professions | Generator, not built yet | Client data, plus loot logs for drops and quests |

## Labels

- **Client data:** read from the game's own data tables for the stated build. Exact for that build.
- **Tooltip:** read from a live item tooltip. Used where client data lacks the value (weapon damage, some "Equip:"
  lines such as spell power).
- **Blizzard:** an official post, dated.
- **Loot log:** a drop or quest source seen in a fan site's player logs, stored with its sample size (for example
  3 drops in 17 kills), the date fetched and a link back. It is one source, so the page shows it as less certain.
  It never overrides client data; a conflict is investigated.

## Fixing a wrong value

Generated files are never edited by hand: fix the input and rebuild, and the git diff shows what changed. A
hand-written file is edited with the source and date. A fact found to be wrong is marked wrong, not deleted, so it
can't return in a later rebuild.

## Assumptions

The ones that could change a decision come first. Status is one of: verified by test, docs only, unverified, false.

| # | Assumption | Decision it drives | How checked | Status |
|---|---|---|---|---|
| A1 | The loot-log site shows Forever drops, not Classic's | Whether its drop data can be used at all | Not yet: compare 2-3 items whose drops changed in Forever | unverified |
| A2 | Stats and armor computed from client data match tooltips | Client data as the base for item stats | 2 armor items and the stats on a few items matched; needs a spread across slots and armor types | verified by test on a few items, spread unverified |
| A3 | Spell power and healing "Equip:" lines are often missing from client data | Taking those lines from tooltips | Missing on 4 items (one with no row even in server hotfixes), present on 2 | verified by test, scale unknown |
| A4 | Weapon damage can't be computed from client data | Taking damage from tooltips | One staff: computed 47-71 vs tooltip 35-53 | verified by test on 1 item |
| A5 | The item's race mask gives its faction | Faction filter | 5,666 of 5,671 wearable items at level 19 or below allow every race | **false**: faction has to come from the quest or vendor side |
| A6 | Icons can be named from client data | Item icons | Client data has an icon file ID for 30,396 of 32,011 items; turning an ID into a file name needs a community file list | ID verified by test, name unverified |
| A7 | "Usable at 19" can be derived per class | Class filter | Weapon and armor skills with level gates are in client data (polearms at 20, mail for hunters and shamans at 40) | verified by test |
| A8 | Group Finder bands are the dungeon level ranges | Dungeon list and level ranges | Client data, unchanged from beta to live | verified by test |
| A9 | Profession skill tops out at 150 before level 20 | Which crafted items a twink can make | Trainer gates (skill 50 at level 10, 125 at 20) come from fan sites | docs only |

Redundancy per rebuild: a second source on key fields where one exists, five items spot-checked in game by the owner
(one minute), and the rebuild diff as the patch log.
