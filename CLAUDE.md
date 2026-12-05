# CLAUDE.md — Email Intake & Triage CRM

@STATUS.md

> The line above is an import, not a link. Claude Code pulls STATUS.md into context
> at launch, so current state is always loaded — it does not depend on anyone
> remembering to open it.
>
> **STATUS.md** holds everything that changes: what is built, what is outstanding,
> what things cost, what is configured. **This file** holds only what does not:
> architecture, rules, and the mistakes already paid for.
>
> Both load once per session, at start. Neither re-reads mid-session, so if STATUS.md
> is edited during a session, re-read it before relying on it.

## What this is

An inbound enquiry handling system. Someone emails a dedicated address; the system
researches their company, writes a structured record to Supabase, tracks the whole
conversation, assigns a priority with reasoning, and surfaces it on a login-gated
dashboard where records can be updated by chatting in plain language.

Portfolio project for a part-time ACLP trainer role interview (advanced AI agents /
automation). The evaluation stage requires a **working, deployed public web app** —
not a slide deck — demonstrating real hosting and deployment, live debugging ability,
and GitHub familiarity.

The differentiator over a contact form: it pulls in context beyond the message
itself, takes real action beyond sending a notification, and applies judgment
specific to the business rather than a generic keyword rule.

---

## Non-negotiable working conventions

**Ask before reprocessing anything. Every time.**

Reprocessing re-researches the company *and* re-classifies every message on the
contact, so a contact with five messages costs six Claude calls, not one. It is the
single most expensive operation here and the cost is invisible from the command.

- Never run `scripts/reprocess.ts` — one contact or `--all` — without explicit
  permission for that specific run.
- State the expected cost first: messages × 1 call, plus 1 if the company will be
  re-researched.
- To verify a fix, test on a **single message**, not a whole contact.

**The app sends real email. Never trigger a send.**

`sendReply` puts actual mail into someone's inbox from `intake@mg.storyworks.asia`.
It is outward-facing and irreversible, and most of the contacts in the database are
fixtures sitting at real domains — grabtaxi.com, hubspot.com.

- Only the owner clicks Send. Do not call the action, do not POST to Mailgun, and
  do not "test" it with a harmless-looking message.
- `verified_real` is the guard, not a suggestion. A thread with no genuinely
  delivered message refuses to send, on the server as well as in the browser.
  Never loosen that to make something easier to test.

**Commit in small, real increments.** The "live debugging" requirement is met through
honest git history.

- Commit messages describe what actually broke and how it was fixed.
- Real errors get captured with their actual text in `TROUBLESHOOTING.md`.
- **Never fabricate a bug, a commit, or an error for narrative effect.**
- `TROUBLESHOOTING.md` is deliberately limited to issues the owner was involved in
  diagnosing or fixing. Do not re-add routine environment friction.
- `npm run build` and `npx eslint src` must pass before every commit — **every push
  to `main` deploys straight to production.**

---

## Data model

```
companies  (one per domain)   profile, enrichment_status
    ^
contacts   (one per sender)   name, status, notes[], total_received, remarks,
    ^                         next_step, conversation_status
           kind (person | group), email and/or phone, group_members
enquiries  (one per MESSAGE)  channel (email | whatsapp), direction, origin,
                              verified_real, subject (email only),
                              body_plain, body_full, summary, priority,
                              priority_reasoning, suspected_phishing,
                              phishing_reasoning
```

**Contacts are the unit of the CRM.** The dashboard lists contacts, not emails.

- **Company research is per domain and runs once.** A second person from an
  already-researched employer costs nothing extra.
- **Durable facts belong on the contact.** Step 8's chat writes here.
- **Priority stays on the enquiry.** It judges a message, not a person.
- **The phishing check lives on the enquiry, same reasoning as priority.** It flags
  a concrete, checkable mismatch — a claimed institutional authority the sending
  domain contradicts — not a vague feeling, and never a personal email domain on
  its own. Classification is told explicitly: when in doubt, leave it false. A
  false accusation against a genuine enquirer costs a relationship; a missed
  low-effort scam costs nothing, because the priority rating already contains
  unverified urgency.
- **Personal domains get no company row.** A "Gmail Inc." record is worse than none.
- **One person is one contact across channels.** Email and WhatsApp messages from
  the same person share a timeline, and the classifier sees both. A WhatsApp
  group is a contact of `kind = 'group'`.
- **WhatsApp is read-only.** Nothing sends a WhatsApp message, and the reply
  composer is hidden on any lead without an email address.
- **Each message carries its own one-sentence `summary`**, written once and never
  rewritten. The timeline is those lines in date order, except that a WhatsApp
  burst is one row: its summary sits on its last message, the earlier lines are
  `merged` (`timelineRows()`).
