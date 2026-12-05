import { describe, expect, it } from "vitest";
import {
  burstEndingAt,
  burstEnds,
  channelSplit,
  contactSubtitle,
  displayName,
  formatPhone,
  rowText,
  timelineRows,
} from "@/lib/channels";

const at = (min: number) => new Date(Date.UTC(2026, 11, 1, 0, min)).toISOString();
const wa = (id: string, min: number, direction = "inbound") => ({ id, direction, channel: "whatsapp", received_at: at(min) });
const em = (id: string, min: number, direction = "inbound") => ({ id, direction, channel: "email", received_at: at(min) });

describe("names and labels", () => {
  it("falls back from name to email to phone", () => {
    expect(displayName({ name: "Daniel Ong", email: null, phone: "+6581234501" })).toBe("Daniel Ong");
    expect(displayName({ name: null, email: "a@b.sg", phone: null })).toBe("a@b.sg");
    expect(displayName({ name: "  ", email: null, phone: "+6581234501" })).toBe("+65 8123 4501");
  });

  it("describes how to reach a contact, or that it is a group", () => {
    expect(contactSubtitle({ name: "M", email: "m@x.sg", phone: "+6581234504" })).toBe("m@x.sg · +65 8123 4504");
    expect(contactSubtitle({ name: "G", email: null, kind: "group", group_members: [{ name: "A", phone: null }, { name: "B", phone: null }] }))
      .toBe("WhatsApp group · 2 members");
  });

  it("formats Singapore numbers and leaves others alone", () => {
    expect(formatPhone("+6591234567")).toBe("+65 9123 4567");
    expect(formatPhone("+447700900123")).toBe("+447700900123");
  });

  it("counts messages per channel, treating old rows as email", () => {
    expect(channelSplit([{ channel: "whatsapp" }, { channel: "email" }, {}])).toEqual({ email: 2, whatsapp: 1 });
  });
});

describe("WhatsApp bursts", () => {
  const thread = [wa("a", 0), wa("b", 1), wa("c", 3), wa("r", 30, "outbound"), wa("d", 60), wa("e", 90), em("f", 91)];

  it("groups messages sent within minutes, stopping at our reply or a long gap", () => {
    expect(burstEndingAt(thread, "c", 10).map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(burstEndingAt(thread, "d", 10).map((m) => m.id)).toEqual(["d"]);
    expect(burstEndingAt(thread, "e", 10).map((m) => m.id)).toEqual(["e"]);
  });

  it("treats an email or our own message as a burst of one", () => {
    expect(burstEndingAt(thread, "f", 10).map((m) => m.id)).toEqual(["f"]);
    expect(burstEndingAt(thread, "r", 10).map((m) => m.id)).toEqual(["r"]);
  });

  it("returns nothing for an id not in the thread", () => {
    expect(burstEndingAt(thread, "zzz", 10)).toEqual([]);
  });

  it("picks only burst-ending messages for an AI call", () => {
    expect(burstEnds(thread, 10).map((m) => m.id)).toEqual(["c", "r", "d", "e", "f"]);
  });

  it("works on an unsorted thread", () => {
    const shuffled = [thread[2], thread[0], thread[1]];
    expect(burstEnds(shuffled, 10).map((m) => m.id)).toEqual(["c"]);
  });
});

describe("timeline rows", () => {
  const st = <T extends object>(m: T, classification_status: string, extra: object = {}) => ({ ...m, classification_status, ...extra });
  const ids = (rows: { id: string }[][]) => rows.map((r) => r.map((m) => m.id));

  it("draws the 4 Dec burst as the AI judged it: six merged lines and the summarised one, then the edit", () => {
    // Real shape of CS's test chat: 10:44-10:54 merged, 11:01 carries the summary, 11:22 its own burst.
    const thread = [
      st(wa("m1", 44), "merged"), st(wa("m2", 46), "merged"), st(wa("m3", 46), "merged"),
      st(wa("m4", 46), "merged"), st(wa("m5", 46), "merged"), st(wa("m6", 54), "merged"),
      st(wa("s", 61), "classified", { summary: "Asked about a workshop for 20 managers." }),
      st(wa("e", 82), "classified", { summary: "Cut the group to 18." }),
    ];
    const rows = timelineRows(thread, 10);
    expect(ids(rows)).toEqual([["m1", "m2", "m3", "m4", "m5", "m6", "s"], ["e"]]);
    expect(rowText(rows[0])).toBe("Asked about a workshop for 20 managers.");
  });

  it("follows the AI even when a merged line sits past the gap", () => {
    const rows = timelineRows([st(wa("a", 0), "merged"), st(wa("b", 40), "classified")], 10);
    expect(ids(rows)).toEqual([["a", "b"]]);
  });

  it("never mixes our reply, or email, into a burst", () => {
    const thread = [
      st(wa("a", 0), "merged"), st(wa("b", 1), "classified"),
      st(wa("r", 2, "outbound"), "classified"),
      st(wa("c", 3), "pending"), st(em("x", 4), "classified"), st(wa("d", 5), "pending"),
    ];
    expect(ids(timelineRows(thread, 10))).toEqual([["a", "b"], ["r"], ["c"], ["x"], ["d"]]);
  });

  it("groups a burst still waiting for the AI by the gap, and shows its own words", () => {
    const thread = [
      st(wa("a", 0, "inbound"), "pending", { body_plain: "hi" }),
      st(wa("b", 2), "pending", { body_plain: "do you run  workshops?" }),
      st(wa("c", 30), "pending", { body_plain: "for 20 people" }),
    ];
    const rows = timelineRows(thread, 10);
    expect(ids(rows)).toEqual([["a", "b"], ["c"]]);
    expect(rowText(rows[0])).toBe("hi · do you run workshops?");
  });

  it("does not join a new message onto a burst the AI has already closed", () => {
    const rows = timelineRows([st(wa("a", 0), "classified"), st(wa("b", 1), "pending")], 10);
    expect(ids(rows)).toEqual([["a"], ["b"]]);
  });

  it("keeps a single message and every email as rows of their own", () => {
    const thread = [st(em("x", 0), "classified", { subject: "Workshop" }), st(em("y", 1), "pending", { subject: null })];
    const rows = timelineRows(thread, 10);
    expect(ids(rows)).toEqual([["x"], ["y"]]);
    expect(rowText(rows[0])).toBe("Workshop");
    expect(rowText(rows[1])).toBe("(no subject)");
  });

  it("cuts a long waiting burst to one line", () => {
    const long = "x".repeat(200);
    expect(rowText([{ channel: "whatsapp", body_plain: long }], 50)).toHaveLength(50);
  });
});
