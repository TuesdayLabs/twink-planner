# Twink Planner

A shared, live gear planner for a small group of friends (up to about 10) building WoW: Forever level-19 twinks.
It's one static page (`docs/index.html`) on GitHub Pages, with shared state in Supabase.

**Public by design, one live environment.** Every visitor's browser downloads the page's code, so the repo is
public too; nothing in it is secret, and Row Level Security is what protects the data. Pages publishes only the
`docs/` folder (Settings > Pages: `main`, `/docs`); pushing to `main` is deploying. There is no dev copy: schema
changes go to the live project as migrations, are mirrored in `supabase/schema.sql`, and `supabase/rls-test.sql`
must pass after each one.

**Status:** Sprint 2 (2026-12-04). The page reads the generated data in `docs/data/` (below): item stats,
quality, item levels and icons, the enchant list, dungeon level bands and boss names, and the item buffs' values
come from client data, and drop sources from the fact overlay where it has one. Still the first draft, labelled
so on the page: our picks, their drop locations where no fact covers them, which boss drops which pick, XP
notes, and the two spell buffs (camp chair, Fortitude).

## What the page has

- **Header:** search (press `/`) over characters, items and dungeons; the character switcher (every build in the
  group, plus New character); Group; the account menu (sync time, export, sign out). Tabs: Home, Gear, Dungeons,
  Raid loot, Checklist, Crafting, Consumables, Items.
- **Home:** your characters and the group's as cards (class icon, level, race and class, role, slots filled,
  looted count), a New character card, and how the site works.
- **New character:** name, faction, race, class, level, role, and a spec and off-spec (optional). Any member can
  create builds; the creator owns them and can delete them. Every class is offered for every race (the page
  doesn't check Forever's pairs).
  Create plans the best item and enchant in every slot; the Gear tab's **Fill empty slots + enchants** does the same
  for an existing build without replacing anything planned. Enchants the weights can't judge (run speed, Crusader,
  scopes, tinkers) are hand picks by role in `enchPick`; ones the character's level can't get are left out.
- **Gear:** the character frame with item icons, Spec and Off-spec pickers under the name (owner and co-editors),
  the slot picker (our picks, then every client item that fits the slot and class), stats and buffs. With a spec
  set, the list ranks by that spec's rough weights (`specs.json`, ours, not simulations), with a "Ranked for"
  switch to the off-spec; items in a set carry a "Best for <spec>" chip, so the spec versions of one set (Soulforge
  Chestguards for Protection, Embrace for Holy) are easy to tell apart. Without a spec it ranks by class. A
  character above 19 also gets `items-60.json` (loaded on first use) and no-requirement endgame gear that the twink
  rule (A10) hides; our hand picks are the twinks' kit, so they show only up to 19. The level button is the twink's
  18/19 switch and does nothing at other levels. Base stats (no gear) are known only for the two seeded race-class
  pairs, as draft numbers; any other character shows what gear and buffs add, labelled so.
- **Upgrade view** (WoW P-74): every row in a slot's lists carries Upgrade +n%, Sidegrade (within 3%) or
  Downgrade, from the same weights the list is ranked by, plus a per-stat line over every stat those weights count
  (armor included). "Compare with" switches the base from the plan pick to what the last Import from game said is
  worn (an empty worn slot makes everything an upgrade); "Upgrades only" hides the rest; the paper doll marks a slot
  (green ▲) when a better reachable item exists. `specs.json` also has a Flag carrier set per class (ours, rough:
  Stamina first).
- **Professions** (WoW P-65, P-75, `recipes.json`): two primary-profession pickers beside Plan as and Spec, saved
  with the build in `characters.professions` (since P-75; only the build's editors change them, and a device-only
  choice from before moves into the build on first load). A "What would a profession add?" panel in Gear lists, per
  primary profession, the slots where its best reachable piece beats the plan pick, with the gain; the item panel
  shows the recipe's reagents, tools and the Plans item that teaches it (where that drops is unknown until a fact
  lands). Gear only a profession can have, an item
  that needs a skill to wear (Engineering goggles) or a bind-on-pickup craft (Forever's Veteran's and Brawler's
  sets), shows in the slot list and the Levelling panel only for that profession and only up to the level's skill
  cap (150 below 20; A9). Fishing, First Aid and Cooking gear always shows. Each such item carries a
  "<Profession> <skill>" chip, BoE crafts a "Crafted" chip, and the item panel says what makes it. A "Crafted or
  profession gear only" box narrows the slot list, and a line counts what other professions would add. Our hand
  picks stay listed with a "Not your profession" tag when they need one the character lacks. A recipe counts by its
  yellow skill, since the skill to learn it isn't in client data; recipes cover items up to required level 19, so
  a Main's level 20-60 crafts aren't gated yet.
