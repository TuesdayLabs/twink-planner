-- Twink Planner: Row Level Security test.
-- Paste into Supabase > SQL Editor and run, any time after schema.sql.
--
-- It is ONE block that creates four throwaway users, tries every allowed and
-- forbidden action as each of them, then raises an error on purpose so the
-- database rolls ALL of it back. Nothing is left behind.
--
-- READ THE RED ERROR BOX. It always appears; its text is the result:
--   "RLS TEST PASSED: all N checks ..."  or  "RLS TEST FAILED: x of N checks ..." plus which ones.
--
-- Cast: A is the admin and owns build rls-a, B is A's co-editor (and owns rls-b),
-- C is a plain member, D signs in with no membership and asks to join (A approves,
-- then removes D), anon is a signed-out visitor.
do $test$
declare
  a constant uuid := '00000000-0000-4000-8000-0000000000a1';
  b constant uuid := '00000000-0000-4000-8000-0000000000b2';
  c constant uuid := '00000000-0000-4000-8000-0000000000c3';
  d constant uuid := '00000000-0000-4000-8000-0000000000d4';
  nfail int; ntotal int; detail text;
  tok text; tok2 text;
  pcp constant text := 'PCP1:0000abcd:eyJ4IjoxfQ==';
begin
  -- Test harness (rolled back with everything else) ----------------------------
  create schema rls_test;
  create table rls_test.results (n serial, label text, want text, got text);
  -- The project's "enable RLS on new tables" trigger may switch it on here too;
  -- this scratch table must stay writable by every test role.
  alter table rls_test.results disable row level security;
  grant usage on schema rls_test to authenticated, anon;
  grant insert on rls_test.results to authenticated, anon;
  grant usage on sequence rls_test.results_n_seq to authenticated, anon;

  -- Runs p_sql as the current role. SELECTs report count=N, other statements
  -- rows=N, and any error err=SQLSTATE (42501 = permission or RLS refusal).
  execute $f$
    create function rls_test.chk(p_label text, p_sql text, p_want text) returns void
    language plpgsql as $body$
    declare n bigint; got text;
    begin
      begin
        if p_sql ~* '^\s*select' then
          execute p_sql into n; got := 'count=' || n;
        else
          execute p_sql; get diagnostics n = row_count; got := 'rows=' || n;
        end if;
      exception when others then got := 'err=' || sqlstate;
      end;
      insert into rls_test.results (label, want, got) values (p_label, p_want, got);
    end $body$ $f$;

  -- Becomes a signed-in user (or anon when p_uid is null).
  execute $f$
    create function rls_test.act_as(p_uid uuid) returns void
    language plpgsql as $body$
    begin
      reset role;
      if p_uid is null then
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        set local role anon;
      else
        perform set_config('request.jwt.claims',
          json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
        set local role authenticated;
      end if;
    end $body$ $f$;
  grant execute on function rls_test.chk(text, text, text), rls_test.act_as(uuid) to authenticated, anon;

  -- Fixtures, as the dashboard's postgres role ----------------------------------
  insert into auth.users (id, email, aud, role) values
    (a, 'rls-a@test.invalid', 'authenticated', 'authenticated'),
    (b, 'rls-b@test.invalid', 'authenticated', 'authenticated'),
    (c, 'rls-c@test.invalid', 'authenticated', 'authenticated'),
    (d, 'rls-d@test.invalid', 'authenticated', 'authenticated');
  insert into public.members (user_id, display_name, is_admin) values (a, 'RLS A', true), (b, 'RLS B', false), (c, 'RLS C', false);
  insert into public.characters (id, name, owner_id) values ('rls-a', 'RLS A build', a), ('rls-b', 'RLS B build', b);
  insert into public.slots (char_id, slot, equipped_item) values ('rls-a', 'head', 'x');
  insert into public.owned (char_id, item_id) values ('rls-a', 'item1');
  insert into public.build_editors (char_id, user_id) values ('rls-a', b);

  -- anon: no grants at all ------------------------------------------------------
  perform rls_test.act_as(null);
  perform rls_test.chk('anon reads builds',   'select count(*) from public.characters', 'err=42501');
  perform rls_test.chk('anon reads members',  'select count(*) from public.members',    'err=42501');
  perform rls_test.chk('anon reads editors',  'select count(*) from public.build_editors', 'err=42501');
  perform rls_test.chk('anon reads join requests', 'select count(*) from public.join_requests', 'err=42501');

  -- D: signed in, not a member --------------------------------------------------
  perform rls_test.act_as(d);
  perform rls_test.chk('outsider sees builds',   'select count(*) from public.characters', 'count=0');
  perform rls_test.chk('outsider sees members',  'select count(*) from public.members',    'count=0');
  perform rls_test.chk('outsider sees slots',    'select count(*) from public.slots',      'count=0');
  perform rls_test.chk('outsider creates build', $$insert into public.characters (id, name) values ('rls-d', 'x')$$, 'err=42501');
  perform rls_test.chk('outsider renames A build', $$update public.characters set name = 'hacked' where id = 'rls-a'$$, 'rows=0');
  -- D asks to join, trying to fake the label the admin sees.
  perform rls_test.chk('outsider asks to join',     $$insert into public.join_requests (display_name, account_label) values ('D wants in', 'Someone Else')$$, 'rows=1');
  perform rls_test.chk('outsider asks twice',       $$insert into public.join_requests (display_name) values ('again')$$, 'err=23505');
  perform rls_test.chk('outsider sees own request', 'select count(*) from public.join_requests', 'count=1');
  perform rls_test.chk('outsider approves self',    format('select count(*) from (select public.approve_member(%L)) s', d), 'err=42501');

  reset role;
  perform rls_test.chk('request label set by server', format($$select count(*) from public.join_requests where user_id = %L and account_label = 'rls-d@test.invalid'$$, d), 'count=1');

  -- C: member, not an editor of rls-a -------------------------------------------
  perform rls_test.act_as(c);
  perform rls_test.chk('member sees both builds', $$select count(*) from public.characters where id in ('rls-a', 'rls-b')$$, 'count=2');
  perform rls_test.chk('member sees A slots',     $$select count(*) from public.slots where char_id = 'rls-a'$$, 'count=1');
  perform rls_test.chk('member sees A editors',   $$select count(*) from public.build_editors where char_id = 'rls-a'$$, 'count=1');
  perform rls_test.chk('member renames A build',  $$update public.characters set name = 'x' where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member sets A spec',      $$update public.characters set spec = 'holy' where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member sets A mode',      $$update public.characters set mode = 'main' where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member sets A professions', $$update public.characters set professions = '{Mining}' where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member sets A import time', $$update public.characters set imported_at = '2026-12-13 20:15:00' where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member changes A slot',   $$update public.slots set equipped_item = 'y' where char_id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member sets A worn item', $$update public.slots set worn_item = 'y' where char_id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member sets A worn enchant', $$update public.slots set worn_enchant = '911' where char_id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member adds A slot',      $$insert into public.slots (char_id, slot) values ('rls-a', 'neck')$$, 'err=42501');
  perform rls_test.chk('member upserts A slot',   $$insert into public.slots (char_id, slot, equipped_item) values ('rls-a', 'head', 'y') on conflict (char_id, slot) do update set equipped_item = excluded.equipped_item$$, 'err=42501');
  perform rls_test.chk('member removes A owned',  $$delete from public.owned where char_id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member deletes A build',  $$delete from public.characters where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('member adds self as A editor', format($$insert into public.build_editors (char_id, user_id) values ('rls-a', %L)$$, c), 'err=42501');
  perform rls_test.chk('member creates build owned by A', format($$insert into public.characters (id, name, owner_id) values ('rls-c2', 'x', %L)$$, a), 'err=42501');
  perform rls_test.chk('member creates own build', $$insert into public.characters (id, name) values ('rls-c', 'C build')$$, 'rows=1');
  perform rls_test.chk('member takes over A build', format($$update public.characters set owner_id = %L where id = 'rls-a'$$, c), 'err=42501');
  perform rls_test.chk('member sees join requests', 'select count(*) from public.join_requests', 'count=0');
  perform rls_test.chk('member rejects D request',  'delete from public.join_requests', 'rows=0');
  perform rls_test.chk('member approves D',         format('select count(*) from (select public.approve_member(%L)) s', d), 'err=42501');
  perform rls_test.chk('member removes B',          format('select count(*) from (select public.remove_member(%L)) s', b), 'err=42501');
  perform rls_test.chk('member makes self admin',   format('update public.members set is_admin = true where user_id = %L', c), 'err=42501');
  perform rls_test.chk('member adds a member',      format($$insert into public.members (user_id, display_name) values (%L, 'x')$$, d), 'err=42501');
  perform rls_test.chk('member asks to join',       $$insert into public.join_requests (display_name) values ('C')$$, 'err=42501');

  -- B: co-editor of rls-a, owner of rls-b ---------------------------------------
  perform rls_test.act_as(b);
  perform rls_test.chk('co-editor renames A build', $$update public.characters set name = 'B was here' where id = 'rls-a'$$, 'rows=1');
  perform rls_test.chk('co-editor sets A spec',     $$update public.characters set spec = 'protection', offspec = 'holy' where id = 'rls-a'$$, 'rows=1');
  perform rls_test.chk('co-editor sets A mode',     $$update public.characters set mode = 'main' where id = 'rls-a'$$, 'rows=1');
  perform rls_test.chk('co-editor sets A levelling', $$update public.characters set mode = 'levelling' where id = 'rls-a'$$, 'rows=1');
  perform rls_test.chk('mode outside the list',     $$update public.characters set mode = 'raid' where id = 'rls-a'$$, 'err=23514');
  perform rls_test.chk('co-editor sets A professions', $$update public.characters set professions = '{Blacksmithing,Engineering}' where id = 'rls-a'$$, 'rows=1');
  perform rls_test.chk('co-editor clears A professions', $$update public.characters set professions = null where id = 'rls-a'$$, 'rows=1');
  perform rls_test.chk('co-editor sets A import time', $$update public.characters set imported_at = '2026-12-13 20:15:00' where id = 'rls-a'$$, 'rows=1');
  perform rls_test.chk('import time not a time', $$update public.characters set imported_at = 'yesterday-ish' where id = 'rls-a'$$, 'err=22007');
  perform rls_test.chk('profession outside the list', $$update public.characters set professions = '{Fishing}' where id = 'rls-a'$$, 'err=23514');
  perform rls_test.chk('three professions',         $$update public.characters set professions = '{Mining,Skinning,Tailoring}' where id = 'rls-a'$$, 'err=23514');
  perform rls_test.chk('same profession twice',     $$update public.characters set professions = '{Mining,Mining}' where id = 'rls-a'$$, 'err=23514');
  perform rls_test.chk('null in professions',       $$update public.characters set professions = array['Mining', null] where id = 'rls-a'$$, 'err=23514');
  perform rls_test.chk('co-editor adds A slot',    $$insert into public.slots (char_id, slot, equipped_item) values ('rls-a', 'neck', 'z')$$, 'rows=1');
  perform rls_test.chk('co-editor upserts A slot',  $$insert into public.slots (char_id, slot, equipped_item) values ('rls-a', 'head', 'w') on conflict (char_id, slot) do update set equipped_item = excluded.equipped_item$$, 'rows=1');
  perform rls_test.chk('co-editor sets A worn item', $$update public.slots set worn_item = 'w' where char_id = 'rls-a' and slot = 'head'$$, 'rows=1');
  perform rls_test.chk('co-editor sets A worn enchant', $$update public.slots set worn_enchant = '911' where char_id = 'rls-a' and slot = 'head'$$, 'rows=1');
  perform rls_test.chk('worn enchant not an id',    $$update public.slots set worn_enchant = '91x' where char_id = 'rls-a' and slot = 'head'$$, 'err=23514');
  perform rls_test.chk('co-editor deletes A build', $$delete from public.characters where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('co-editor adds C as A editor', format($$insert into public.build_editors (char_id, user_id) values ('rls-a', %L)$$, c), 'err=42501');
  perform rls_test.chk('owner deletes own build',   $$delete from public.characters where id = 'rls-b'$$, 'rows=1');
  perform rls_test.chk('co-editor removes self',    format($$delete from public.build_editors where char_id = 'rls-a' and user_id = %L$$, b), 'rows=1');
  perform rls_test.chk('ex-co-editor renames A build', $$update public.characters set name = 'x' where id = 'rls-a'$$, 'rows=0');

  -- A: owner of rls-a -----------------------------------------------------------
  perform rls_test.act_as(a);
  perform rls_test.chk('owner adds C as editor',    format($$insert into public.build_editors (char_id, user_id) values ('rls-a', %L)$$, c), 'rows=1');
  perform rls_test.chk('owner removes C as editor', format($$delete from public.build_editors where char_id = 'rls-a' and user_id = %L$$, c), 'rows=1');
  perform rls_test.chk('owner fakes updated_by',    format($$update public.slots set updated_by = %L where char_id = 'rls-a' and slot = 'head'$$, b), 'rows=1');
  perform rls_test.chk('owner changes build id',    $$update public.characters set id = 'rls-z' where id = 'rls-a'$$, 'err=42501');
  perform rls_test.chk('owner sets malformed spec', $$update public.characters set spec = 'Prot<script>' where id = 'rls-a'$$, 'err=23514');
  perform rls_test.chk('owner deletes C build',     $$delete from public.characters where id = 'rls-c'$$, 'rows=0');

  -- A is also the admin: approve D, then remove D -------------------------------
  perform rls_test.chk('admin sees join requests',  'select count(*) from public.join_requests', 'count=1');
  perform rls_test.chk('admin approves D',          format('select count(*) from (select public.approve_member(%L)) s', d), 'count=1');
  perform rls_test.chk('approved request is gone',  'select count(*) from public.join_requests', 'count=0');
  perform rls_test.chk('admin removes self',        format('select count(*) from (select public.remove_member(%L)) s', a), 'err=42501');
  perform rls_test.act_as(d);
  perform rls_test.chk('approved D sees A build',   $$select count(*) from public.characters where id = 'rls-a'$$, 'count=1');
  perform rls_test.chk('approved D renames A build', $$update public.characters set name = 'x' where id = 'rls-a'$$, 'rows=0');
  perform rls_test.act_as(a);
  perform rls_test.chk('admin removes D',           format('select count(*) from (select public.remove_member(%L)) s', d), 'count=1');
  perform rls_test.act_as(d);
  perform rls_test.chk('removed D sees builds',     'select count(*) from public.characters', 'count=0');
  perform rls_test.act_as(a);

  -- Server-side stamp beat the faked updated_by ---------------------------------
  perform rls_test.act_as(null); reset role;
  perform rls_test.chk('stamp records the real editor', format($$select count(*) from public.slots where char_id = 'rls-a' and slot = 'head' and updated_by = %L$$, a), 'count=1');

  -- Addon sync (section 9): a token reads one member's string, nothing else ---------
  perform rls_test.act_as(null);
  perform rls_test.chk('anon reads addon_sync',      'select count(*) from public.addon_sync', 'err=42501');
  perform rls_test.chk('anon links a sync',          'select count(*) from (select public.addon_sync_link()) s', 'err=42501');
  perform rls_test.act_as(d);
  perform rls_test.chk('outsider links a sync',      'select count(*) from (select public.addon_sync_link()) s', 'err=42501');
  perform rls_test.act_as(c);
  perform rls_test.chk('member reads addon_sync',    'select count(*) from public.addon_sync', 'err=42501');
  perform rls_test.chk('unlinked member uploads',    format('select count(*) from (select 1 where public.addon_sync_put(%L, now())) s', pcp), 'count=0');
  tok := public.addon_sync_link();
  perform rls_test.chk('member is linked',           'select count(*) from public.addon_sync_status()', 'count=1');
  perform rls_test.chk('member uploads',             format('select count(*) from (select 1 where public.addon_sync_put(%L, now())) s', pcp), 'count=1');
  perform rls_test.chk('older copy loses',           format($$select count(*) from (select 1 where public.addon_sync_put(%L, now() - interval '1 hour')) s$$, pcp), 'count=0');
  perform rls_test.chk('upload that is not PCP1',    $$select count(*) from (select public.addon_sync_put('return os.exit()', now() + interval '1 hour')) s$$, 'err=23514');
  perform rls_test.chk('upload with a quote in it',  $$select count(*) from (select public.addon_sync_put('PCP1:0000abcd:"]] os.exit() --', now() + interval '1 hour')) s$$, 'err=23514');
  perform rls_test.act_as(b);
  perform rls_test.chk('other member status',        'select count(*) from public.addon_sync_status()', 'count=0');
  perform rls_test.chk('other member uploads',       format('select count(*) from (select 1 where public.addon_sync_put(%L, now())) s', pcp), 'count=0');
  perform rls_test.act_as(null);
  perform rls_test.chk('anon fetches with the token', format('select count(*) from public.addon_sync_get(%L) where payload = %L', tok, pcp), 'count=1');
  perform rls_test.chk('anon fetches, wrong token',  format('select count(*) from public.addon_sync_get(%L)', 'pcs_' || repeat('0', 64)), 'count=0');
  perform rls_test.chk('anon fetches, malformed',    $$select count(*) from public.addon_sync_get('pcs_x'' or true --')$$, 'count=0');
  perform rls_test.chk('anon fetches, null',         'select count(*) from public.addon_sync_get(null)', 'count=0');
  perform rls_test.act_as(c);
  tok2 := public.addon_sync_link();
  perform rls_test.act_as(null);
  perform rls_test.chk('replaced token stops',       format('select count(*) from public.addon_sync_get(%L)', tok), 'count=0');
  perform rls_test.chk('new token reads',            format('select count(*) from public.addon_sync_get(%L)', tok2), 'count=1');
  perform rls_test.act_as(c);
  perform public.addon_sync_unlink();
  perform rls_test.act_as(null);
  perform rls_test.chk('unlinked token stops',       format('select count(*) from public.addon_sync_get(%L)', tok2), 'count=0');
  perform rls_test.act_as(c);
  tok := public.addon_sync_link();
  perform rls_test.act_as(a);
  perform rls_test.chk('admin removes C',            format('select count(*) from (select public.remove_member(%L)) s', c), 'count=1');
  perform rls_test.act_as(null);
  perform rls_test.chk('removed member token stops', format('select count(*) from public.addon_sync_get(%L)', tok), 'count=0');
  reset role;
  perform rls_test.chk('removed member row is gone', format('select count(*) from public.addon_sync where user_id = %L', c), 'count=0');

  -- Removing A from members ends A's access, even to A's own build --------------
  delete from public.members where user_id = a;
  perform rls_test.act_as(a);
  perform rls_test.chk('removed member renames own build', $$update public.characters set name = 'x' where id = 'rls-a'$$, 'rows=0');
  perform rls_test.chk('removed member sees builds',       'select count(*) from public.characters', 'count=0');

  -- Verdict (then the raise rolls everything back) -------------------------------
  reset role;
  select count(*) filter (where got is distinct from want), count(*),
         string_agg(format('[%s] %s: want %s, got %s', n, label, want, got), '; ' order by n)
           filter (where got is distinct from want)
    into nfail, ntotal, detail
    from rls_test.results;
  if nfail = 0 then
    raise exception 'RLS TEST PASSED: all % checks. (This error is expected: it rolls back the test data.)', ntotal;
  else
    raise exception 'RLS TEST FAILED: % of % checks. %', nfail, ntotal, detail;
  end if;
end $test$;
