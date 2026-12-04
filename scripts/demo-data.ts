/**
 * Fictional sales-demo leads: email, WhatsApp, both, and a WhatsApp group.
 *
 * Everything here is made up. Company domains use the reserved `.example`
 * top-level domain, so none of them can belong to a real business (and the
 * company lookup refuses to fetch them). Phone numbers are in a made-up
 * +65 8123 450x series and are display-only: this app never sends WhatsApp.
 *
 * Times are relative to "now" so the demo always looks current.
 * Used by scripts/seed-demo.ts; checked by tests/demo-data.test.ts.
 */
import type { CompanyProfile } from "../src/lib/enrichment";
import type { Channel, GroupMember } from "../src/lib/channels";

export type DemoCompany = { domain: string; profile: CompanyProfile };

export type DemoContact = {
  key: string;
  name: string;
  kind: "person" | "group";
  email?: string;
  phone?: string;
  whatsappGroupId?: string;
  groupMembers?: GroupMember[];
  /** Domain of a DemoCompany, if the contact has one. */
  companyDomain?: string;
  status?: string;
};

export type DemoMessage = {
  contact: string;
  channel: Channel;
  direction: "inbound" | "outbound";
  /** Days before today, and local Singapore time of day. */
  daysAgo: number;
  time: string;
  senderName: string;
  senderPhone?: string;
  subject?: string;
  body: string;
};

/** Our side of every conversation. */
export const ME = "Me";
export const INTAKE_ADDRESS = "intake@mg.storyworks.asia";

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    domain: "meridianfreight.example",
    profile: {
      company_name: "Meridian Freight",
      what_they_do: "Freight forwarding and warehousing for manufacturers across Southeast Asia.",
      industry: "Logistics",
      location: "Singapore",
      website: "https://meridianfreight.example",
      looked_up_from: "demo",
    },
  },
  {
    domain: "leadpilot.example",
    profile: {
      company_name: "LeadPilot",
      what_they_do: "Sells AI booking and lead-generation software to training providers.",
      industry: "Software",
      location: null,
      website: "https://leadpilot.example",
      looked_up_from: "demo",
    },
  },
  {
    domain: "northbay-poly.example",
    profile: {
      company_name: "Northbay Polytechnic",
      what_they_do: "A polytechnic offering diplomas in business, engineering and design.",
      industry: "Education",
      location: "Singapore",
      website: "https://northbay-poly.example",
      looked_up_from: "demo",
    },
  },
  {
    domain: "brightpathadvisory.example",
    profile: {
      company_name: "Brightpath Wealth Advisory",
      what_they_do: "Independent financial advisory firm serving families and business owners.",
      industry: "Financial services",
      location: "Singapore",
      website: "https://brightpathadvisory.example",
      looked_up_from: "demo",
    },
  },
];

export const DEMO_CONTACTS: DemoContact[] = [
  { key: "rachel", name: "Rachel Goh", kind: "person", email: "rachel.goh@meridianfreight.example", companyDomain: "meridianfreight.example" },
  { key: "kevin", name: "Kevin Marsh", kind: "person", email: "kevin@leadpilot.example", companyDomain: "leadpilot.example" },
  { key: "weiling", name: "Dr Lim Wei Ling", kind: "person", email: "weiling.lim@northbay-poly.example", companyDomain: "northbay-poly.example" },
  { key: "daniel", name: "Daniel Ong", kind: "person", phone: "+6581234501" },
  { key: "aisha", name: "Aisha Rahman", kind: "person", phone: "+6581234502" },
  { key: "scam", name: "Jason (Grants Office)", kind: "person", phone: "+6581234503" },
  {
    key: "marcus", name: "Marcus Tan", kind: "person",
    email: "marcus.tan@brightpathadvisory.example", phone: "+6581234504",
    companyDomain: "brightpathadvisory.example",
  },
  {
    key: "lumen", name: "Lumen Dental × Storyworks", kind: "group",
    whatsappGroupId: "120363000000000001@g.us",
    groupMembers: [
      { name: "Dr Priya Nair", phone: "+6581234505" },
      { name: "Jason Lim", phone: "+6581234506" },
      { name: ME, phone: null },
    ],
    status: "client",
  },
];

const RACHEL = "Rachel Goh";
const DANIEL = "Daniel Ong";
const AISHA = "Aisha Rahman";
const MARCUS = "Marcus Tan";
const PRIYA = "Dr Priya Nair";
const JASON = "Jason Lim";
const SCAMMER = "Jason (Grants Office)";

