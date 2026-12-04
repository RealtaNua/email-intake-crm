import { describe, expect, it } from "vitest";
import { DEMO_COMPANIES, DEMO_CONTACTS, DEMO_MESSAGES, demoTimestamp, planDemo } from "../scripts/demo-data";

describe("demo data", () => {
  it("uses only reserved .example domains, so no real business is named", () => {
    const domains = [
      ...DEMO_COMPANIES.map((c) => c.domain),
      ...DEMO_CONTACTS.flatMap((c) => (c.email ? [c.email.split("@")[1]] : [])),
    ];
    for (const d of domains) expect(d.endsWith(".example"), d).toBe(true);
    const all = JSON.stringify({ DEMO_COMPANIES, DEMO_CONTACTS, DEMO_MESSAGES }).toLowerCase();
    for (const real of ["grabtaxi", "hubspot", "@gmail.com"]) expect(all).not.toContain(real);
  });

  it("gives every contact an identity and every message a known contact", () => {
    const keys = new Set(DEMO_CONTACTS.map((c) => c.key));
    for (const c of DEMO_CONTACTS) expect(Boolean(c.email || c.phone || c.whatsappGroupId), c.key).toBe(true);
    for (const m of DEMO_MESSAGES) expect(keys.has(m.contact), m.contact).toBe(true);
    for (const c of DEMO_CONTACTS) {
      if (c.companyDomain) expect(DEMO_COMPANIES.some((x) => x.domain === c.companyDomain)).toBe(true);
    }
  });

  it("covers what the demo must show", () => {
    const channelsOf = (key: string) => new Set(DEMO_MESSAGES.filter((m) => m.contact === key).map((m) => m.channel));
    expect(DEMO_CONTACTS.some((c) => c.kind === "group" && (c.groupMembers?.length ?? 0) >= 2)).toBe(true);
    expect(DEMO_CONTACTS.some((c) => channelsOf(c.key).size === 2)).toBe(true);
    expect(DEMO_CONTACTS.some((c) => [...channelsOf(c.key)].join() === "whatsapp")).toBe(true);
    expect(DEMO_CONTACTS.some((c) => [...channelsOf(c.key)].join() === "email")).toBe(true);
  });

  it("puts WhatsApp messages on phones and email messages on subjects", () => {
    for (const m of DEMO_MESSAGES) {
      if (m.channel === "whatsapp" && m.direction === "inbound") expect(m.senderPhone, m.body).toBeTruthy();
      if (m.channel === "email") expect(m.subject, m.body).toBeTruthy();
    }
  });

  it("never dates a message in the future, and keeps each thread in order", () => {
    for (const hour of [0, 6, 9, 15, 23]) {
      const now = new Date(Date.UTC(2026, 11, 4, hour, 30));
      const { messages } = planDemo(now);
      for (const m of messages) expect(+new Date(m.received_at)).toBeLessThanOrEqual(+now);
      for (const c of DEMO_CONTACTS) {
        const times = messages.filter((m) => m.contact === c.key).map((m) => +new Date(m.received_at));
        expect([...times].sort((a, b) => a - b), `${c.key} at ${hour}:30`).toEqual(times);
      }
    }
  });

  it("needs one AI check per lead, on its latest message", () => {
    const { messages, toClassify } = planDemo(new Date(Date.UTC(2026, 11, 4, 6)));
    expect(toClassify.size).toBe(DEMO_CONTACTS.length);
    for (const c of DEMO_CONTACTS) {
      const mine = messages.filter((m) => m.contact === c.key).sort((a, b) => a.received_at.localeCompare(b.received_at));
      expect(toClassify.has(mine[mine.length - 1].id), c.key).toBe(true);
    }
  });

  it("dates messages in Singapore time", () => {
    // 4 Dec 2026, 14:00 SGT = 06:00 UTC. "1 day ago at 09:05" = 3 Dec 01:05 UTC.
    expect(demoTimestamp(new Date(Date.UTC(2026, 11, 4, 6)), 1, "09:05")).toBe("2026-12-03T01:05:00.000Z");
  });
});
