-- Live WhatsApp (step 3b).
--
-- The WhatsApp ingest service (separate repository, hosted on Railway) writes
-- incoming messages into contacts and enquiries. It gets its own database
-- login with the least it needs, instead of the owner password:
--   * its own schema `wa` for raw webhooks and its bookkeeping tables;
--   * read, insert and update on contacts and enquiries, nothing else here;
--   * no delete anywhere in public, no access to companies, the AI logs or
--     the invite list.
--
-- The role is created without a password (it cannot log in). The password is
-- set once at deployment and goes straight into the host's secret store; it
-- is never written in this repository.
--
-- The system only ever READS WhatsApp. Nothing here supports sending.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'wa_ingest') then
    create role wa_ingest nologin;
  end if;
end $$;

-- ── the service's own schema ─────────────────────────────────────────────
-- Owned by the migration role; the service may create its tables in it.
-- Not listed in the API's exposed schemas, and the browser roles get no
-- usage on it, so nothing in it is reachable from the website.
create schema if not exists wa;
revoke all on schema wa from public, anon, authenticated;
grant usage, create on schema wa to wa_ingest;

-- ── access to the CRM tables ─────────────────────────────────────────────
grant usage on schema public to wa_ingest;
grant select, insert, update on public.contacts, public.enquiries to wa_ingest;

-- RLS stays on for these tables; these policies let only wa_ingest through,
-- alongside the invited-user policies from 0015.
create policy "wa_ingest read contacts"    on public.contacts  for select to wa_ingest using (true);
create policy "wa_ingest insert contacts"  on public.contacts  for insert to wa_ingest with check (true);
create policy "wa_ingest update contacts"  on public.contacts  for update to wa_ingest using (true) with check (true);
create policy "wa_ingest read enquiries"   on public.enquiries for select to wa_ingest using (true);
create policy "wa_ingest insert enquiries" on public.enquiries for insert to wa_ingest with check (true);
create policy "wa_ingest update enquiries" on public.enquiries for update to wa_ingest using (true) with check (true);

-- ── connection status, for the "WhatsApp stopped" warning (R14) ──────────
create table if not exists public.whatsapp_status (
  -- Exactly one row: one WhatsApp number per deployment.
  id                boolean primary key default true check (id),
  status            text not null default 'unknown',
  status_changed_at timestamptz,
  last_event_at     timestamptz,
  last_message_at   timestamptz,
  updated_at        timestamptz not null default now()
);

insert into public.whatsapp_status (id) values (true) on conflict (id) do nothing;

alter table public.whatsapp_status enable row level security;

create policy "invited read whatsapp_status" on public.whatsapp_status
  for select to authenticated using (public.is_invited());

grant select, update on public.whatsapp_status to wa_ingest;
create policy "wa_ingest read whatsapp_status"   on public.whatsapp_status for select to wa_ingest using (true);
create policy "wa_ingest update whatsapp_status" on public.whatsapp_status for update to wa_ingest using (true) with check (true);

comment on table public.whatsapp_status is
  'One row: whether the WhatsApp number is connected, and when the last event and message arrived. Written by the ingest service.';

-- Guard (as in 0015): no policy may let the browser roles see everything.
do $$
begin
  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and (qual = 'true' or with_check = 'true')
       and roles && array['public', 'anon', 'authenticated']::name[]
  ) then
    raise exception 'a public policy allows every browser user';
  end if;
end $$;
