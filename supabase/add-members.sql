-- Run AFTER each person has accepted their invite email (so the account exists).
-- Copy this to add-members.local.sql (gitignored), fill in real emails and names,
-- and run it in Supabase > SQL Editor. Never commit real emails. Safe to re-run;
-- add a row to the VALUES list for each new friend.
with people (email, display_name) as (
  values
    ('YOUR_EMAIL_HERE',   'YOUR_NAME'),
    ('FRIEND_EMAIL_HERE', 'FRIEND_NAME')
)
insert into public.members (user_id, display_name)
select u.id, p.display_name
from people p join auth.users u on lower(u.email) = lower(p.email)
on conflict (user_id) do update set display_name = excluded.display_name;

-- Give the two starting builds their owners (edit if needed).
update public.characters c set owner_id = u.id
from auth.users u
where (c.id = 'priest'  and lower(u.email) = lower('YOUR_EMAIL_HERE'))
   or (c.id = 'warrior' and lower(u.email) = lower('FRIEND_EMAIL_HERE'));

-- Check: one row per person.
select m.display_name, u.email, m.added_at
from public.members m join auth.users u on u.id = m.user_id
order by m.added_at;
