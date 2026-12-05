import { describe, expect, it } from "vitest";
import { searchContacts, similarity, suggestMatches, SUGGEST_THRESHOLD } from "@/lib/similar-contacts";

const c = (id: string, name: string | null, email: string | null = null, phone: string | null = null) => ({ id, name, email, phone });

describe("similar contacts for the merge picker", () => {
  const whatsapp = c("w", "CS KOH", null, "+6591529405");

  it("finds the same person across email and WhatsApp (the 5 Dec case)", () => {
    const email = c("e", "CS Koh", "cs.koh.test@gmail.com");
    expect(similarity(whatsapp, email)).toBe(1);
    expect(suggestMatches(whatsapp, [email, whatsapp]).map((x) => x.id)).toEqual(["e"]);
  });

  it("ignores word order and punctuation", () => {
    expect(similarity(c("a", "Koh Chin Siong"), c("b", "Chin-Siong, Koh"))).toBe(1);
  });

  it("forgives spacing and small spelling differences", () => {
    expect(similarity(c("a", "Chinsiong Koh"), c("b", "Chin Siong Koh"))).toBeGreaterThan(0.6);
    expect(similarity(c("a", "Jasmine Tan"), c("b", "Jasmin Tan"))).toBeGreaterThan(0.5);
  });

  it("reads a name out of an email username when the contact has no name", () => {
    const score = similarity(c("a", "Chin Siong Koh"), c("b", null, "chinsiongk@gmail.com"));
    expect(score).toBeGreaterThan(SUGGEST_THRESHOLD);
  });

  it("counts initials as a weaker clue than a full match", () => {
    const initials = similarity(c("a", "CS Koh"), c("b", "Chin Siong Koh"));
    expect(initials).toBeGreaterThan(SUGGEST_THRESHOLD);
    expect(initials).toBeLessThan(1);
  });

  it("does not suggest unrelated people", () => {
    expect(similarity(c("a", "CS Koh"), c("b", "Daniel Ong", "daniel@acme.sg"))).toBeLessThan(SUGGEST_THRESHOLD);
    expect(similarity(c("a", "Priya Nair"), c("b", "Marcus Lee"))).toBeLessThan(SUGGEST_THRESHOLD);
  });

  it("ranks best first and caps the list", () => {
    const list = [c("1", "Koh Wei"), c("2", "CS Koh"), c("3", "Daniel Ong"), c("4", "C S Koh")];
    const got = suggestMatches(c("t", "CS KOH"), list, 2).map((x) => x.id);
    expect(got[0]).toBe("2");
    expect(got).toHaveLength(2);
    expect(got).not.toContain("3");
  });

  it("search box matches every word typed, or digits of a phone number", () => {
    const list = [c("1", "Daniel Ong", "daniel@acme.sg"), c("2", "Dana Lim", null, "+6581234567"), c("3", "Ong Mei")];
    expect(searchContacts("ong dan", list).map((x) => x.id)).toEqual(["1"]);
    expect(searchContacts("8123 45", list).map((x) => x.id)).toEqual(["2"]);
    expect(searchContacts("acme", list).map((x) => x.id)).toEqual(["1"]);
    expect(searchContacts("  ", list)).toEqual([]);
  });
});
