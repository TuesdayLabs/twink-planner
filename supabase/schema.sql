-- Twink Planner: shared state schema.
-- Paste into Supabase > SQL Editor and run. Safe to re-run, including on a
-- database that already has the Sprint 1 version (it drops the old policies).
--
-- Security model: the ONE authorization boundary is Row Level Security below.
-- Sign-in is Discord, with sign-ups ON, so anyone with a Discord account can get
-- a login; that login reaches nothing until an admin approves its join request.
-- Only users listed in public.members can read planner data. Every member reads
-- every build; a build is edited only by its owner and the co-editors the owner
-- adds (public.build_editors). The publishable key in the web page is not a
-- secret; without a member login it reaches nothing. anon gets no grants, except
-- one function: addon_sync_get(token) in section 9, which returns only the addon
-- string of the member whose sync token it is, and nothing without a valid token.

-- 1. Allowlist ------------------------------------------------------------
create table if not exists public.members (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Player' check (char_length(display_name) between 1 and 32),
  added_at     timestamptz not null default now()
);
-- Admins approve join requests. Set only from the SQL editor (add-members.sql):
-- authenticated has no UPDATE or INSERT grant on members, so nobody self-promotes.
alter table public.members add column if not exists is_admin boolean not null default false;
alter table public.members enable row level security;

-- SECURITY DEFINER so policies can check membership without recursing into
-- members' own RLS. search_path pinned empty; every name is schema-qualified.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.members m where m.user_id = auth.uid());
$$;
revoke execute on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.members m where m.user_id = auth.uid() and m.is_admin);
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Members see the whole group (so each build can show its owner's name); outsiders see nothing.
drop policy if exists members_read_self on public.members;
drop policy if exists members_read_group on public.members;
create policy members_read_group on public.members
  for select to authenticated
  using (public.is_member());
-- No insert/update/delete policy: members change only through approve_member() /
-- remove_member() below (admin-only) or the SQL editor.

-- Join requests: anyone who signs in with Discord and isn't a member yet lands
-- here; an admin approves or rejects. account_label is filled by the server
-- from the Discord identity, so a requester can't pose as someone else.
create table if not exists public.join_requests (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 32),
  account_label text,
  requested_at  timestamptz not null default now()
);
alter table public.join_requests enable row level security;

create or replace function public.stamp_join_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.user_id := auth.uid();
  new.requested_at := now();
  -- Discord fills raw_user_meta_data; key names checked on the first real sign-in.
  select left(coalesce(u.raw_user_meta_data ->> 'full_name',
                       u.raw_user_meta_data ->> 'name',
                       u.email), 64)
    into new.account_label
    from auth.users u where u.id = auth.uid();
  return new;
end $$;
drop trigger if exists join_requests_stamp on public.join_requests;
create trigger join_requests_stamp before insert on public.join_requests
  for each row execute function public.stamp_join_request();

-- Requesters see and withdraw their own request; admins see and reject all.
drop policy if exists join_requests_read   on public.join_requests;
drop policy if exists join_requests_insert on public.join_requests;
drop policy if exists join_requests_delete on public.join_requests;
create policy join_requests_read on public.join_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());
create policy join_requests_insert on public.join_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.is_member());
create policy join_requests_delete on public.join_requests for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- Admin actions, as functions so each is all-or-nothing and checked in one place.
create or replace function public.approve_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  insert into public.members (user_id, display_name)
    select r.user_id, r.display_name from public.join_requests r where r.user_id = p_user_id
    on conflict (user_id) do nothing;
  if not found and not exists (select 1 from public.members m where m.user_id = p_user_id) then
    raise exception 'no such request' using errcode = 'P0002';
  end if;
  delete from public.join_requests r where r.user_id = p_user_id;
end $$;

create or replace function public.remove_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'an admin cannot remove themselves here; use the SQL editor' using errcode = '42501';
  end if;
  delete from public.members m where m.user_id = p_user_id;