- **Two contacts can be merged by a person, never automatically.** The absorbed
  row is kept with `merged_into` set and must be filtered out of every contact
  list (`.is("merged_into", null)`). A merge re-judges only the newest message, the
  one exception to "summaries are never rewritten".
- **Messages can be hidden, never deleted** (`enquiries.hidden_at`, migration 0018).
  A hidden message is not shown, counted, or read by the AI: every timeline,
  tile and classifier thread query filters `hidden_at is null`. Hiding or
  showing entries re-reads the thread once (`rereadThread()` in `threads.ts`,
  shared with merging).
- **`remarks` is human-only**; the model never writes it. `notes` is model-writable.
- **Our own replies are not triaged** — outbound uses a smaller tool that returns
  only a summary, next step, and status.
- **A reply can arrive three ways, and `origin` says which.** `crm` (sent by this
  app through the Mailgun API), `email_client` (you replied from your own mail
  client and BCC'd the intake address), `manual` (an answer given by phone or in
  person, typed into the log form — no email exists). All three sit in one
  timeline. Null on inbound.
- **`verified_real` is evidence, not a label anyone may set.** It is true only on
  rows written by code holding proof: the webhook, where a row exists *because* it
  cleared the HMAC check, and our own API sends. A thread may be replied to if any
  message in it is true. It is deliberately computed from the messages rather than
  stored on the contact — a column a form or a model could write is not evidence.
  It is hidden from the UI; its only job is to refuse a send.
- **`body_plain` is stripped text for the model; `body_full` is unstripped for the
  reader**, so sign-offs survive.

---

## Hard-won gotchas — read before touching related code

Each cost real time. Full write-ups in `TROUBLESHOOTING.md`.

1. **Never read `NEXT_PUBLIC_*` through a helper in browser code.** Next.js only
   inlines those when it sees the *static* property access at build time.
   `process.env[name]` yields `undefined` in the browser with no build warning.
   `requireEnv()` is server-only.
2. **Any async UI handler must clear its loading flag on every path, including
   throws.** A rejected promise left the login button spinning forever with no error
   anywhere.
3. **The webhook must return 200 fast.** Mailgun retries any non-2xx for hours.
   Enrichment runs in `after()` with `maxDuration = 300`.
4. **Supabase DB connections must use the IPv4 session pooler.** Direct connections
   are IPv6-only and refused from this machine.
5. **Middleware uses `getUser()`, never `getSession()`.** The latter only reads a
   cookie, which a client can forge.
6. **The middleware matcher excludes `/api/inbound` and `/api/whatsapp`** — the first
   authenticates by HMAC signature, the second (`POST /api/whatsapp/classify`, called by the
   WhatsApp ingest service on Railway) by the `WHATSAPP_CLASSIFY_SECRET` bearer token.
   WhatsApp messages are written into contacts/enquiries by that service through the
   restricted `wa_ingest` database login (migration 0016); its own tables are in schema `wa`.
   `public.whatsapp_status` drives the header's "WhatsApp stopped" chip (R14).
7. **Invite-only (since 2026-12-04, migration 0015).** There is no sign-up in the app,
   and public sign-up must stay off in Supabase Auth settings. Being logged in is not
   enough: the email must be in `public.app_users` (manage with
   `npx tsx scripts/invite.ts`). Every RLS policy uses `public.is_invited()`, and every
   server action calls `getInvitedUser()` from `src/lib/auth.ts`, because actions use the
   admin client and RLS does not protect them. `tests/rls-invite-only.test.ts` proves
   anonymous and uninvited requests see nothing; new tables need adding to it. Sign-in
   can return no error *and* no session.
8. **Never format a timestamp in a server component.** They render in the server's
   timezone (UTC on Vercel). Use `<LocalTime>`, which emits a timezone-independent
   fallback on the server *and* the first client render, then swaps to local in an
   effect.
9. **Put the thing being processed LAST in the prompt, and delimit it.** With the
   target at the top and long context after it, the model summarised the *newest*
   message instead, and twice emitted the literal string "placeholder".
10. **Never judge a past message with future context.** Classification includes the
    thread only up to the message being processed (`.lte(received_at)`). Contact-level
    state is written only when processing the most recent message.
11. **Never let the model claim something is unknown when the database knows it.**
    Any context the CRM holds and the prompt omits will surface as a confident false
    statement in reasoning the owner is showing someone.
