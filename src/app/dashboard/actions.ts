"use server";

import { revalidatePath } from "next/cache";
import { getInvitedUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { enrichCompany } from "@/lib/enrichment";
import { classifyEnquiry } from "@/lib/classification";
import { sendReplyEmail, replyFromAddress } from "@/lib/mailgun";
import { replySubjectFor, DEMO_THREAD_MESSAGE } from "@/lib/types";
import { isRealThread, rereadThread } from "@/lib/threads";
import { planVisibility, selectedIds } from "@/lib/hidden";

/**
 * Re-run enrichment and classification for one enquiry.
 *
 * Exists because rows created before a processing step shipped stay stuck in
 * whatever state they were in, and because a transient failure (a capped day,
 * a timeout) otherwise leaves a record permanently blank with no way back.
 */
export async function reprocessContact(contactId: string) {
  const user = await getInvitedUser();
  if (!user) throw new Error("Not signed in, or this account is not invited.");

  const admin = createAdminClient();

  const { data: contact } = await admin
    .from("contacts").select("id, company_id").eq("id", contactId).single();
  if (!contact) throw new Error("Contact not found");

  if (contact.company_id) {
    await admin
      .from("companies")
      .update({ enrichment_status: "pending", enrichment_error: null })
      .eq("id", contact.company_id);
    await enrichCompany(contact.company_id);
  }

  const { data: enquiries } = await admin
    .from("enquiries").select("id").eq("contact_id", contactId).is("hidden_at", null);

  for (const e of enquiries ?? []) {
    await admin.from("enquiries").update({ classification_status: "pending" }).eq("id", e.id);
    await classifyEnquiry(e.id);
  }

  revalidatePath(`/dashboard/${contactId}`);
  revalidatePath("/dashboard");
}

export async function reprocessEnquiry(enquiryId: string) {
  // Server actions are publicly callable endpoints. The auth check is not
  // optional — without it, anyone who can guess an id can spend Claude credit.
  const user = await getInvitedUser();
  if (!user) throw new Error("Not signed in, or this account is not invited.");

  const admin = createAdminClient();
  await admin
    .from("enquiries")
    .update({ classification_status: "pending" })
    .eq("id", enquiryId);

  await classifyEnquiry(enquiryId);

  revalidatePath(`/dashboard/${enquiryId}`);
  revalidatePath("/dashboard");
}

export type ReplyResult = { status: "idle" | "sent" | "error"; message?: string };

/**
 * Send a reply through Mailgun and record it.
 *
 * Order matters and is not interchangeable with logReply's. The mail goes out
 * first; only a send that actually succeeded gets a row. A record claiming we
 * replied when nothing left the building is worse than no record, because the
 * dashboard would then show the thread as handled.
 */
export async function sendReply(
  contactId: string,
  _prev: ReplyResult,
  formData: FormData,
): Promise<ReplyResult> {
  const user = await getInvitedUser();
  if (!user) return { status: "error", message: "Not signed in, or this account is not invited." };

  const body = String(formData.get("body") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  if (!body) return { status: "error", message: "Nothing to send." };

  const admin = createAdminClient();
  const { data: contact } = await admin
    .from("contacts").select("email, name").eq("id", contactId).single();
  if (!contact) return { status: "error", message: "Contact not found." };
  // A WhatsApp-only lead has no address to send to, and this app never
  // sends WhatsApp messages.
  if (!contact.email) return { status: "error", message: "This lead has no email address." };

  // The seed contacts sit at real domains — grabtaxi.com, hubspot.com — and
  // read convincingly enough to click Send on by mistake. A thread earns the
  // right to be replied to by containing at least one message that genuinely
  // came through Mailgun. Checked here, on the server, because the composer's
  // own check is a courtesy and a server action is a public endpoint.
  if (!(await isRealThread(contactId))) {
    return { status: "error", message: DEMO_THREAD_MESSAGE };
  }

  // Thread against the most recent inbound message so the reply lands in the
  // same conversation in their mail client rather than as a fresh email.
  const { data: lastInbound } = await admin
    .from("enquiries")
    .select("message_id, subject")
    .eq("contact_id", contactId)
    .eq("direction", "inbound")
    .order("received_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const finalSubject = subject || replySubjectFor(lastInbound?.subject) || "(no subject)";

  let messageId: string | null = null;
  try {
    ({ messageId } = await sendReplyEmail({
      to: contact.name ? `${contact.name} <${contact.email}>` : contact.email,
      subject: finalSubject,
      text: body,
      inReplyTo: lastInbound?.message_id ?? null,
    }));
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Send failed.",
    };
  }

  const { data: reply, error: insertError } = await admin
    .from("enquiries")
    .insert({
      contact_id: contactId,
      direction: "outbound",
      origin: "crm",
      // Our own send, through Mailgun. Real by construction, and it keeps the
      // thread replyable once the contact answers.
      verified_real: true,
      // Mailgun's own id. If this reply is also BCC'd back to the intake
      // address, the unique index rejects the copy instead of double-posting.
      message_id: messageId,
      sender_email: replyFromAddress(),
      sender_name: "Me",
      recipient: contact.email,
      subject: finalSubject,
      body_plain: body,
      body_full: body,
      classification_status: "pending",
    })
    .select("id")
    .single();

  // The mail is already gone. A failed insert is a recording problem, not a
  // sending one, and saying "send failed" here would be a lie.
  if (insertError) {
    console.error("[reply] sent but not recorded:", insertError.message);
    return { status: "error", message: "Sent, but not recorded: " + insertError.message };
  }

  if (reply) await classifyEnquiry(reply.id);

  revalidatePath(`/dashboard/${contactId}`);
  revalidatePath("/dashboard");
  return { status: "sent" };
}

/** Record a reply sent elsewhere, so the thread shows both sides. */
export async function logReply(contactId: string, formData: FormData) {
  const user = await getInvitedUser();
  if (!user) throw new Error("Not signed in, or this account is not invited.");

  const body = String(formData.get("body") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim() || "(reply)";
  if (!body) return;

  const admin = createAdminClient();
  const { data: contact } = await admin
    .from("contacts").select("email").eq("id", contactId).single();
  if (!contact) throw new Error("Contact not found");

  const { data: reply } = await admin
    .from("enquiries")
    .insert({
      contact_id: contactId,
      direction: "outbound",
      origin: "manual",
      sender_email: user.email ?? "me",
      sender_name: "Me",
      recipient: contact.email,
      subject,
      body_plain: body,
      body_full: body,
      classification_status: "pending",
    })
    .select("id")
    .single();

  // Re-read the thread so the conversation summary and status reflect the
  // reply. Without this the record still says they are waiting on us.
  if (reply) await classifyEnquiry(reply.id);

  revalidatePath(`/dashboard/${contactId}`);
  revalidatePath("/dashboard");
}

/** What the remarks form renders back to the user after a submit. */
export type RemarksResult = { status: "idle" | "saved" | "error"; message?: string };

/**
 * Free-text remarks. Human-written, never touched by the model.
 *
 * Returns a result rather than nothing: a write with no visible outcome is
 * indistinguishable from a write that silently failed, and the Supabase error
 * was previously discarded without anyone seeing it.
 */
export async function saveRemarks(
  contactId: string,
  _prev: RemarksResult,
  formData: FormData,
): Promise<RemarksResult> {
  const user = await getInvitedUser();
  if (!user) return { status: "error", message: "Not signed in, or this account is not invited." };

  const remarks = String(formData.get("remarks") ?? "").trim();
  const admin = createAdminClient();
  const { error } = await admin
    .from("contacts")
    .update({ remarks: remarks || null })
    .eq("id", contactId);

  if (error) return { status: "error", message: error.message };

  revalidatePath(`/dashboard/${contactId}`);
  // The contact list carries a "Has remarks" badge off the same column.
  revalidatePath("/dashboard");
  return { status: "saved" };
}

export type MergeResult = { status: "idle" | "merged" | "error"; message?: string };

/**
 * Merge another contact into this one: same person, two records (say, an
 * email from a personal address and WhatsApp from their phone).
 *
 * Only ever on a person's click; nothing merges automatically. The database
 * does the move in one transaction (merge_contacts, migration 0017) and keeps
 * a snapshot of the absorbed record. Then the AI re-reads the combined thread
 * ONCE, by re-judging its newest message, so the next step and status reflect
 * both conversations. Older messages keep the summaries they were given.
 */
export async function mergeContacts(
  keepId: string,
  _prev: MergeResult,
  formData: FormData,
): Promise<MergeResult> {
  const user = await getInvitedUser();
  if (!user) return { status: "error", message: "Not signed in, or this account is not invited." };

  const absorbId = String(formData.get("absorb_id") ?? "");
  if (!absorbId) return { status: "error", message: "Pick the contact to merge in." };

  const admin = createAdminClient();
  const { error } = await admin.rpc("merge_contacts", {
    keep_id: keepId,
    absorb_id: absorbId,
    merged_by: user.email ?? null,
  });
  if (error) return { status: "error", message: `Not merged: ${error.message}` };

  const reread = await rereadThread(keepId);

  revalidatePath(`/dashboard/${keepId}`);
  revalidatePath("/dashboard");
  return reread
    ? { status: "merged", message: "Merged. The next step now reflects the whole conversation." }
    : {
        status: "merged",
        message:
          "Merged, but the AI couldn't re-read the conversation just now (daily limit or an error). The next step will update with the next message, or use Re-run below.",
      };
}

export type VisibilityResult = { status: "idle" | "done" | "error"; message?: string };

/**
 * Hide entries from the dashboard, or show hidden ones again, several at a
 * time. Nothing is deleted. Hidden messages are left out of everything the AI
 * reads, so afterwards it re-reads the conversation ONCE (through the newest
 * message still shown) and the next step reflects only what is on screen.
 */
export async function setMessagesHidden(
  contactId: string,
  hide: boolean,
  _prev: VisibilityResult,
  formData: FormData,
): Promise<VisibilityResult> {
  const user = await getInvitedUser();
  if (!user) return { status: "error", message: "Not signed in, or this account is not invited." };

  const admin = createAdminClient();
  const { data: thread } = await admin
    .from("enquiries").select("id, hidden_at").eq("contact_id", contactId);
  const plan = planVisibility(thread ?? [], selectedIds(formData.getAll("ids")), hide);
  if (!plan.ok) return { status: "error", message: plan.message };

  const { error } = await admin
    .from("enquiries")
    .update(hide ? { hidden_at: new Date().toISOString(), hidden_by: user.email ?? null } : { hidden_at: null, hidden_by: null })
    .eq("contact_id", contactId)
    .in("id", plan.ids);
  if (error) return { status: "error", message: `Nothing changed: ${error.message}` };

  const reread = await rereadThread(contactId);
  revalidatePath(`/dashboard/${contactId}`);
  revalidatePath("/dashboard");

  const n = plan.ids.length;
  const done = `${hide ? "Hidden" : "Shown again"}: ${n} ${n === 1 ? "message" : "messages"}.`;
  return reread
    ? { status: "done", message: `${done} The next step now reflects what is shown.` }
    : {
        status: "done",
        message: `${done} The AI couldn't re-read the conversation just now (daily limit or an error); use Re-run below.`,
      };
}
