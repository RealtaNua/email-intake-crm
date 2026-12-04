/**
 * The "WhatsApp stopped" warning (R14).
 *
 * The ingest service writes one row to public.whatsapp_status: whether the
 * linked number is connected, and when the last event and message arrived.
 * If the phone unlinks the device, or the service stops, messages silently
 * stop arriving; this makes that visible in the dashboard header.
 */

export type WhatsAppStatusRow = {
  status: string;
  status_changed_at: string | null;
  last_event_at: string | null;
  last_message_at: string | null;
};

export type WhatsAppHealth = {
  tone: "ok" | "warn" | "down";
  label: string;
  lastMessageAt: string | null;
};

/** Hours without any event before the header says WhatsApp has gone quiet. Config, not code. */
export function quietHours(): number {
  const n = Number(process.env.WHATSAPP_QUIET_HOURS);
  return Number.isFinite(n) && n > 0 ? n : 24;
}

/** Null when WhatsApp has never been connected here (nothing to show). */
export function whatsappHealth(
  row: WhatsAppStatusRow | null,
  now: Date,
  quiet = quietHours(),
): WhatsAppHealth | null {
  if (!row || (row.status === "unknown" && !row.last_event_at)) return null;
  const lastMessageAt = row.last_message_at;
  if (row.status !== "connected") return { tone: "down", label: "WhatsApp stopped", lastMessageAt };
  const lastEvent = row.last_event_at ? new Date(row.last_event_at) : null;
  if (!lastEvent || (now.getTime() - lastEvent.getTime()) / 3_600_000 > quiet) {
    return { tone: "warn", label: "WhatsApp quiet", lastMessageAt };
  }
  return { tone: "ok", label: "WhatsApp connected", lastMessageAt };
}
