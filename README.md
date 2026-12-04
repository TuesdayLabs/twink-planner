# Twink Planner

A shared, live gear planner for two WoW: Forever level-19 twinks. It's one static page (`index.html`) on GitHub
Pages, with shared state in Supabase.

**Status:** Sprint 1 MVP. The item data is an unchecked draft (see the banner on the page). A clean inventory
generated from the game's own client data replaces it in Sprint 3.

## How it fits together

- **Page:** `index.html`, plain JavaScript with no build step. It loads `supabase-js` v2 from jsDelivr.
- **Shared state** (Supabase Postgres): `characters`, `slots` (equipped and target item and enchant per slot),
  and `owned` (looted items per character). Live updates use Supabase Realtime `postgres_changes`.
- **Local state** (browser only): the tab, character and slot you're viewing, and buff toggles.

## Security model

- **The boundary is Row Level Security** (`supabase/schema.sql`). Every shared table allows reads and writes
  only to users in `public.members`. `anon` has no grants.
- **The publishable key in `index.html` is public by design.** Never put the secret key or the database
  password in this repo.
- **Sign-up is disabled in Supabase.** Users are invited from the dashboard, then added to `members` with
  `supabase/add-members.sql`, which is run in the SQL editor with real emails that are never committed.

## Setup (once)

1. Create the Supabase project with "Enable RLS on new tables automatically" ON and "Grant API access to new
   tables automatically" OFF.
2. In SQL Editor, run `supabase/schema.sql`.
3. Under Authentication:
   - Turn off "Allow new users to sign up".
   - Under URL Configuration, set Site URL to `https://tuesdaylabs.github.io/twink-planner/` and add the same URL
     to Redirect URLs.
   - Invite both emails.
4. After both invites are accepted, run `supabase/add-members.sql` with your real emails.
5. Put the Project URL and publishable key into `SUPABASE_URL` and `SUPABASE_KEY` in `index.html`.
