-- Merging two contacts that turn out to be the same person.
--
-- Someone who emails from a personal address and WhatsApps from their phone
-- arrives as two contacts, because nothing in either message links them. A
-- person on the dashboard decides they are one; this moves everything onto
-- the record they kept. Never automatic: a wrong merge mixes two people's
-- conversations, which is worse than a duplicate.
--
-- The absorbed contact is not deleted. It keeps its row, points at the
-- survivor through merged_into, and gives up its email and phone (both are
-- unique, so the survivor can only take them over that way). A snapshot of it
-- goes into contact_merges first, so a mistaken merge can be put back by hand.

-- ── contacts.merged_into ─────────────────────────────────────────────────
alter table public.contacts
  add column if not exists merged_into uuid references public.contacts (id);

comment on column public.contacts.merged_into is
  'Set when this contact was merged into another. Hidden from the dashboard; the WhatsApp ingest service follows it.';

create index if not exists contacts_merged_into_idx on public.contacts (merged_into) where merged_into is not null;

-- A merged contact has no identity of its own any more, and must not need one.
alter table public.contacts drop constraint if exists contacts_has_identity;
alter table public.contacts
  add constraint contacts_has_identity
  check (email is not null or phone is not null or whatsapp_group_id is not null or merged_into is not null);

-- ── audit trail ──────────────────────────────────────────────────────────
create table if not exists public.contact_merges (
  id             uuid primary key default gen_random_uuid(),
  kept_id        uuid not null references public.contacts (id),
  absorbed_id    uuid not null references public.contacts (id),
  -- The absorbed contact exactly as it was, and which messages moved.
  absorbed_row   jsonb not null,
  moved_messages uuid[] not null,
  merged_by      text,
  merged_at      timestamptz not null default now()
);

-- No policies: no browser role can read or write it. Only the server (service
-- role) touches it, through merge_contacts below.
alter table public.contact_merges enable row level security;
revoke all on public.contact_merges from public, anon, authenticated;

-- ── merge_contacts ───────────────────────────────────────────────────────
-- One statement, one transaction: either everything moves or nothing does.
create or replace function public.merge_contacts(keep_id uuid, absorb_id uuid, merged_by text)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  k public.contacts;
  a public.contacts;
  moved uuid[];
begin
  if keep_id = absorb_id then
    raise exception 'cannot merge a contact into itself';
  end if;

  -- Lock both, in a fixed order so two merges can't deadlock each other.
  perform 1 from public.contacts where id in (keep_id, absorb_id) order by id for update;
  select * into k from public.contacts where id = keep_id;
  select * into a from public.contacts where id = absorb_id;

  if k.id is null or a.id is null then
    raise exception 'contact not found';
  end if;
  if k.merged_into is not null or a.merged_into is not null then
    raise exception 'contact was already merged';
  end if;
  if k.kind <> 'person' or a.kind <> 'person' then
    raise exception 'only people can be merged, not WhatsApp groups';
  end if;
  if k.is_demo <> a.is_demo then
    raise exception 'cannot merge a demo lead with a real one';
  end if;
  -- One email and one phone per contact: two different ones can't both stay.
  if k.email is not null and a.email is not null and lower(k.email) <> lower(a.email) then
    raise exception 'both contacts have an email address (% and %)', k.email, a.email;
  end if;
  if k.phone is not null and a.phone is not null and k.phone <> a.phone then
    raise exception 'both contacts have a phone number (% and %)', k.phone, a.phone;
  end if;

  select coalesce(array_agg(id), '{}') into moved from public.enquiries where contact_id = absorb_id;

  insert into public.contact_merges (kept_id, absorbed_id, absorbed_row, moved_messages, merged_by)
  values (keep_id, absorb_id, to_jsonb(a), moved, merged_by);

  -- Free the unique email and phone before the survivor takes them, and drop
  -- the company link so the absorbed row stops being listed under it.
  update public.contacts set email = null, phone = null, company_id = null, merged_into = keep_id
   where id = absorb_id;
  -- Anything merged into the absorbed contact earlier now points at the survivor.
  update public.contacts set merged_into = keep_id where merged_into = absorb_id;

  update public.contacts set
    email          = coalesce(k.email, a.email),
    phone          = coalesce(k.phone, a.phone),
    name           = coalesce(nullif(trim(k.name), ''), a.name),
    company_id     = coalesce(k.company_id, a.company_id),
    domain         = case when k.company_id is null and a.company_id is not null then a.domain
                          else coalesce(k.domain, a.domain) end,
    status         = case when k.status = 'new' then a.status else k.status end,
    notes          = k.notes || a.notes,
    total_received = k.total_received + a.total_received,
    remarks        = nullif(concat_ws(E'\n\n', nullif(trim(k.remarks), ''), nullif(trim(a.remarks), '')), ''),
    first_seen_at  = least(k.first_seen_at, a.first_seen_at),
    last_seen_at   = greatest(k.last_seen_at, a.last_seen_at)
  where id = keep_id;

  update public.enquiries set contact_id = keep_id where contact_id = absorb_id;
end;
$$;

comment on function public.merge_contacts(uuid, uuid, text) is
  'Moves one contact into another (same person). Server only; next step is re-read by the app afterwards.';

revoke all on function public.merge_contacts(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.merge_contacts(uuid, uuid, text) to service_role;
