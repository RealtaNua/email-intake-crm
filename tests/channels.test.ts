import { describe, expect, it } from "vitest";
import {
  burstEndingAt,
  burstEnds,
  channelSplit,
  contactSubtitle,
  displayName,
  formatPhone,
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
