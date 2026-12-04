/**
 * Load, classify or clear the fictional sales-demo leads.
 *
 *   npx tsx scripts/seed-demo.ts            # dry run: what would be written, and the AI calls it needs
 *   npx tsx scripts/seed-demo.ts --write    # insert the demo leads (no AI calls)
 *   npx tsx scripts/seed-demo.ts --classify # run the AI status on demo messages still pending
 *   npx tsx scripts/seed-demo.ts --clear    # delete every demo lead (is_demo = true) and demo company
 *
 * COST: --classify makes one Claude call per message that ends a burst (about
 * 15 calls, roughly US$1 at the current model). It counts against the daily
 * cap and stops cleanly when the cap is reached; run it again the next day to
 * finish. Get the owner's permission before running it, as with reprocess.ts.
 *
 * Never touches non-demo rows. Never sends anything: demo rows are not
 * verified_real, so the reply composer refuses them.
 */
process.loadEnvFile(".env.local");

import { createAdminClient } from "../src/lib/supabase/admin";
import { classifyEnquiry } from "../src/lib/classification";
import { DEMO_COMPANIES, DEMO_CONTACTS, INTAKE_ADDRESS, planDemo } from "./demo-data";

type Admin = ReturnType<typeof createAdminClient>;

async function demoExists(admin: Admin) {
  const { count } = await admin
    .from("contacts").select("id", { count: "exact", head: true }).eq("is_demo", true);
  return (count ?? 0) > 0;
}

async function write(admin: Admin) {
  if (await demoExists(admin)) {
    console.error("Demo leads already exist. Run --clear first to replace them.");
    process.exit(1);
  }
  const now = new Date();
  const { messages, toClassify } = planDemo(now);

  const companyIds = new Map<string, string>();
  for (const c of DEMO_COMPANIES) {
    const { data, error } = await admin
      .from("companies")
      .upsert(
        { domain: c.domain, profile: c.profile, enrichment_status: "enriched", enriched_at: now.toISOString() },
        { onConflict: "domain" },
      )
      .select("id")
      .single();
    if (error || !data) throw new Error(`company ${c.domain}: ${error?.message}`);
    companyIds.set(c.domain, data.id);
  }

  const contactIds = new Map<string, string>();
  for (const c of DEMO_CONTACTS) {
    const times = messages.filter((m) => m.contact === c.key).map((m) => m.received_at).sort();
    const { data, error } = await admin
      .from("contacts")
      .insert({
        name: c.name,
        email: c.email ?? null,
        phone: c.phone ?? null,
        kind: c.kind,
        whatsapp_group_id: c.whatsappGroupId ?? null,
        group_members: c.groupMembers ?? [],
        domain: c.companyDomain ?? null,
        company_id: c.companyDomain ? companyIds.get(c.companyDomain) : null,
        status: c.status ?? "new",
        is_demo: true,
        first_seen_at: times[0],
        last_seen_at: times[times.length - 1],
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`contact ${c.key}: ${error?.message}`);
    contactIds.set(c.key, data.id);
  }

  const contactByKey = new Map(DEMO_CONTACTS.map((c) => [c.key, c]));
  const rows = messages.map((m) => {
    const contact = contactByKey.get(m.contact)!;
    const outbound = m.direction === "outbound";
    const email = m.channel === "email";
    return {
      contact_id: contactIds.get(m.contact),
      message_id: m.id,
      received_at: m.received_at,
      channel: m.channel,
      direction: m.direction,
      origin: outbound ? (email ? "email_client" : null) : null,
      sender_name: m.senderName,
      sender_email: email ? (outbound ? INTAKE_ADDRESS : contact.email ?? null) : null,
      sender_phone: email || outbound ? null : m.senderPhone ?? null,
      recipient: email ? (outbound ? contact.email ?? null : INTAKE_ADDRESS) : null,
      subject: m.subject ?? null,
      body_plain: m.body,
      body_full: m.body,
      raw_payload: { demo: true },
      verified_real: false,
      is_demo: true,
      classification_status: toClassify.has(m.id) ? "pending" : "skipped",
    };
  });
  const { error } = await admin.from("enquiries").insert(rows);
  if (error) throw new Error(`messages: ${error.message}`);

  console.log(
    `Wrote ${DEMO_COMPANIES.length} companies, ${DEMO_CONTACTS.length} leads, ${rows.length} messages ` +
    `(${toClassify.size} waiting for the AI status: run --classify).`,
  );
}

async function classify(admin: Admin) {
  const { data: pending } = await admin
    .from("enquiries")
    .select("id, received_at")
    .eq("is_demo", true)
    .eq("classification_status", "pending")
    .order("received_at", { ascending: true });

  const ids = (pending ?? []).map((p) => p.id);
  console.log(`${ids.length} demo messages to classify, oldest first.`);
  let done = 0;
  for (const id of ids) {
    await classifyEnquiry(id);
    const { data } = await admin.from("enquiries").select("classification_status").eq("id", id).single();
    if (data?.classification_status === "capped") {
      // Put it back so the next run picks it up.
      await admin.from("enquiries").update({ classification_status: "pending" }).eq("id", id);
      console.log(`Daily cap reached after ${done}. Run --classify again tomorrow to finish the rest.`);
      return;
    }
    done += 1;
    console.log(`  ${done}/${ids.length} ${data?.classification_status}`);
  }
  console.log("Done.");
}

async function clear(admin: Admin) {
  const { data: contacts } = await admin.from("contacts").select("id").eq("is_demo", true);
  const ids = (contacts ?? []).map((c) => c.id);
  if (ids.length) {
    // Messages go with their contact (on delete cascade).
    const { error } = await admin.from("contacts").delete().in("id", ids);
    if (error) throw new Error(error.message);
  }
  const domains = DEMO_COMPANIES.map((c) => c.domain);
  await admin.from("companies").delete().in("domain", domains);
  console.log(`Removed ${ids.length} demo leads and their messages, and the demo companies.`);
}

async function main() {
  const args = process.argv.slice(2);
  const admin = createAdminClient();
  if (args.includes("--clear")) return clear(admin);
  if (args.includes("--write")) return write(admin);
  if (args.includes("--classify")) return classify(admin);

  const { messages, toClassify } = planDemo(new Date());
  console.log(`Dry run. Would write ${DEMO_CONTACTS.length} leads and ${messages.length} messages:`);
  for (const c of DEMO_CONTACTS) {
    const mine = messages.filter((m) => m.contact === c.key);
    const ai = mine.filter((m) => toClassify.has(m.id)).length;
    console.log(`  ${c.name.padEnd(28)} ${String(mine.length).padStart(2)} messages, ${ai} AI calls`);
  }
  console.log(`Total AI calls for --classify: ${toClassify.size}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
