import { describe, expect, it } from "vitest";
import { handleClassify, type ClassifyDeps, type EnquiryRow } from "@/lib/whatsapp-classify";

const SECRET = "s".repeat(40);
const ID = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";

function deps(row: Partial<EnquiryRow> | null, extra: Partial<ClassifyDeps> = {}) {
  const calls: string[] = [];
  const skipped: string[] = [];
  let status = row?.classification_status ?? "pending";
  const d: ClassifyDeps = {
    secret: SECRET,
    loadEnquiry: async (id) =>
      row
        ? ({ id, contact_id: "c1", channel: "whatsapp", direction: "inbound", received_at: "2026-12-04T10:00:00Z",
             is_demo: false, ...row, classification_status: status } as EnquiryRow)
        : null,
    lastPendingInbound: async () => THEIRS,
    classify: async (id) => {
      calls.push(id);
      if (id === ID) status = "classified";
    },
    skipOlderPending: async (contactId) => {
      skipped.push(contactId);
    },
    ...extra,
  };
  return { d, calls, skipped };
}

describe("POST /api/whatsapp/classify", () => {
  it("does nothing without the right secret", async () => {
    for (const header of [null, "Bearer wrong-secret-wrong-secret-wrong-secret", SECRET, `Bearer ${SECRET}x`]) {
      const { d, calls } = deps({});
      const r = await handleClassify(header, { enquiryId: ID }, d);
      expect(r.status).toBe(401);
      expect(calls).toEqual([]);
    }
  });

  it("refuses to run when no secret is configured", async () => {
    const { d, calls } = deps({}, { secret: undefined });
    expect((await handleClassify(`Bearer ${SECRET}`, { enquiryId: ID }, d)).status).toBe(503);
    expect(calls).toEqual([]);
  });

  it("rejects a malformed id", async () => {
    const { d, calls } = deps({});
    expect((await handleClassify(`Bearer ${SECRET}`, { enquiryId: "1 or 1=1" }, d)).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("only handles live WhatsApp messages (not email, not demo)", async () => {
    for (const row of [{ channel: "email" }, { is_demo: true }, null]) {
      const { d, calls } = deps(row);
      expect((await handleClassify(`Bearer ${SECRET}`, { enquiryId: ID }, d)).status).toBe(404);
      expect(calls).toEqual([]);
    }
  });

  it("classifies the latest message once, and tidies older pending ones", async () => {
    const { d, calls, skipped } = deps({});
    const r = await handleClassify(`Bearer ${SECRET}`, { enquiryId: ID }, d);
    expect(r).toEqual({ status: 200, body: { status: "classified" } });
    expect(calls).toEqual([ID]);
    expect(skipped).toEqual(["c1"]);
  });

  it("when we replied last, judges their last message first", async () => {
    const { d, calls } = deps({ direction: "outbound" });
    await handleClassify(`Bearer ${SECRET}`, { enquiryId: ID }, d);
    expect(calls).toEqual([THEIRS, ID]);
  });

  it("does not spend again on a message that already has a status", async () => {
    const { d, calls } = deps({ classification_status: "classified" });
    const r = await handleClassify(`Bearer ${SECRET}`, { enquiryId: ID }, d);
    expect(r).toEqual({ status: 200, body: { status: "classified" } });
    expect(calls).toEqual([]);
  });
});
