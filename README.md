# Twink Planner

A shared, live gear planner for a small group of friends (up to about 10) building WoW: Forever level-19 twinks.
It's one static page (`docs/index.html`) on GitHub Pages, with shared state in Supabase.

**Public by design, one live environment.** Every visitor's browser downloads the page's code, so the repo is
public too; nothing in it is secret, and Row Level Security is what protects the data. Pages publishes only the
`docs/` folder (Settings > Pages: `main`, `/docs`); pushing to `main` is deploying. There is no dev copy: schema
changes go to the live project as migrations, are mirrored in `supabase/schema.sql`, and `supabase/rls-test.sql`
must pass after each one.

**Status:** Sprint 1 MVP. The item data is an unchecked draft (see the banner on the page). A clean inventory
generated from the game's own client data replaces it in Sprint 3.

## How it fits together

- **Page:** `docs/index.html`, plain JavaScript with no build step. It loads `supabase-js` v2 from jsDelivr.
- **Shared state** (Supabase Postgres): `characters` (one row per build, with its owner), `slots` (equipped and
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
| RLS lets members read all builds and only owners and co-editors write; anon gets nothing | The whole security model | **By effect:** `rls-test.sql`, 58/58 |
| "Grant API access automatically: off" means no table grants | Grants in `schema.sql` | **Wrong, fixed:** Supabase's default privileges still granted ALL. rls-test check 32 caught it; `schema.sql` now revokes all first |
| The request label is the Discord username (`full_name`), which members can't change | Admins can tell who is asking | **By effect:** first two real sign-ins |
| Join requests file and show up for the admin | The friend flow | **By effect** 2026-12-04: filed, shown in Group, Approve let the second account into the planner. Reject and Remove in the page are **unverified** |
| Live updates reach a second signed-in member | "Shared live planner" | **Unverified:** only one member so far |
| Removing a member ends their access at once | Kicking someone out | **By effect** in rls-test (database); **unverified** in the page |
| Pages serves only `docs/` | Nothing else is published | **By effect:** site live 2026-12-04 |
| No secrets in the repo, history included | Public repo | **By effect:** gitleaks, 8 commits, 2026-12-04 |
| Supabase Storage can't host the page (HTML served as plain text) | Hosting on GitHub Pages | **Docs only** |
| The built-in mailer reaches only the org's team, 2 per hour | Discord sign-in, not email | **Docs only** (moot: email sign-in is off) |
| The free project pauses after about a week idle; a dashboard click restores it | Friends may hit a sleeping site | **Docs only.** What the page shows while paused is **unverified** |
| Supabase gives us no restorable backup on the free plan | `pg_dump` is our backup (P-7) | **Unverified** |
| jsDelivr's floating `supabase-js@2` stays safe | Every session runs it | **Unverified, a risk:** pin it with SRI (P-7) |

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