end $$;

revoke execute on function public.approve_member(uuid), public.remove_member(uuid) from public, anon;
grant execute on function public.approve_member(uuid), public.remove_member(uuid) to authenticated;
revoke execute on function public.stamp_join_request() from public, anon, authenticated;

-- 2. Shared planner state ---------------------------------------------------
-- One row per character BUILD. Sprint 1 uses the two seeded ids; Sprint 2 adds
-- "New build" (any member creates one; class/race/profile drive the starting kit).
create table if not exists public.characters (
  id          text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),   -- 'priest', 'warrior', then uuids
  name        text not null check (char_length(name) between 1 and 40),
  class       text check (class ~ '^[a-z]{3,16}$'),                  -- 'priest', 'warrior', ...
  race        text check (race ~ '^[a-z_]{3,20}$'),                  -- 'undead', 'tauren', ...
  profile     text check (char_length(profile) <= 40),               -- e.g. 'stamina-heavy healer'
  level       int  not null default 19 check (level between 1 and 60),
  owner_id    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid()
);
-- Talent spec and off-spec (P-41, 2026-12-04): ids from docs/data/specs.json, e.g. 'protection'.
-- Added as columns so re-running this file reaches the live table.
alter table public.characters add column if not exists spec    text check (spec    ~ '^[a-z_]{2,24}$');
alter table public.characters add column if not exists offspec text check (offspec ~ '^[a-z_]{2,24}$');
-- Twink, Levelling or Main (P-48, 2026-12-05; Levelling added by P-53 the same day). Null means "infer from
-- level": 19 or below is a twink, above is a main; levelling is never inferred. The check is dropped and re-added
-- so re-running this file widens it on the live table too.
alter table public.characters add column if not exists mode text;
alter table public.characters drop constraint if exists characters_mode_check;
alter table public.characters add constraint characters_mode_check check (mode in ('twink', 'levelling', 'main'));
-- The build's primary professions (P-75, 2026-12-07): up to two names from the primary list, no repeats, no
-- nulls (an element-wise <@ fails on a null element). Null or '{}' means none. Before this they were saved per device.
alter table public.characters add column if not exists professions text[];
alter table public.characters drop constraint if exists characters_professions_check;
alter table public.characters add constraint characters_professions_check check (
  array_ndims(professions) = 1
  and cardinality(professions) <= 2
  and professions <@ array['Alchemy', 'Blacksmithing', 'Enchanting', 'Engineering', 'Herbalism',
                           'Leatherworking', 'Mining', 'Skinning', 'Tailoring']::text[]
  and (cardinality(professions) < 2 or professions[1] <> professions[2]));
