-- Hiding messages from the dashboard without deleting them.
--
-- Test messages, a wrong-number burst, an old exchange that no longer
-- matters: the owner can take them off the timeline, several at a time, and
-- put them back later. A hidden message is also left out of everything the
-- AI reads, so the next step is judged only on what is still shown.
--
-- Nothing is deleted: the row, its text and its summary stay as they were.

alter table public.enquiries
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by text;

comment on column public.enquiries.hidden_at is
  'Set when a person hid this message from the dashboard. Hidden messages are not shown, counted or read by the AI. Null = visible.';

create index if not exists enquiries_visible_idx
  on public.enquiries (contact_id, received_at desc) where hidden_at is null;