export const DEMO_MESSAGES: DemoMessage[] = [
  // ── Rachel: email only, a real opportunity on a budget deadline ──────────
  {
    contact: "rachel", channel: "email", direction: "inbound", daysAgo: 9, time: "10:12",
    senderName: RACHEL, subject: "Storytelling workshop for our operations managers",
    body:
      "Hi CS,\n\nI head learning and development at Meridian Freight. We'd like a half-day " +
      "storytelling workshop for around 40 operations managers. They're strong on the numbers " +
      "but struggle to bring their teams along when we change processes.\n\nWe have budget " +
      "approved (roughly S$15,000–18,000) and need to run it before the end of February, as " +
      "our financial year closes in March.\n\nCould you let me know your availability and send " +
      "a proposal?\n\nBest regards,\nRachel Goh\nHead of L&D, Meridian Freight",
  },
  {
    contact: "rachel", channel: "email", direction: "outbound", daysAgo: 8, time: "16:40",
    senderName: ME, subject: "Re: Storytelling workshop for our operations managers",
    body:
      "Hi Rachel,\n\nThanks for reaching out. This is exactly the kind of challenge we work on. " +
      "I can do 18 or 25 February. Before I put the proposal together, what would success look " +
      "like for you three months after the workshop?\n\nBest,\nCS",
  },
  {
    contact: "rachel", channel: "email", direction: "inbound", daysAgo: 1, time: "09:05",
    senderName: RACHEL, subject: "Re: Storytelling workshop for our operations managers",
    body:
      "Hi CS,\n\n25 February works. Our COO, Serene Tay, has approved it as sponsor. Success for " +
      "us is managers explaining the new warehouse system in their own words, so their teams " +
      "actually adopt it.\n\nCould you send the proposal and a quotation by this Friday? I need " +
      "to raise the PO before our budget freeze.\n\nThanks,\nRachel",
  },

  // ── Kevin: a vendor selling software (low priority) ───────────────────────
  {
    contact: "kevin", channel: "email", direction: "inbound", daysAgo: 3, time: "07:31",
    senderName: "Kevin Marsh", subject: "Fill your workshops on autopilot with AI",
    body:
      "Hi there,\n\nTraining businesses using LeadPilot fill 3x more workshop seats with our AI " +
      "booking assistant. Can I show you a 15-minute demo this week? Here's my calendar: " +
      "https://leadpilot.example/book\n\nCheers,\nKevin Marsh\nGrowth Lead, LeadPilot",
  },

  // ── Dr Lim: a polytechnic in procurement, waiting on them ─────────────────
  {
    contact: "weiling", channel: "email", direction: "inbound", daysAgo: 14, time: "14:20",
    senderName: "Dr Lim Wei Ling", subject: "Request for quotation: staff development workshop",
    body:
      "Dear Mr Koh,\n\nNorthbay Polytechnic's staff development unit is planning three runs of a " +
      "storytelling-in-teaching workshop for lecturers (about 25 per run) next year. Please " +
      "send a quotation by 15 January so we can include it in our procurement exercise.\n\n" +
      "Regards,\nDr Lim Wei Ling\nDeputy Director, Staff Development",
  },
  {
    contact: "weiling", channel: "email", direction: "outbound", daysAgo: 12, time: "11:05",
    senderName: ME, subject: "Re: Request for quotation: staff development workshop",
    body:
      "Dear Dr Lim,\n\nThank you for the invitation. Attached is our proposal and quotation for " +
      "three runs of 25 lecturers, including a pre-workshop survey and follow-up materials. " +
      "Happy to walk your committee through it.\n\nBest regards,\nCS Koh",
  },
  {
    contact: "weiling", channel: "email", direction: "inbound", daysAgo: 6, time: "09:48",
    senderName: "Dr Lim Wei Ling", subject: "Re: Request for quotation: staff development workshop",
    body:
      "Dear Mr Koh,\n\nThank you, received with thanks. Our committee meets next week and we will " +
      "revert after that.\n\nRegards,\nDr Lim",
  },

  // ── Daniel: WhatsApp only, a café chain owner, typing in bursts ───────────
  { contact: "daniel", channel: "whatsapp", direction: "inbound", daysAgo: 2, time: "21:14", senderName: DANIEL, senderPhone: "+6581234501", body: "Hi CS, Daniel here" },
  { contact: "daniel", channel: "whatsapp", direction: "inbound", daysAgo: 2, time: "21:15", senderName: DANIEL, senderPhone: "+6581234501", body: "Got your number from Mei Ling at the SME network dinner last week" },
  { contact: "daniel", channel: "whatsapp", direction: "inbound", daysAgo: 2, time: "21:16", senderName: DANIEL, senderPhone: "+6581234501", body: "I run Daily Grind Kopi, 6 outlets. I want our outlet managers to tell our brand story better, to customers and to new staff" },
  { contact: "daniel", channel: "whatsapp", direction: "inbound", daysAgo: 2, time: "21:17", senderName: DANIEL, senderPhone: "+6581234501", body: "Do you do something like that? Maybe around March" },
  { contact: "daniel", channel: "whatsapp", direction: "outbound", daysAgo: 1, time: "09:20", senderName: ME, body: "Hi Daniel, thanks for reaching out! Yes, we run brand storytelling sessions for frontline teams. Could we do a 20-min call this week?" },
  { contact: "daniel", channel: "whatsapp", direction: "inbound", daysAgo: 1, time: "13:02", senderName: DANIEL, senderPhone: "+6581234501", body: "Thursday 3pm can?" },
  { contact: "daniel", channel: "whatsapp", direction: "inbound", daysAgo: 1, time: "13:03", senderName: DANIEL, senderPhone: "+6581234501", body: "Also roughly how much for 6 managers, half day? Need to check with my partner first" },

  // ── Aisha: WhatsApp only, a student asking for career advice (low) ───────
  { contact: "aisha", channel: "whatsapp", direction: "inbound", daysAgo: 5, time: "16:44", senderName: AISHA, senderPhone: "+6581234502", body: "Hi! I came across your LinkedIn post on storytelling 😊" },
  { contact: "aisha", channel: "whatsapp", direction: "inbound", daysAgo: 5, time: "16:45", senderName: AISHA, senderPhone: "+6581234502", body: "I'm a final-year communications student. Would love 15 mins of your time to ask about careers in corporate training, if you're open to it!" },

  // ── A WhatsApp scam: fake grant, fee and link ─────────────────────────────
  { contact: "scam", channel: "whatsapp", direction: "inbound", daysAgo: 0, time: "07:58", senderName: SCAMMER, senderPhone: "+6581234503", body: "Dear Business Owner, this is the SG Business Grants Office. Your company Storyworks qualifies for a S$8,000 productivity grant." },
  { contact: "scam", channel: "whatsapp", direction: "inbound", daysAgo: 0, time: "07:59", senderName: SCAMMER, senderPhone: "+6581234503", body: "To release the funds, pay the S$150 processing fee and verify your bank account at grants-sg-verify.example/claim" },
  { contact: "scam", channel: "whatsapp", direction: "inbound", daysAgo: 0, time: "07:59", senderName: SCAMMER, senderPhone: "+6581234503", body: "Offer expires TODAY 6pm. Do not share this link." },

  // ── Marcus: the same person on email AND WhatsApp ─────────────────────────
  {
    contact: "marcus", channel: "email", direction: "inbound", daysAgo: 4, time: "11:00",
    senderName: MARCUS, subject: "Client storytelling training for our advisers",
    body:
      "Hi CS,\n\nWe're a team of 25 financial advisers. Our people know the products inside out " +
      "but lose clients when they explain plans: too much jargon, not enough story.\n\nWe'd like " +
      "a programme in Q1. Could you suggest a couple of options with indicative pricing?\n\n" +
      "Regards,\nMarcus Tan\nManaging Partner, Brightpath Wealth Advisory",
  },
  { contact: "marcus", channel: "whatsapp", direction: "inbound", daysAgo: 4, time: "11:30", senderName: MARCUS, senderPhone: "+6581234504", body: "Hi CS, Marcus from Brightpath. Just emailed you about adviser training 🙏" },
  { contact: "marcus", channel: "whatsapp", direction: "inbound", daysAgo: 4, time: "11:31", senderName: MARCUS, senderPhone: "+6581234504", body: "Easier to reach me here btw" },
  { contact: "marcus", channel: "whatsapp", direction: "outbound", daysAgo: 4, time: "14:02", senderName: ME, body: "Got it Marcus, thanks! Will reply properly by email tomorrow." },
  {
    contact: "marcus", channel: "email", direction: "outbound", daysAgo: 3, time: "10:15",
    senderName: ME, subject: "Re: Client storytelling training for our advisers",
    body:
      "Hi Marcus,\n\nTwo options:\n1. One-day workshop for all 25 advisers: S$9,500.\n" +
      "2. Three half-day sessions over six weeks, plus 1:1 coaching for team leads: S$16,000.\n\n" +
      "Option 2 tends to stick better because advisers practise with real client cases between " +
      "sessions. Let me know which suits, and your preferred dates.\n\nBest,\nCS",
  },
  { contact: "marcus", channel: "whatsapp", direction: "inbound", daysAgo: 0, time: "08:47", senderName: MARCUS, senderPhone: "+6581234504", body: "Morning! Partners like option 2 👍" },
  { contact: "marcus", channel: "whatsapp", direction: "inbound", daysAgo: 0, time: "08:48", senderName: MARCUS, senderPhone: "+6581234504", body: "Can we lock in the first session for 14 Jan? Please address the invoice to Brightpath Wealth Advisory Pte Ltd" },

  // ── Lumen Dental: a client's WhatsApp project group ──────────────────────
  { contact: "lumen", channel: "whatsapp", direction: "inbound", daysAgo: 6, time: "18:05", senderName: PRIYA, senderPhone: "+6581234505", body: "Welcome everyone! Creating this group to coordinate the patient-communication workshop on 10 Dec 🦷" },
  { contact: "lumen", channel: "whatsapp", direction: "outbound", daysAgo: 6, time: "18:20", senderName: ME, body: "Thanks Dr Priya! Looking forward to it. I'll share the pre-workshop survey this week." },
  { contact: "lumen", channel: "whatsapp", direction: "inbound", daysAgo: 3, time: "12:10", senderName: JASON, senderPhone: "+6581234506", body: "Hi CS, survey link sent to all 18 clinic staff. 12 responses so far" },
  { contact: "lumen", channel: "whatsapp", direction: "inbound", daysAgo: 3, time: "12:11", senderName: JASON, senderPhone: "+6581234506", body: "Venue confirmed: our level 3 training room. Projector available" },
  { contact: "lumen", channel: "whatsapp", direction: "inbound", daysAgo: 0, time: "10:15", senderName: JASON, senderPhone: "+6581234506", body: "Quick one: can we push the start time from 9am to 9.30am? Morning clinic handover" },
  { contact: "lumen", channel: "whatsapp", direction: "inbound", daysAgo: 0, time: "10:16", senderName: JASON, senderPhone: "+6581234506", body: "Also, finance asks if the invoice can be split into 2 payments" },
];