12. **A dashboard number must be computed from the rows it describes.** Not from
    the page that happened to be fetched, and not from a column a model writes
    later. "Urgent" taken as the worst rating in a whole thread kept contacts red
    after the message was answered; "waiting on us" read straight off
    `conversation_status` counted an unclassified new enquiry as handled. Both
    dimensions live in the messages — use `currentPriority()` and
    `ballInOurCourt()`. **Urgent and "waiting on us" are not the same axis** — a
    thread rated urgent that is waiting on *them* is not on fire on our end.
    `attentionLevel()` combines the two into what the badge should actually say
    (`urgent`, `high`, or the plain rating); drive every badge and tile from it so
    a total and the list under it cannot disagree.
13. **Do not diagnose from an absence.** Four times in this build, in-flight work was
    declared broken because a check ran too early. "Not yet" and "never" are the same
    observation. Consult the authority — Mailgun's event stream, the call log,
    `email_confirmed_at` — rather than polling and inferring.
14. **`parseFromHeader` is anchored and returns ONE address.** That is correct for a
    `From` header and wrong for `To` or `Cc`: on `A <a@x>, B <b@y>` it matches only
    the last. Use `parseAddressList` for any recipient list. A reply addressed to two
    people, or one with the contact in `Cc`, attached to the wrong record or to none.
15. **What makes a message "our own reply" is the BCC, not the sender.** Mail the
    owner addresses TO the intake address is an ordinary enquiry — it is how the
    system gets tested. A reply is recognised by the intake address being absent
    from `To` and `Cc`, i.e. we were copied on mail written to someone else. Keying
    this on `OWNER_EMAILS` alone silently swallows every test email with a 200.
    Once in that branch, an unmatched message must be **dropped**, never allowed to
    fall through: on the normal path the sender is the operator, so `resolveContact`
    files our own outbound mail as an inbound enquiry and creates a contact for
    ourselves. The `CS Koh` row is that bug's artefact. See `TROUBLESHOOTING.md`
    18 and 19 — the first fix here was wrong in an instructive way.
16. **Send the mail before writing the row, and never write one for a send that
    failed.** A record claiming we replied when nothing left the building is worse
    than no record: the dashboard then shows the thread as handled and it drops off
    everything that counts what is owed. If the send succeeds and the insert fails,
    say "sent, but not recorded" — reporting that as a send failure is a lie.
17. **Message-Ids must be normalised on both paths or dedupe silently fails.** The id
    Mailgun returns on send and the `Message-Id` header on the BCC copy are the same
    id, but not the same string — angle brackets and case vary by hop.
    `normalizeMessageId` is what lets the unique index collapse a CRM-sent reply
    against its own BCC copy instead of posting it twice.
18. **A `"use server"` file can only export async functions.** A constant or a type
    helper exported from `actions.ts` fails the build with "found string", and only
    at page-data collection, not compile. Worse, *every* export there is a publicly
    callable endpoint — internal reads belong in a plain module (`lib/threads.ts`),
    shared constants in `lib/types.ts`.
19. **Realtime is a fallback-needing dependency, not a guarantee.** A subscription
    that never connects — publication membership missing, socket blocked — leaves the
    page frozen with nothing on screen to say so. `LiveRecord` polls every 5s
    whenever the channel is not `SUBSCRIBED`, and shows which mode it is in. Realtime
    respects RLS, so subscribing with the anon key exposes nothing new.

---

## Architecture decisions

1. **The webhook returns 200 immediately**, then research and classification run in
   `after()`. Classification runs *after* research so the profile informs the rating.
2. **Company lookup reads the company's own website** with Claude Haiku 5.5
   (`LOOKUP_MODEL`), and runs one web search only if the site won't load. Every
   fact must quote the page; `keepSupportedFacts` drops any it can't. Never let
   it fill a field from the model's own knowledge (owner's rule, 4 Dec 2026).
   The fetch refuses private network addresses: the domain comes from a stranger.
3. **Structured output comes from tool use with `strict: true`**, not JSON parsed out
   of prose.
4. **Classification model is `claude-opus-5` at `effort: medium`** — the owner's
   choice over cheaper options, with the daily cap lowered instead. The company
   lookup uses `claude-haiku-5-5` at `effort: low`.
5. **Cost is logged per call** in `claude_calls`: purpose, subject, tokens, and price
   at time of call. Rates live in `RATES` in `src/lib/claude.ts` and must be updated
   alongside the model. `/dashboard/usage` renders it.
6. **The cap is a single atomic Postgres statement** (`claim_claude_call`), not
   read-then-write — concurrent mail is exactly when a check-then-act race would
   breach it. It **fails closed**. The daily counter stays separate from the call log
   because the claim must remain one cheap statement.