- **Enchants** (`enchants.json`): permanent enchants only (stones, oils and lures are left out), named after the
  recipe or item that applies them with the stats client data gives, since some client names are stale. Weapon
  and off-hand options follow the item in the slot ("2H Weapon" needs a two-hander, "Shield" a shield,
  "Off-Hand" a held item); an enchant that no longer fits the item stays shown but isn't counted. Picks saved
  before this list (draft ids such as `stam9`) map to their client enchant; the two the game's data doesn't have
  (neck +4 Stamina, chest +100 Health) show as an old pick that counts nothing. Whether a twink can get an
  enchant's source (Zandalar signets, Argent Dawn mantles) is not checked.
- **Consumables** (WoW P-87; `consumables.json`, `consumables-60.json`, `raid-consumables.json`, `prices.json`, all
  loaded the first time the tab opens). **Raid picks:** common raid consumables for a role (tank, healer, caster,
  melee, Hunter; the default follows the character's spec), grouped as flasks, elixirs, potions, protection potions,
  food, oils and stones, each tagged Core, Situational or Progression with a one-line why, and a line adding up one
  of each Core pick at the last scanned price. Which ones raiders bring is ours and rough (`data/raid-consumables.json`:
  Classic habit, not checked on Forever); the effects are the client's text. **Explore all:** every consumable in
  client data, searchable by name or effect, by type, up to the character's level or any level, sorted by level or
  AH price. **Under every item:** the AH price from the owner's Auctionator scans with how old it is and how many were
  up, or "not seen in the last Auctionator scan". A pick above the character's level says "Needs level N".
- **Raid loot** (WoW P-138; `raid-loot.json`; `docs/raid-loot.js`): what to soft reserve in Hyjal Summit, Barrow Deeps
  or Onyxia's Lair for any of 28 specs. Tick the bosses the raid kills and the raid pieces already worn; it lists
  Reserve, Backup and Just roll, by expected gain (the upgrade x its drop chance x the odds against the other specs
  likely to want it). Tanks rank by survival or threat. Gains and drop counts are Classic WoW Forever's (CC BY 4.0:
  the credit line on the page is a licence term); Feral tank is ours, rough. Rebuilt by the WoW repo's
  `scripts/build-raid-loot.py --fetch`. Same answer in a terminal: `node tools/reserve.mjs "<spec>" <raid>`.
- **Professions tab** (WoW P-107; `crafts.json`, `prices.json`; `docs/professions.js`): every recipe of a
  profession at any skill (Blacksmithing first, the rest to follow) with what it earns at the AH: mats priced each,
  the product's last price, profit after the 5% AH cut and the margin over mats, how many were up, a trend tag
  (steady, rising, falling, or thin data) from the daily lows of the last 14 scan days, and the plan: trainer,
  or its AH price, the skill to learn it and the specialization it needs. Filters (profession, skill range,
  specialization, sellable only, profitable only, steady price only, search) and sort are saved on the device; not
  tied to a character. Profit is worked out in the page, so a new scan needs only `build-prices.py`.
- **Dungeons** (`dungeons.json`): Group Finder level bands, boss names and faction limits from the client. A
  client dungeon with no draft entry (Hall of Thanes, Ruins of Lordaeron) gets its own page; items whose
  fact-overlay source names a dungeon appear there under "Drops with a checked source".
- **Items:** every wearable client item up to required level 19 (BoP quest rewards whose quest needs more
  than 19 sit in `items-60.json` instead, data/README.md A15), filterable by name, slot, class and quality. By
  default it hides BoP items with no real level requirement (0 or 1) from item level 25 up that no source places
  in reach (data/README.md A10), and level-1 epics with no known source, labelled "Source unknown" (A14). An item opens a panel: full stats, Equip on the current character, Mark looted,
  and a link to its Wowhead Forever page.