/**
 * The ISO timestamp for a message: `daysAgo` days before `now`, at `time`
 * Singapore time (UTC+8). A message "today" whose time is still in the future
 * is moved to just before now, so nothing in the demo is dated ahead.
 */
export function demoTimestamp(now: Date, daysAgo: number, time: string, indexForTieBreak = 0): string {
  const [hh, mm] = time.split(":").map(Number);
  const sgNow = new Date(now.getTime() + 8 * 3600_000);
  const day = Date.UTC(sgNow.getUTCFullYear(), sgNow.getUTCMonth(), sgNow.getUTCDate() - daysAgo);
  let ts = day + (hh * 60 + mm) * 60_000 - 8 * 3600_000;
  if (ts > now.getTime()) ts = now.getTime() - (60 - indexForTieBreak) * 60_000;
  return new Date(ts).toISOString();
}

/** Rows exactly as they will be inserted, with which ones need an AI call. */
export function planDemo(now: Date) {
  const messages = DEMO_MESSAGES.map((m, i) => ({
    ...m,
    index: i,
    id: `demo:${m.contact}:${String(i).padStart(2, "0")}`,
    received_at: demoTimestamp(now, m.daysAgo, m.time, i),
  }));

  // One AI check per lead, on its latest message: that is what sets the
  // lead's status, priority and next step (owner's choice, 4 Dec 2026, to keep
  // reloads cheap). Earlier messages show their subject or text instead of an
  // AI summary. If the latest message is ours, the latest one they sent is
  // checked too, so the lead still gets a priority.
  const toClassify = new Set<string>();
  for (const contact of DEMO_CONTACTS) {
    const sorted = messages
      .filter((m) => m.contact === contact.key)
      .sort((a, b) => +new Date(a.received_at) - +new Date(b.received_at));
    const latest = sorted[sorted.length - 1];
    if (latest) toClassify.add(latest.id);
    if (latest?.direction === "outbound") {
      const lastInbound = sorted.filter((m) => m.direction === "inbound").pop();
      if (lastInbound) toClassify.add(lastInbound.id);
    }
  }
  return { messages, toClassify };
}
