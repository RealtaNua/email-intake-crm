/**
 * Email and WhatsApp, side by side.
 *
 * Pure helpers only (no database, no network), so the screens, the classifier
 * and the tests all share one definition of what a contact is called and what
 * counts as one WhatsApp "burst".
 *
 * The system only ever reads WhatsApp. Nothing in this codebase sends a
 * WhatsApp message, and nothing should.
 */

export type Channel = "email" | "whatsapp";

export const CHANNEL_LABELS: Record<Channel, string> = {
  email: "Email",
  whatsapp: "WhatsApp",
};

export type GroupMember = { name: string | null; phone: string | null };

/** The fields a contact needs to be named and described. */
export type ContactIdentity = {
  name: string | null;
  email: string | null;
  phone?: string | null;
  kind?: string | null;
  group_members?: GroupMember[] | null;
};

/**
 * "+6591234567" -> "+65 9123 4567". Singapore numbers get the local grouping;
 * anything else is shown as stored rather than guessed at.
 */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/[^\d+]/g, "");
  const sg = /^\+65(\d{4})(\d{4})$/.exec(digits);
  return sg ? `+65 ${sg[1]} ${sg[2]}` : phone;
}

/** What a contact is called on screen: name, else email, else phone. */
export function displayName(contact: ContactIdentity): string {
  return (
    contact.name?.trim() ||
    contact.email ||
    formatPhone(contact.phone) ||
    "(unknown contact)"
  );
}

/**
 * The line under a contact's name: how to reach them. A group says it is a
 * group and how many people are in it, since it has no address of its own.
 */
export function contactSubtitle(contact: ContactIdentity): string {
  if (contact.kind === "group") {
    const n = contact.group_members?.length ?? 0;
    return `WhatsApp group · ${n} ${n === 1 ? "member" : "members"}`;
  }
  return [contact.email, formatPhone(contact.phone)].filter(Boolean).join(" · ");
}

/** Who sent one message: name, else email, else phone. */
export function senderLabel(m: {
  sender_name: string | null;
  sender_email: string | null;
  sender_phone?: string | null;
}): string {
  return m.sender_name?.trim() || m.sender_email || formatPhone(m.sender_phone) || "(unknown)";
}

/** Counts per channel, for the Messages tile. Missing channel means email. */
export function channelSplit(messages: { channel?: string | null }[]): Record<Channel, number> {
  const split: Record<Channel, number> = { email: 0, whatsapp: 0 };
  for (const m of messages) split[m.channel === "whatsapp" ? "whatsapp" : "email"] += 1;
  return split;
}

/**
 * Minutes of silence that end a WhatsApp burst. People type "hi" / "are you
 * free" / "for a workshop" as three messages; judging each one separately
 * costs three AI calls and produces three half-informed verdicts.
 * Overridable with WHATSAPP_BURST_MINUTES.
 */
export function burstGapMinutes(): number {
  const raw = Number(process.env.WHATSAPP_BURST_MINUTES);
  return Number.isFinite(raw) && raw > 0 ? raw : 10;
}

export type BurstMessage = {
  id: string;
  direction: string;
  channel?: string | null;
  received_at: string;
};

/**
 * The burst that ends at `targetId`: the run of inbound WhatsApp messages,
 * oldest first, with no reply from us and no gap longer than `gapMinutes`
 * between neighbours. Returns just the target for email or outbound messages.
 * Returns [] if the target isn't in the thread.
 *
 * `thread` may be in any order; it is sorted here.
 */
export function burstEndingAt<T extends BurstMessage>(
  thread: T[],
  targetId: string,
  gapMinutes: number,
): T[] {
  const sorted = [...thread].sort((a, b) => +new Date(a.received_at) - +new Date(b.received_at));
  const index = sorted.findIndex((m) => m.id === targetId);
  if (index === -1) return [];
  const target = sorted[index];
  if (target.channel !== "whatsapp" || target.direction !== "inbound") return [target];

  const burst = [target];
  for (let i = index - 1; i >= 0; i--) {
    const m = sorted[i];
    const next = burst[0];
    const gap = (+new Date(next.received_at) - +new Date(m.received_at)) / 60000;
    if (m.channel !== "whatsapp" || m.direction !== "inbound" || gap > gapMinutes) break;
    burst.unshift(m);
  }
  return burst;
}

/**
 * Which messages in a thread end a burst, i.e. the ones worth an AI call.
 * An inbound WhatsApp message ends its burst when the next message is ours,
 * on another channel, more than `gapMinutes` later, or doesn't exist yet.
 * Every email and every outbound message counts as its own "burst".
 */
export function burstEnds<T extends BurstMessage>(thread: T[], gapMinutes: number): T[] {
  const sorted = [...thread].sort((a, b) => +new Date(a.received_at) - +new Date(b.received_at));
  return sorted.filter((m, i) => {
    if (m.channel !== "whatsapp" || m.direction !== "inbound") return true;
    const next = sorted[i + 1];
    if (!next) return true;
    const gap = (+new Date(next.received_at) - +new Date(m.received_at)) / 60000;
    return next.channel !== "whatsapp" || next.direction !== "inbound" || gap > gapMinutes;
  });
}

/**
 * The thread as timeline rows: one row per WhatsApp burst, one per everything
 * else. Oldest first; each row's messages are oldest first too.
 *
 * A burst is drawn exactly as the AI judged it. The classifier writes ONE
 * summary on the message that ends a burst and marks the earlier ones
 * `merged`, so a `merged` inbound WhatsApp message always belongs with the
 * next one. A burst still waiting for the AI (`pending`) is grouped by the
 * same gap rule the classifier will use, so it doesn't jump around when the
 * summary lands.
 *
 * `thread` may be in any order; it is sorted here.
 */
export function timelineRows<T extends BurstMessage & { classification_status?: string | null }>(
  thread: T[],
  gapMinutes: number,
): T[][] {
  const sorted = [...thread].sort((a, b) => +new Date(a.received_at) - +new Date(b.received_at));
  const rows: T[][] = [];
  const isInboundWa = (m: T) => m.channel === "whatsapp" && m.direction === "inbound";
  for (const m of sorted) {
    const row = rows[rows.length - 1];
    const prev = row?.[row.length - 1];
    const continues =
      !!prev &&
      isInboundWa(prev) &&
      isInboundWa(m) &&
      (prev.classification_status === "merged" ||
        (prev.classification_status === "pending" &&
          (+new Date(m.received_at) - +new Date(prev.received_at)) / 60000 <= gapMinutes));
    if (continues) row.push(m);
    else rows.push([m]);
  }
  return rows;
}

/**
 * The one line a timeline row shows. A burst's summary lives on its last
 * message. Until the AI has written it, the burst's own words are shown,
 * joined, cut to one line.
 */
export function rowText(
  row: { summary?: string | null; body_plain?: string | null; channel?: string | null; subject?: string | null }[],
  max = 140,
): string {
  const last = row[row.length - 1];
  if (!last) return "";
  if (last.summary) return last.summary;
  if (last.channel !== "whatsapp") return last.subject || "(no subject)";
  const joined = row
    .map((m) => (m.body_plain ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");
  if (!joined) return "(message)";
  return joined.length > max ? `${joined.slice(0, max - 1)}…` : joined;
}