- **Icons** load from Blizzard's own icon server (`render.worldofwarcraft.com`, the one its armory uses), so each
  visitor's browser contacts Blizzard for them. Names come from client data; a missing one shows the question mark.

## Item data

Generated JSON in **`docs/data/`** (served by Pages at `https://tuesdaylabs.github.io/twink-planner/data/<file>`):
`items.json`, `items-60.json` (required level 20-60), `enchants.json`, `consumables.json`, `consumables-60.json`
(required level 20-60, plus tradeable stones, oils, healthstones and feasts), `raid-consumables.json` (the hand list
in `data/`, copied after every id and name is checked against client data), `recipes.json`,
`dungeons.json`, `bands.json` (every Group Finder band at every level: dungeons, raids, battleground brackets,
zones; not read by the page yet), `specs.json` (copied from the hand-written `data/specs.json` after its stat keys are checked) and
`manifest.json`. Every file carries `client_build` and `generated`. They are written by `scripts/build-inventory.py` in the WoW research repo
from local client data, never by hand; field meanings, labels, how to rebuild and what has been checked are in
`data/README.md`. Drops, quests, vendors and weapon damage are not client data and arrive later through the fact
overlay (`data/facts.jsonl`). The page loads each file on its own: one that fails leaves its part of the page on
the hand-typed draft, labelled "draft". `hotfixes.json` isn't read yet (P-39).

**`prices.json`** (P-87) is the one data file not from client data: `scripts/build-prices.py` in the WoW repo reads
Auctionator's SavedVariables on the owner's PC (read only) and writes the last minimum buyout, the day seen and the
count up for consumables, enchanting mats and scrolls (P-98) and every reagent, product and plan in `crafts.json`;
crafted products also carry their daily lows for the last 14 scan days (P-107). No realm, account or character
name. It is as fresh as the last scan: to refresh, do a full scan with Auctionator at the AH, `/reload` or log out
(Auctionator writes its file then), run `py -I scripts/build-prices.py` from the WoW repo, and push.

**`crafts.json`** (P-107) is client data from `scripts/build-crafts.py` in the WoW repo (not build-inventory):
every recipe of the professions listed in it, with product, reagents, skill-up colours, cooldown and the teaching
plan's learn skill, specialization and binding. Rebuild it after a client sync, then run `build-prices.py`.

## How it fits together

- **Page:** `docs/index.html`, plain JavaScript with no build step. It loads `supabase-js` from this site:
  `docs/vendor/supabase-js-<version>.js`, the package's own browser bundle (MIT, licence beside it), pinned. See
  "Updating supabase-js".
- **Shared state** (Supabase Postgres): `characters` (one row per build, with its owner, level, and spec and off-spec ids from `specs.json`), `slots` (equipped and
  target item and enchant per slot), `owned` (looted items per build) and `build_editors` (co-editors the owner
  added). Live updates use Supabase Realtime `postgres_changes`.
- **Local state** (browser only): the tab, character and slot you're viewing, and buff toggles.

## Security model

- **The boundary is Row Level Security** (`supabase/schema.sql`). Only users in `public.members` can read
  anything, and every member reads every build. A build, its slots and its owned items can be changed only by the
  build's owner and the co-editors the owner adds. Only the owner deletes a build or changes its co-editors; a
  co-editor can remove themselves. Nobody can change a build's id or owner. Who-changed-it stamps (`updated_by`,
  `added_by`) are set by the server. Removing someone from `members` ends all their access, even to their own
  builds. `anon` has no grants.
