import { createHash, timingSafeEqual } from "node:crypto";

/**
 * AI status for a WhatsApp chat that has gone quiet.
 *
 * The WhatsApp ingest service (separate repository, on Railway) writes messages
 * into enquiries and, once a chat has been quiet for a while, posts the id of
 * its latest message here. This runs the existing classifier, the same as for
 * email:
 *  1. If the latest message is ours (replied from the phone), their last
 *     message is judged first, so it gets its own priority and summary.
 *  2. The latest message is judged (a WhatsApp burst is judged as one).
 *  3. Anything older from that chat still waiting is marked skipped, so
 *     nothing sits as "pending" forever and no extra AI calls are made.
 * At most two AI calls per request, counted in the daily cap as usual.
 */

export type EnquiryRow = {
  id: string;
  contact_id: string | null;
  channel: string;
  direction: string;
  received_at: string;
  classification_status: string;
  is_demo: boolean;
};

export type ClassifyDeps = {
  secret: string | undefined;
  loadEnquiry: (id: string) => Promise<EnquiryRow | null>;
  /** Their latest still-pending message in this chat, at or before `before`. */
  lastPendingInbound: (contactId: string, before: string) => Promise<string | null>;
  classify: (id: string) => Promise<void>;
  /** Marks the chat's remaining pending WhatsApp messages before `before` as skipped. */
  skipOlderPending: (contactId: string, before: string) => Promise<void>;
};

export type ClassifyResponse = { status: number; body: Record<string, unknown> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Constant-time comparison of a bearer token against the configured secret. */
export function secretMatches(header: string | null, secret: string): boolean {
  const presented = header?.startsWith("Bearer ") ? header.slice(7) : "";
  const a = createHash("sha256").update(presented).digest();
  const b = createHash("sha256").update(secret).digest();
  return presented.length > 0 && timingSafeEqual(a, b);
}

export async function handleClassify(
  authorization: string | null,
  body: unknown,
  deps: ClassifyDeps,
): Promise<ClassifyResponse> {
  // Not configured: refuse rather than run unauthenticated.
  if (!deps.secret || deps.secret.length < 32) return { status: 503, body: { error: "not configured" } };
  if (!secretMatches(authorization, deps.secret)) return { status: 401, body: { error: "unauthorised" } };

  const enquiryId = (body as { enquiryId?: unknown } | null)?.enquiryId;
  if (typeof enquiryId !== "string" || !UUID.test(enquiryId)) {
    return { status: 400, body: { error: "enquiryId must be a uuid" } };
  }

  const target = await deps.loadEnquiry(enquiryId);
  if (!target || target.channel !== "whatsapp" || target.is_demo || !target.contact_id) {
    return { status: 404, body: { error: "not a live WhatsApp message" } };
  }
  if (target.classification_status !== "pending") {
    return { status: 200, body: { status: target.classification_status } };
  }

  if (target.direction === "outbound") {
    const theirs = await deps.lastPendingInbound(target.contact_id, target.received_at);
    if (theirs) await deps.classify(theirs);
  }
  await deps.classify(target.id);
  await deps.skipOlderPending(target.contact_id, target.received_at);

  const after = await deps.loadEnquiry(target.id);
  return { status: 200, body: { status: after?.classification_status ?? "unknown" } };
}
