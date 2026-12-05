-- Run ONCE, to make the owner the first admin. Everyone after that signs in with
-- Discord, lands on the waiting list, and the admin clicks Approve in the page.
--
-- 1. Sign in to the page with Discord once (you'll see "waiting for approval").
-- 2. Copy this to add-members.local.sql (gitignored), put in the email on YOUR
--    Discord account, and run it in Supabase > SQL Editor. Never commit real emails.
-- Safe to re-run.
insert into public.members (user_id, display_name, is_admin)
select u.id, coalesce(r.display_name, 'Owner'), true
from auth.users u
left join public.join_requests r on r.user_id = u.id
where lower(u.email) = lower('YOUR_DISCORD_EMAIL_HERE')
on conflict (user_id) do update set is_admin = true;

delete from public.join_requests r
using auth.users u
where r.user_id = u.id and lower(u.email) = lower('YOUR_DISCORD_EMAIL_HERE');

-- The two starting builds: give the priest to you now. Run the warrior line after
-- the second player is approved, with the display name they chose.
update public.characters c set owner_id = u.id
from auth.users u
where c.id = 'priest' and lower(u.email) = lower('YOUR_DISCORD_EMAIL_HERE');
-- update public.characters set owner_id = (select user_id from public.members where display_name = 'PLAYER_NAME')
--   where id = 'warrior';

-- Check: one row per member, admins first.
select m.display_name, m.is_admin, u.email, m.added_at
from public.members m join auth.users u on u.id = m.user_id
order by m.is_admin desc, m.added_at;