- **Sign-in is Discord, and sign-ups are ON.** Anyone with a Discord account can get a login, and that login
  reaches nothing. Signing in files a join request (`join_requests`). An admin approves it (`approve_member()`) or
  rejects it in the page. The name the admin sees next to a request comes from the Discord account, filled in by
  the server, so a requester can't pose as someone else. `is_admin` can only be set from the SQL editor. Discord
  only confirms identity; no planner data goes to it. No email is ever sent (Supabase's built-in mailer only
  reaches the org's own team).
- **`supabase/rls-test.sql` checks all of that** with four throwaway users and rolls itself back. Run it after any
  change to `schema.sql`.
- **The publishable key in `docs/index.html` is public by design.** Never put the secret key, the database password
  or the Discord client secret in this repo (the client secret lives in the Supabase dashboard and Vaultwarden).

## What we've verified

**Last verified:** 2026-12-04. Every assumption that a decision rests on, and how far it has been checked:
**by effect** (seen working), **docs only** (read, not tested) or **unverified**. Re-check a row when a decision
depends on it, and move it up only with evidence.

| Assumption | Drives | Status |
|---|---|---|
| RLS lets members read all builds and only owners and co-editors write; anon gets nothing | The whole security model | **By effect:** `rls-test.sql`, 74/74 (2026-12-07, after `characters.professions` (P-75): a member can't set another's professions, a co-editor can set and clear them, and a name outside the primary list, three names, a repeat or a null element is refused) |
| "Grant API access automatically: off" means no table grants | Grants in `schema.sql` | **Wrong, fixed:** Supabase's default privileges still granted ALL. rls-test check 32 caught it; `schema.sql` now revokes all first |
| The request label is the Discord username (`full_name`), which members can't change | Admins can tell who is asking | **By effect:** first two real sign-ins |
| Join requests file and show up for the admin | The friend flow | **By effect** 2026-12-04: filed, shown in Group, Approve let the second account into the planner. Reject and Remove in the page are **unverified** |
| Live updates reach a second signed-in member | "Shared live planner" | **Unverified** end to end (only one real member so far). The page's handling of an incoming change is **by effect in CI** against a mocked Realtime event |
| Anon (public key, no sign-in) gets no data over Realtime | The public key stays harmless | **By effect** 2026-12-04 (`tests/anon-realtime.mjs` plus a throwaway insert and delete as admin): the anon subscription is accepted, but the INSERT notice arrives as `Error 401: Unauthorized` with an empty record, and the DELETE notice with an empty old record. Anon learns only that a table changed, and when. Accepted; revisit before open sign-up (P-9) |
| The page works on phones and tablets | Friends use it on phones | **By effect, emulated:** CI on Chromium and WebKit at 360, 390x844, 820x1180, 1180x820 and 1440 ("Phones and tablets" above). A real-device check is pending (home-security's iOS simulators) |
| Removing a member ends their access at once | Kicking someone out | **By effect** in rls-test (database); **unverified** in the page |
| Pages serves only `docs/` | Nothing else is published | **By effect:** site live 2026-12-04 |
| No secrets in the repo, history included | Public repo | **By effect:** gitleaks, 8 commits, 2026-12-04 |
| Supabase Storage can't host the page (HTML served as plain text) | Hosting on GitHub Pages | **Docs only** |
| The built-in mailer reaches only the org's team, 2 per hour | Discord sign-in, not email | **Docs only** (moot: email sign-in is off) |
| The free project pauses after about a week idle; a dashboard click restores it | Friends may hit a sleeping site | **Docs only.** What the page shows while paused is **unverified** |
| Supabase gives us no restorable backup on the free plan | `pg_dump` is our backup (P-7) | **Unverified** |
| The `supabase-js` every session runs is the release we chose | Every member's session token passes through it | **By effect** 2026-12-08 (P-7 (1)): no longer a floating jsDelivr `@2`. `docs/vendor/supabase-js-2.120.0.js` is `dist/umd/supabase.js` from `npm pack @supabase/supabase-js@2.120.0` (npm checked the tarball against the registry's sha512 `OYTEJXaN…xgRlA==`); `tests/vendor.spec.mjs` pins its sha384, checks the page loads it and nothing from jsDelivr, and starts the real client in a browser. Whether that release itself is sound is upstream's trust, as before |

## Updating supabase-js

The bundle changes only by a reviewed commit, never by itself. Wait at least 7 days after a release (the same
cooldown as Dependabot), read its changelog, then in Git Bash (normal user) from `apps/twink-planner`:
`npm view @supabase/supabase-js version dist.integrity`, then `npm pack @supabase/supabase-js@<version>` into a
scratch folder (npm checks the tarball against that integrity), and copy `package/dist/umd/supabase.js` to
`docs/vendor/supabase-js-<version>.js` and `package/LICENSE` to `docs/vendor/LICENSE-supabase-js.txt`. Delete the old
bundle, change `SUPABASE_JS` in `docs/index.html` and `PINNED` in `tests/vendor.spec.mjs` (the new sha384), run the
suite, then push.

## Phones and tablets

**Last verified:** 2026-12-04, by CI. There is no native app: the public page has to work well on a phone or
tablet, and every page change follows this standard (WoW repo FUTURE_WORK P-19):

1. Mobile-first layout, checked at 360 px (small Android), 390x844 (iPhone), 820x1180 and 1180x820 (iPad) and
   1440 (desktop).
2. The page never scrolls sideways. Wide tables scroll inside their own box.
3. Tap targets are at least 44x44 px (Apple's guideline; WCAG 2.2's floor is 24 px). On touch devices the page
   adds a `touch` class to `<html>`, and the `.touch` CSS rules enforce this.
4. Inputs and selects are 16 px or more on touch devices, because iOS Safari zooms in on smaller ones.
5. No information only reachable by hover. Every item has a "Show stats" button (`.info-btn`, a real `<button>`
   with `aria-expanded`). It opens the tooltip on tap or with the keyboard, as a bottom sheet on narrow screens,
   and an outside tap, Escape or ✕ closes it.
6. No visible text below 10 px.

## Tests and CI

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

- **gitleaks**, scanning the whole history.
- **Playwright** (`tests/`):
  - The UI logic runs against a fake Supabase (`tests/fake-supabase.mjs` is served in place of the supabase-js
    import, and every real `*.supabase.co` request is blocked; icon requests get a 1x1 stand-in). It covers
    sign-in states, read-only guards, Approve, Realtime, escaping, the join banner, 12-hour times, and the site
    flow (`ux.spec.mjs`: Home roster, New character, delete, search, Items filters, the item panel, icons, and
    client data winning over the draft), and the generated data (`data.spec.mjs`: enchants and old picks,
    weapon-enchant fit, dungeon bands and bosses, buff values, sources, and the draft fallback when a file fails).
  - Every rule above is checked on each device profile, with a screenshot per tab in the run's artifact
    (14 days).
  - The `live` project checks that the public key reads no rows and can't call the admin functions. It asserts
    counts only and keeps no traces, so a failure can't publish real data.
- WebKit (iPhone, iPad) runs only in CI. Locally, run the Chromium projects from the repo folder:
  `npm ci`, then `npx playwright install chromium`, then `npx playwright test`. The test server listens on 4173;
  when two sessions test at once, give each its own port (`PW_PORT=4174 npx playwright test`), or one run's server
  stops under the other.
- A known gap is marked `test.fail(...)` with its backlog row in the note. Fixing the gap turns that test red
  until the mark is removed.

## Setup (once)

1. Create the Supabase project with "Enable RLS on new tables automatically" ON and "Grant API access to new
   tables automatically" OFF.
2. In SQL Editor, run `supabase/schema.sql`.
3. Discord Developer Portal: New Application > OAuth2. Add the redirect
   `https://<project-ref>.supabase.co/auth/v1/callback` and copy the Client ID and Client Secret (save the
   secret in Vaultwarden).
4. Under Authentication:
   - Sign In / Providers: enable **Discord** with that Client ID and Secret; turn **Email** off.
   - Leave "Allow new users to sign up" **on** (the join-request list is the gate, not sign-up).
   - URL Configuration: set Site URL to `https://tuesdaylabs.github.io/twink-planner/` and add it to Redirect URLs.
5. Put the Project URL and publishable key into `SUPABASE_URL` and `SUPABASE_KEY` in `docs/index.html`.
6. Sign in on the page with Discord once, then run `supabase/add-members.sql` (local copy, your Discord email) to
   make yourself the admin.
7. Run `supabase/rls-test.sql`. The red error box must say `RLS TEST PASSED`.

`schema.sql` is safe to re-run; re-running it is how a schema change reaches the live database.

## Adding a friend

1. Send them the page link. They sign in with Discord and land on "waiting for approval".
2. You see them on the waiting list in the page, with their Discord name. Click Approve (or Reject).

Removing someone: the Remove button on the member list (admins only). Their builds stay, read-only.
