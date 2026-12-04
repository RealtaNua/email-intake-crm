-- WhatsApp as a second channel.
--
-- A lead can now reach us by email, by WhatsApp, or both, and a WhatsApp group
-- can itself be a lead (a client's project group). One person stays one
-- contact across both channels, so the timeline and the AI's judgement see
-- the whole relationship rather than half of it.
--
-- Additive only. Nothing is dropped or renamed, so the deployed app keeps
-- working against this schema until the code that understands it ships.
--
-- The system only ever READS WhatsApp. Nothing here supports sending.

-- ── contacts ─────────────────────────────────────────────────────────────
-- A WhatsApp-only lead has no email address.
alter table public.contacts alter column email drop not null;

alter table public.contacts
  -- E.164, e.g. +6591234567. Unique for the same reason email is: one person,
  -- one record.
  add column if not exists phone             text unique,
  add column if not exists kind              text not null default 'person',
  -- The group's WhatsApp id (ends in @g.us). Only set on kind = 'group'.
  add column if not exists whatsapp_group_id text unique,
  -- Group members as [{name, phone}]. Display only.
  add column if not exists group_members     jsonb not null default '[]'::jsonb,
  -- Fictional sales-demo rows. Lets the demo be cleared or re-seeded without
  -- touching anything real.
  add column if not exists is_demo           boolean not null default false;

do $$
begin
  alter table public.contacts
    add constraint contacts_kind_check check (kind in ('person', 'group'));
exception when duplicate_object then null;
end $$;

-- Every contact must be reachable by at least one identity, or it could never
-- be matched to an incoming message again.
do $$
begin
  alter table public.contacts
    add constraint contacts_has_identity
    check (email is not null or phone is not null or whatsapp_group_id is not null);
exception when duplicate_object then null;
end $$;

comment on column public.contacts.kind is 'person | group (a WhatsApp group tracked as one lead)';

-- ── enquiries (one row per message, any channel) ─────────────────────────
-- A WhatsApp message has a phone number, not an email address.
alter table public.enquiries alter column sender_email drop not null;

alter table public.enquiries
  add column if not exists channel      text not null default 'email',
  add column if not exists sender_phone text,
  add column if not exists is_demo      boolean not null default false;

do $$
begin
  alter table public.enquiries
    add constraint enquiries_channel_check check (channel in ('email', 'whatsapp'));
exception when duplicate_object then null;
end $$;

comment on column public.enquiries.channel is 'email | whatsapp. Existing rows are email.';
comment on column public.enquiries.classification_status is
  'pending | classified | capped | failed | merged (a WhatsApp message judged together with the later message that ended its burst) | skipped (not sent to the AI)';

create index if not exists enquiries_channel_idx on public.enquiries (channel);
create index if not exists contacts_is_demo_idx  on public.contacts (is_demo) where is_demo;