7. **RLS is the real security boundary.** The dashboard reads as the logged-in user
   via the anon key. Invited `authenticated` users have select and update but deliberately **no
   insert or delete** — rows come only from the webhook via `service_role`.
8. **Sender history is split** into same-address and same-domain. Merging them would
   imply a relationship with someone who has never written.
9. **Outbound mail goes through the Mailgun API, from the intake address**, so a
   reply lands back in the same webhook when it is answered. Threading is set with
   `In-Reply-To`/`References` against the last inbound message.
10. **The record keeps itself current.** Triage runs in `after()` and lands 30–90s
    behind the row it belongs to, and a reply captured from the mail client arrives
    with no user action at all. Both used to need a manual reload, and reloading too
    early shows a blank pending row that reads as broken — gotcha 13, turned on
    yourself in front of an audience.
9. **Styling is Tailwind**, committed to a single light theme. See the design system
   below before adding any UI.

---

## Design system

Tailwind v4, one committed light theme. Bootstrap was considered and rejected: the
project has used Tailwind since scaffold, so switching would mean rewriting working
styles for no benefit.

### Tokens — `src/app/globals.css`

Defined on `:root` and exposed to Tailwind through `@theme inline`, so they are usable
as `bg-page`, `text-ink`, `text-ink-muted`, `bg-brand`, `bg-brand-deep`, `bg-surface`.

| Token | Value | Use |
|---|---|---|
| `--page` | `#f5f6fb` | Body canvas. Tinted on purpose, so white cards read as raised. |
| `--surface` | `#ffffff` | Cards. |
| `--ink` | `#1e2235` | Primary text. Not pure black. |
| `--ink-muted` | `#6b7192` | Secondary text, labels, timestamps. |
| `--brand` | `#6d5ae6` | Violet. Links, active nav, primary buttons, inbound markers. |
| `--brand-deep` | `#5b46d4` | Gradient end, button hover. |

**No dark theme.** The scaffold's `prefers-color-scheme` block was removed — it
flipped the page to near-black while every component stayed light. A design that
commits to one palette and paints it explicitly beats one that half-supports two. If
dark mode is ever wanted, every colour must be defined in both, not just the page.

`globals.css` also sets the body font to the Geist family the layout loads. The
scaffold hardcoded `font-family: Arial` here, which silently overrode it.

### Custom utilities

```css
@utility card        /* white, rounded-2xl, two-layer soft shadow */
@utility card-hover  /* transition; :hover deepens shadow and lifts 1px */
```

Cards are **lifted with shadow, never outlined with a border**. Adding
`border border-slate-200` to a `.card` reintroduces the flat look the shadow exists to
avoid. The *native* disclosure triangle is hidden globally — it is noisy at this
density — but hiding it left a collapsed message looking like plain text, with
nothing to say it opened. Every `<details>` therefore carries an explicit
`<Chevron />`: put `group` on the `<details>`, and the arrow rotates on open via
`group-open:`. Suppressing the native marker without supplying a replacement is
the bug, not the style.

### Layout pattern

The dashboard layout paints a `bg-gradient-to-br from-brand to-brand-deep` block with
`pb-24`, and the content container pulls up over it with `-mt-20`. **That overlap is
what creates the depth** — without it the gradient is just a coloured band. Page
headings sit *on* the gradient, so they use `text-white` and `text-white/70`, not the
ink tokens.

Content is `max-w-5xl` with `px-6`. Cards stack with `space-y-4`; grids use `gap-4`.

### Components — `src/components/`

Use these rather than re-styling inline. Priority and status pills had been
copy-pasted across three files and were already drifting before `Badge` existed.

| Component | Purpose |
|---|---|
| `Badge` | Soft tinted pill: `bg-{tone}-50 text-{tone}-700 ring-{tone}-100`. Exports `PRIORITY_TONE` and `CONVERSATION_TONE` so a status maps to a colour in exactly one place. |
| `StatTile` | Headline number, uppercase label, accent bar. For the row above a list. |
| `NextStep` | Pending action. Bold text in a tinted box. |
| `LocalTime` | Timestamps. Never format dates inline — see gotcha 8. |
| `Chevron` | Expand/collapse arrow for a `<details>` summary. Needs `group` on the `<details>`; no client JS. |
| `MessageView` | An email rendered as an email (header block, body, sign-off), or a WhatsApp message as a chat line. Also exports `ChannelTag`, the neutral grey Email/WhatsApp tag. |
| `NavLink` | Nav pill with active state, styled for the gradient header. |
| `RemarksForm` | Human remarks: renders the saved value as a record, edits on demand, confirms the save. |
| `ReplyComposer` | Sends a real email. Blocks demo threads with a dialog. |
| `LiveRecord` | Realtime subscription for one contact, with a polling fallback. |

