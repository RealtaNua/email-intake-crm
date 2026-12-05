import { createAdminClient } from "@/lib/supabase/admin";
import { classifyEnquiry } from "@/lib/classification";

/**
 * Whether a thread may be replied to by email.
 *
 * The seed contacts sit at real domains — grabtaxi.com, hubspot.com — and read
 * convincingly enough to click Send on by mistake. A thread earns the right to
 * be replied to by containing at least one message that genuinely passed
 * through Mailgun: an HMAC-verified inbound, or one we sent through the API.
 *
 * Read from the messages rather than a flag on the contact. Realness is a
 * property of what actually happened, and a column that a form or a model
 * could later write is not evidence of anything.
 */
export async function isRealThread(contactId: string): Promise<boolean> {
  const { count } = await createAdminClient()
    .from("enquiries")
    .select("id", { count: "exact", head: true })
    .eq("contact_id", contactId)
    .eq("verified_real", true);
  return (count ?? 0) > 0;
}

/**
 * Has the AI re-read a contact's whole conversation once, after something
 * changed which messages belong to it (a merge, or hiding/showing entries).
 *
 * Done by re-judging the newest message still shown: classification reads
 * the thread up to it, and only the newest message may write the contact's
 * next step and status. One AI call; older summaries are left alone.
 * Returns whether the re-read succeeded.
 */
export async function rereadThread(contactId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data: newest } = await admin
    .from("enquiries")
    .select("id")
    .eq("contact_id", contactId)
    .is("hidden_at", null)
    .order("received_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!newest) return false;
  await admin.from("enquiries").update({ classification_status: "pending" }).eq("id", newest.id);
  await classifyEnquiry(newest.id);
  const { data: after } = await admin
    .from("enquiries").select("classification_status").eq("id", newest.id).single();
  return after?.classification_status === "classified";
}
