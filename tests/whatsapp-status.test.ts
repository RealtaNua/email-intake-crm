import { describe, expect, it } from "vitest";
import { whatsappHealth } from "@/lib/whatsapp-status";

const NOW = new Date("2026-12-05T10:00:00Z");
const row = (o: Partial<Parameters<typeof whatsappHealth>[0] & object>) => ({
  status: "connected", status_changed_at: null, last_event_at: "2026-12-05T09:50:00Z", last_message_at: null, ...o,
});

describe("WhatsApp status in the header", () => {
  it("shows nothing before WhatsApp was ever connected", () => {
    expect(whatsappHealth(null, NOW)).toBeNull();
    expect(whatsappHealth(row({ status: "unknown", last_event_at: null }), NOW)).toBeNull();
  });

  it("is red when the number is not connected", () => {
    expect(whatsappHealth(row({ status: "disconnected" }), NOW)?.tone).toBe("down");
  });

  it("warns when nothing has arrived for longer than the quiet period", () => {
    expect(whatsappHealth(row({ last_event_at: "2026-12-04T08:00:00Z" }), NOW, 24)?.tone).toBe("warn");
    expect(whatsappHealth(row({}), NOW, 24)?.tone).toBe("ok");
  });
});
