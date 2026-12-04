-- Invite-only access.
--
-- Until now any logged-in user could read every lead (policies were
-- `using (true)`), and anyone could create an account. That was fine for
-- fabricated data. From step 3b real people's WhatsApp messages are stored
-- here, so access is limited to an explicit list of invited email addresses,
-- enforced in the database rather than only in the UI.
--
-- Public sign-up is also switched off in the Supabase Auth settings; this list
-- is the second lock, so a stray account (or a future misconfiguration) still
-- sees nothing.

create table if not exists public.app_users (
  email      text primary key check (email = lower(email)),
  added_at   timestamptz not null default now(),
  note       text
);

-- The list itself is not readable or writable from the browser. Rows are
-- added by the owner (service role or SQL editor) only.
alter table public.app_users enable row level security;

-- Whether the current request comes from an invited, logged-in user.
-- security definer so it can read app_users, which the caller cannot.
-- Keyed on the email in the verified JWT, lower-cased.
create or replace function public.is_invited()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_users
     where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_invited() from public;
grant execute on function public.is_invited() to anon, authenticated;

-- ── replace every "any logged-in user" policy ────────────────────────────
drop policy if exists "authenticated users can read enquiries"   on public.enquiries;
drop policy if exists "authenticated users can update enquiries" on public.enquiries;
drop policy if exists "authenticated users can read usage"       on public.claude_usage;
drop policy if exists "authenticated read companies"             on public.companies;
drop policy if exists "authenticated update companies"           on public.companies;
drop policy if exists "authenticated read contacts"              on public.contacts;
drop policy if exists "authenticated update contacts"            on public.contacts;
drop policy if exists "authenticated read claude_calls"          on public.claude_calls;

create policy "invited read enquiries"   on public.enquiries    for select to authenticated using (public.is_invited());
create policy "invited update enquiries" on public.enquiries    for update to authenticated using (public.is_invited()) with check (public.is_invited());
create policy "invited read usage"       on public.claude_usage for select to authenticated using (public.is_invited());
create policy "invited read companies"   on public.companies    for select to authenticated using (public.is_invited());
create policy "invited update companies" on public.companies    for update to authenticated using (public.is_invited()) with check (public.is_invited());
create policy "invited read contacts"    on public.contacts     for select to authenticated using (public.is_invited());
create policy "invited update contacts"  on public.contacts     for update to authenticated using (public.is_invited()) with check (public.is_invited());
create policy "invited read claude_calls" on public.claude_calls for select to authenticated using (public.is_invited());

-- The cap functions are for the server (service role) only. They were
-- callable by any role through the API; an outsider could burn the daily cap.
revoke execute on function public.claim_claude_call(integer)      from public, anon, authenticated;
revoke execute on function public.record_claude_tokens(bigint, bigint) from public, anon, authenticated;

-- Invite everyone who already has an account. The owner reviewed the list on
-- 4 Dec 2026 and kept all of them. Read from auth.users rather than written
-- here, because this repository is public and the addresses are personal data.
-- Later invitations: scripts/invite.ts, or the Supabase SQL editor.
insert into public.app_users (email, note)
select lower(email), 'existing account, kept by owner 2026-12-04'
  from auth.users
 where email is not null
on conflict (email) do nothing;

-- Guard: permissive policies are OR-ed, so one leftover `using (true)` policy
-- would silently undo all of the above. Abort the migration if any remains.
do $$
begin
  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and (qual = 'true' or with_check = 'true')
  ) then
    raise exception 'invite-only: a public policy still allows every user';
  end if;
end $$;