-- When the build's last Import from game was exported in game (P-115, 2026-12-13): the game's own local wall time,
-- so no time zone. Before this it was kept per device. Null means never imported (or only on a device's own copy).
alter table public.characters add column if not exists imported_at timestamp(0);

create table if not exists public.slots (
  char_id        text not null references public.characters (id) on delete cascade,
  slot           text not null check (slot ~ '^[a-z0-9]{2,12}$'),
  equipped_item  text,
  enchant        text,
  target_item    text,                          -- used from Sprint 2
  target_enchant text,                          -- used from Sprint 2
  updated_at     timestamptz not null default now(),
  updated_by     uuid default auth.uid(),
  primary key (char_id, slot)
);
-- equipped_item is the plan (the target pick). worn_item is what the game said was worn at the last
-- Import from game (P-3, 2026-12-05): an item key, '' when the slot was empty, null when never imported.
alter table public.slots add column if not exists worn_item text check (char_length(worn_item) <= 64);
-- worn_enchant (P-98, 2026-12-13): the permanent enchant on the worn item at the last Import from game, as a
-- SpellItemEnchantment id (the same ids as enchants.json and the enchant column): digits, '' for none, null when
-- never imported or the export carried no item strings.
alter table public.slots add column if not exists worn_enchant text check (worn_enchant ~ '^[0-9]{0,7}$');

create table if not exists public.owned (
  char_id    text not null references public.characters (id) on delete cascade,
  item_id    text not null check (char_length(item_id) between 1 and 64),
  added_at   timestamptz not null default now(),
  added_by   uuid default auth.uid(),
  primary key (char_id, item_id)
);

-- Co-editors: members the build's owner lets edit that build.
create table if not exists public.build_editors (
  char_id   text not null references public.characters (id) on delete cascade,
  user_id   uuid not null references public.members (user_id) on delete cascade,
  added_by  uuid default auth.uid(),
  added_at  timestamptz not null default now(),
  primary key (char_id, user_id)
);
create index if not exists build_editors_user_idx on public.build_editors (user_id);

alter table public.characters    enable row level security;
alter table public.slots         enable row level security;
alter table public.owned         enable row level security;
alter table public.build_editors enable row level security;

-- 3. Who may edit a build ----------------------------------------------------
-- SECURITY DEFINER so the policies on characters and build_editors can look at
-- each other without recursing through RLS. Both require current membership, so
-- removing someone from members ends their edits even on builds they own.
create or replace function public.owns_build(p_char_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member() and exists (
    select 1 from public.characters c
    where c.id = p_char_id and c.owner_id = auth.uid());
$$;

create or replace function public.can_edit_build(p_char_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member() and exists (
    select 1 from public.characters c
    where c.id = p_char_id
      and (c.owner_id = auth.uid()
           or exists (select 1 from public.build_editors e
                      where e.char_id = c.id and e.user_id = auth.uid())));
$$;

revoke execute on function public.owns_build(text), public.can_edit_build(text) from public, anon;
grant execute on function public.owns_build(text), public.can_edit_build(text) to authenticated;

-- 4. Policies ------------------------------------------------------------------
-- Drop the Sprint 1 "members may do everything" policies.
drop policy if exists characters_members_all on public.characters;
drop policy if exists slots_members_all      on public.slots;
drop policy if exists owned_members_all      on public.owned;

-- Every member reads everything.
do $$
declare t text;
begin
  foreach t in array array['characters', 'slots', 'owned', 'build_editors'] loop
    execute format('drop policy if exists %1$s_member_read on public.%1$s', t);
    execute format(
      'create policy %1$s_member_read on public.%1$s for select to authenticated
         using (public.is_member())', t);
  end loop;
end $$;

-- characters: you create builds as yourself; owner and co-editors update; only the owner deletes.
-- owner_id and id can't be changed at all: see the column grants below.
drop policy if exists characters_insert_own   on public.characters;
drop policy if exists characters_update_edit  on public.characters;
drop policy if exists characters_delete_owner on public.characters;
create policy characters_insert_own on public.characters for insert to authenticated
  with check (public.is_member() and owner_id = (select auth.uid()));
create policy characters_update_edit on public.characters for update to authenticated
  using (public.can_edit_build(id)) with check (public.can_edit_build(id));
create policy characters_delete_owner on public.characters for delete to authenticated
  using (public.owns_build(id));

-- slots and owned: whoever may edit the build may change its rows.
do $$
declare t text;
begin
  foreach t in array array['slots', 'owned'] loop
    execute format('drop policy if exists %1$s_edit_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_edit_update on public.%1$s', t);
    execute format('drop policy if exists %1$s_edit_delete on public.%1$s', t);
    execute format(
      'create policy %1$s_edit_insert on public.%1$s for insert to authenticated
         with check (public.can_edit_build(char_id))', t);
    execute format(
      'create policy %1$s_edit_update on public.%1$s for update to authenticated
         using (public.can_edit_build(char_id)) with check (public.can_edit_build(char_id))', t);
    execute format(
      'create policy %1$s_edit_delete on public.%1$s for delete to authenticated
         using (public.can_edit_build(char_id))', t);
  end loop;
end $$;

-- build_editors: only the build's owner adds co-editors; the owner removes them,
-- or a co-editor removes themselves. No updates.
drop policy if exists build_editors_insert_owner on public.build_editors;
drop policy if exists build_editors_delete       on public.build_editors;
create policy build_editors_insert_owner on public.build_editors for insert to authenticated
  with check (public.owns_build(char_id));
create policy build_editors_delete on public.build_editors for delete to authenticated
  using (public.owns_build(char_id) or user_id = (select auth.uid()));

-- 5. Who-did-it stamps ---------------------------------------------------------
-- The server sets updated_by / added_by, so a member can't attribute a change to
-- someone else. (The page's "who changed this" display relies on these.)
create or replace function public.stamp_updated()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;

create or replace function public.stamp_added()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.added_by := auth.uid();
  return new;
end $$;

drop trigger if exists characters_stamp on public.characters;
create trigger characters_stamp before insert or update on public.characters
  for each row execute function public.stamp_updated();
drop trigger if exists slots_stamp on public.slots;
create trigger slots_stamp before insert or update on public.slots
  for each row execute function public.stamp_updated();
drop trigger if exists owned_stamp on public.owned;
create trigger owned_stamp before insert on public.owned
  for each row execute function public.stamp_added();
drop trigger if exists build_editors_stamp on public.build_editors;
create trigger build_editors_stamp before insert on public.build_editors
  for each row execute function public.stamp_added();

-- 6. Grants ----------------------------------------------------------------------
-- Explicit grants (the project was created with "grant API access automatically" OFF).
-- Supabase's default privileges still hand anon and authenticated EVERY privilege
-- (incl. UPDATE and TRUNCATE) on new public tables, even with "grant API access
-- automatically" off (seen live 2026-12-04, rls-test check 32). So revoke all from
-- both roles first, then grant back exactly what the page needs.
revoke all on public.members, public.join_requests, public.characters, public.slots, public.owned, public.build_editors from anon, authenticated;
grant select on public.members to authenticated;
grant select, insert, delete on public.join_requests to authenticated;
grant select, insert, delete on public.characters to authenticated;
-- Column-level UPDATE: id and owner_id are not in the list, so nobody can move or steal a build.
revoke update on public.characters from authenticated;
grant update (name, class, race, profile, level, spec, offspec, mode, professions, imported_at, updated_at, updated_by) on public.characters to authenticated;
grant select, insert, update, delete on public.slots, public.owned to authenticated;
grant select, insert, delete on public.build_editors to authenticated;

-- Functions nobody should call over the API. Triggers and event triggers fire
-- without an EXECUTE grant. rls_auto_enable() is Supabase's own event-trigger
-- function for "Enable RLS on new tables automatically"; it ships executable by
-- anon and authenticated through /rest/v1/rpc (security advisor, 2026-12-04).
revoke execute on function public.stamp_updated(), public.stamp_added() from public, anon, authenticated;
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- 7. Live updates -----------------------------------------------------------
-- Realtime postgres_changes respects RLS, so only members receive events.
do $$
begin
  begin alter publication supabase_realtime add table public.characters;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.slots;         exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.owned;         exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.build_editors; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.join_requests; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.members;       exception when duplicate_object then null; end;
end $$;

-- 8. Starting characters ----------------------------------------------------
-- owner_id is filled in by add-members.sql once the accounts exist.
insert into public.characters (id, name, class, race, profile, level, owner_id) values
  ('priest',  'Pastor Bedtime', 'priest',  'undead', 'stamina-heavy healer', 18, null),
  ('warrior', 'Tauren Warrior', 'warrior', 'tauren', 'stamina flag carrier', 19, null)
on conflict (id) do nothing;

-- 9. Addon sync (WoW repo P-100, 2026-12-12) ---------------------------------
-- The page uploads the same string "Copy for the addon" makes (PCP1:...); a script on the member's own PC
-- fetches it with a sync token and writes it where the PlannerCompanion addon reads it at /reload. The token is
-- not a login: it reads that one string and nothing else, and dies with the membership (on delete cascade).
-- Only its SHA-256 is stored; the page shows the token once. No policies and no table grants: only these
-- functions touch the table.
create table if not exists public.addon_sync (
  user_id     uuid primary key references public.members (user_id) on delete cascade,
  token_hash  bytea not null unique,
  token_made  timestamptz not null default now(),
  token_used  timestamptz,
  payload     text check (char_length(payload) <= 2000000
                          and payload ~ '^PCP1:[0-9a-f]{8}:[A-Za-z0-9+/]+={0,2}$'),
  exported_at timestamptz,
  updated_at  timestamptz
);
alter table public.addon_sync enable row level security;
revoke all on public.addon_sync from anon, authenticated;

-- A new token for the caller, replacing any old one (the old one stops working). 'pcs_' + 64 hex characters from
-- two gen_random_uuid() calls (pg_strong_random), so 244 random bits.
create or replace function public.addon_sync_link()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare tok text;
begin
  if not public.is_member() then
    raise exception 'members only' using errcode = '42501';
  end if;
  tok := 'pcs_' || replace(pg_catalog.gen_random_uuid()::text, '-', '') || replace(pg_catalog.gen_random_uuid()::text, '-', '');
  insert into public.addon_sync (user_id, token_hash, token_made)
    values (auth.uid(), pg_catalog.sha256(convert_to(tok, 'UTF8')), now())
    on conflict (user_id) do update set token_hash = excluded.token_hash, token_made = excluded.token_made, token_used = null;
  return tok;
end $$;

-- Unlink: the token and the uploaded string both go.
create or replace function public.addon_sync_unlink()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.addon_sync s where s.user_id = auth.uid();
$$;

-- For the page: is this member linked, when was the token made and last used, when was the string last uploaded.
create or replace function public.addon_sync_status()
returns table (token_made timestamptz, token_used timestamptz, exported_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.token_made, s.token_used, s.exported_at, s.updated_at
    from public.addon_sync s where s.user_id = auth.uid() and public.is_member();
$$;

-- The page's upload. True when stored; false when the caller has not linked a sync (nothing is kept for members
-- who don't use it) or when a newer copy is already stored (two open tabs). The check constraint rejects
-- anything that isn't a PCP1 string.
create or replace function public.addon_sync_put(p_payload text, p_exported timestamptz)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_member() then
    raise exception 'members only' using errcode = '42501';
  end if;
  update public.addon_sync s
     set payload = p_payload, exported_at = p_exported, updated_at = now()
   where s.user_id = auth.uid() and (s.exported_at is null or p_exported >= s.exported_at);
  return found;
end $$;

-- The sync script's read, callable without a login. Nothing comes back for a wrong, malformed or revoked token,
-- or once the token's owner is no longer a member. Records when the token was last used.
create or replace function public.addon_sync_get(p_token text)
returns table (payload text, exported_at timestamptz, updated_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_token is null or p_token !~ '^pcs_[0-9a-f]{64}$' then
    return;
  end if;
  return query
    update public.addon_sync s set token_used = now()
     where s.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
       and exists (select 1 from public.members m where m.user_id = s.user_id)
    returning s.payload, s.exported_at, s.updated_at;
end $$;

revoke execute on function public.addon_sync_link(), public.addon_sync_unlink(), public.addon_sync_status(),
  public.addon_sync_put(text, timestamptz), public.addon_sync_get(text) from public, anon, authenticated;
grant execute on function public.addon_sync_link(), public.addon_sync_unlink(), public.addon_sync_status(),
  public.addon_sync_put(text, timestamptz) to authenticated;
grant execute on function public.addon_sync_get(text) to anon, authenticated;