### Colour carries meaning — keep it scarce

- **Red** = urgent, *and* the ball is in our court. Nothing else.
- **Orange** = high priority: rated urgent, but waiting on them, so nothing is due
  from us today. Worth watching, not worth panicking over.
- **Amber** = pending, waiting on us, at the cap.
- **Sky** = normal priority, scheduled.
- **Emerald** = money received, won, active client.
- **Violet** = the brand, and neutral metadata like "has remarks".
- **Slate** = low priority, closed, anything inert.
- **Rose** = a security alert (suspected phishing/scam). Reserved exclusively for
  that — never repurposed for urgency, which is red's job.

`NextStep` is red only when urgent *and* on us; amber otherwise. A thread rated
urgent that is waiting on *them* is never red — there is nothing to reply to today,
and marking it red would say there is. It surfaces as the orange "High priority"
badge and tile instead. `attentionLevel()` in `src/lib/types.ts` makes that call;
use it (and its badge label, `PRIORITY_LABELS`) rather than reading `priority`
off an enquiry directly. If everything pending were red, red would stop meaning
anything.

### Rules

1. Reach for a token or an existing component before writing a new colour.
2. Never format a timestamp outside `LocalTime`.
3. `npx eslint src --max-warnings=0` must pass — it catches unused imports left behind
   by restyles.
4. Do not add a border to a `.card`.
5. Headings on the gradient are white; headings on cards use `text-ink`.

---

## Project structure

```
src/
  middleware.ts               Session refresh + /dashboard gating
  app/
    page.tsx                  Landing
    login/page.tsx            Google + email/password sign-in, reset (no sign-up)
    auth/callback|signout     OAuth exchange, sign out
    dashboard/layout.tsx      Gradient header, nav, spend, auth check
    dashboard/page.tsx        Contact list with timelines
    dashboard/[id]/page.tsx   Contact record
    dashboard/companies/      Companies, one row per researched domain
    dashboard/usage/          Per-call cost log
    dashboard/actions.ts      reprocessContact, reprocessEnquiry, sendReply,
                              logReply, saveRemarks  (every export is public)
    api/inbound/mailgun/      Webhook: verify -> insert -> 200 -> after()
  components/                 Badge, StatTile, NextStep, LocalTime, MessageView,
                              NavLink, Chevron, RemarksForm, ReplyComposer,
                              LiveRecord
  lib/
    env.ts                    requireEnv() — SERVER ONLY (see gotcha 1)
    mailgun.ts                HMAC verification, address parsing, sending
    threads.ts                isRealThread() — may this thread be replied to
    claude.ts                 Client, MODEL, RATES, cap claim, per-call logging
    contacts.ts               resolveContact() — upsert company + contact
    enrichment.ts             enrichCompany() — website lookup, per domain, once
    company-facts.ts          The no-made-up-details check, HTML to text, fetch safety
    channels.ts               Names, phone format, channel split, WhatsApp bursts
    classification.ts         Priority, summary, conversation state
    business-context.ts       EDITABLE business rules driving triage judgment
    personal-domains.ts       gmail.com etc — skip research
scripts/reprocess.ts          Ops backfill (permission required)
scripts/seed-demo.ts          Fictional sales-demo leads (--classify needs permission)
tests/                        Vitest unit tests (npm test)
supabase/migrations/          0001-0014
```

---

## Explicitly out of scope

- WhatsApp notifications or any WhatsApp sending (Meta template approval timing is
  outside our control, and the WhatsApp channel is read-only by design).
- User-defined notification rules in natural language.
- Person-level enrichment beyond what a work email domain implies.
- Any third-party CRM integration. The CRM *is* this app.

---

## Ops

```bash
# REQUIRES THE OWNER'S EXPLICIT PERMISSION FOR EACH RUN — see conventions above.
npx tsx scripts/reprocess.ts <email>
npx tsx scripts/reprocess.ts --all

# Migrations (IPv4 pooler — direct connections are refused, see gotcha 4)
supabase db push --db-url "postgresql://postgres.<ref>:<pw>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
```

`MAILGUN_FROM` is optional and defaults to `intake@<MAILGUN_DOMAIN>`. A trial Mailgun
account restricts sending to authorized recipients; the composer surfaces Mailgun's
error verbatim rather than failing quietly.

**Every new env var must be added to `.env.local` *and* Vercel** (production and
preview) or it works locally and 500s in production. `NEXT_PUBLIC_*` needs
`--no-sensitive` — Vercel rejects secret visibility for public-prefixed names,
correctly, since they are inlined into the browser bundle.
