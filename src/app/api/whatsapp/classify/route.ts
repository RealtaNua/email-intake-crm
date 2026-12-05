import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { classifyEnquiry } from "@/lib/classification";
import { handleClassify, type EnquiryRow } from "@/lib/whatsapp-classify";

// node:crypto and the service_role key both require the Node runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Up to two Claude calls run before answering.
export const maxDuration = 300;

/**
 * Called by the WhatsApp ingest service when a chat has gone quiet.
 * Authenticated by a shared secret (WHATSAPP_CLASSIFY_SECRET), not a session;
 * excluded from the session middleware. See src/lib/whatsapp-classify.ts.
 * Never sends anything.
 */
export async function POST(request: Request) {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    // handled as a bad request below
  }

  const admin = createAdminClient();
  const result = await handleClassify(request.headers.get("authorization"), body, {
    secret: process.env.WHATSAPP_CLASSIFY_SECRET,
    loadEnquiry: async (id) => {
      const { data } = await admin
        .from("enquiries")
        .select("id, contact_id, channel, direction, received_at, classification_status, is_demo")
        .eq("id", id)
        .maybeSingle();
      return (data as EnquiryRow | null) ?? null;
    },
    lastPendingInbound: async (contactId, before) => {
      const { data } = await admin
        .from("enquiries")
        .select("id")
        .eq("contact_id", contactId)
        .eq("channel", "whatsapp")
        .eq("direction", "inbound")
        .eq("classification_status", "pending")
        .is("hidden_at", null)
        .lte("received_at", before)
        .order("received_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data?.id ?? null;
    },
    classify: classifyEnquiry,
    skipOlderPending: async (contactId, before) => {
      await admin
        .from("enquiries")
        .update({ classification_status: "skipped" })
        .eq("contact_id", contactId)
        .eq("channel", "whatsapp")
        .eq("classification_status", "pending")
        .lt("received_at", before);
    },
  });

  return NextResponse.json(result.body, { status: result.status });
}
