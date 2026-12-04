-- Twink Planner: shared state schema (Sprint 1 MVP).
-- Paste into Supabase > SQL Editor and run once. Safe to re-run.
--
-- Security model: the ONE authorization boundary is Row Level Security below.
-- Only users listed in public.members can read or write anything. The publishable
-- key in the web page is not a secret; without a member login it reaches nothing.
-- anon gets no grants at all.

-- 1. Allowlist ------------------------------------------------------------
create table if not exists public.members (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Player' check (char_length(display_name) between 1 and 32),
  added_at     timestamptz not null default now()
);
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

-- Members see the whole group (so each build can show its owner's name); outsiders see nothing.
drop policy if exists members_read_self on public.members;
drop policy if exists members_read_group on public.members;
create policy members_read_group on public.members
  for select to authenticated
  using (public.is_member());
-- No insert/update/delete policy: members are managed only from the SQL editor.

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

create table if not exists public.owned (
  char_id    text not null references public.characters (id) on delete cascade,
  item_id    text not null check (char_length(item_id) between 1 and 64),
  added_at   timestamptz not null default now(),
  added_by   uuid default auth.uid(),
  primary key (char_id, item_id)
);

alter table public.characters enable row level security;
alter table public.slots      enable row level security;
alter table public.owned      enable row level security;

-- Members may do everything on the shared tables; nobody else may do anything.
do $$
declare t text;
begin
  foreach t in array array['characters', 'slots', 'owned'] loop
    execute format('drop policy if exists %1$s_members_all on public.%1$s', t);
    execute format(
      'create policy %1$s_members_all on public.%1$s for all to authenticated
         using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

-- Explicit grants (the project was created with "grant API access automatically" OFF).
revoke all on public.members, public.characters, public.slots, public.owned from anon;
grant select on public.members to authenticated;
grant select, insert, update, delete on public.characters, public.slots, public.owned to authenticated;

-- 3. Live updates -----------------------------------------------------------
-- Realtime postgres_changes respects RLS, so only members receive events.
do $$
begin
  begin alter publication supabase_realtime add table public.characters; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.slots;      exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.owned;      exception when duplicate_object then null; end;
end $$;

-- 4. Starting characters ----------------------------------------------------
-- owner_id is filled in by add-members.sql once the accounts exist.
insert into public.characters (id, name, class, race, profile, level, owner_id) values
  ('priest',  'Pastor Bedtime', 'priest',  'undead', 'stamina-heavy healer', 18, null),
  ('warrior', 'Tauren Warrior', 'warrior', 'tauren', 'stamina flag carrier', 19, null)
on conflict (id) do nothing;
