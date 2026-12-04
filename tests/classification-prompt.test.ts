import { describe, expect, it } from "vitest";
import { buildClassificationUserMessage, SYSTEM } from "@/lib/classification";

const base = {
  profileSection: "No company profile.",
  relationshipSection: "EXISTING RELATIONSHIP\nStatus: new",
  companySection: "",
  threadSection: "(nothing — this is the first message)",
  isOutbound: false,
  subject: null,
};

describe("classification prompt", () => {
  it("is unchanged in shape for email", () => {
    const text = buildClassificationUserMessage({
      ...base, senderName: "Rachel", senderEmail: "r@x.sg", subject: "Workshop", bodyPlain: "Hello",
    });
    expect(text).toContain("Channel: Email");
    expect(text).toContain("From: Rachel <r@x.sg>");
    expect(text).toContain("Subject: Workshop");
  });

  it("labels WhatsApp and gives the whole burst, oldest first, with the target last", () => {
    const text = buildClassificationUserMessage({
      ...base,
      channel: "whatsapp",
      senderName: "Daniel", senderEmail: null, senderPhone: "+6581234501",
      bodyPlain: "Maybe around March",
      burstBefore: [
        { senderName: "Daniel", senderPhone: "+6581234501", body: "Hi CS" },
        { senderName: "Daniel", senderPhone: "+6581234501", body: "Need a workshop" },
      ],
    });
    expect(text).toContain("Channel: WhatsApp");
    expect(text).toContain("one WhatsApp burst");
    expect(text).not.toContain("Subject:");
    const order = ["Hi CS", "Need a workshop", "Maybe around March"].map((s) => text.indexOf(s));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text.indexOf("Maybe around March")).toBeLessThan(text.indexOf("END OF THE MESSAGE"));
  });

  it("names the group for a WhatsApp group lead", () => {
    const text = buildClassificationUserMessage({
      ...base, channel: "whatsapp", groupName: "Lumen Dental × Storyworks",
      senderName: "Jason Lim", senderEmail: null, senderPhone: "+6581234506", bodyPlain: "Can we start at 9.30?",
    });
    expect(text).toContain('Channel: WhatsApp group "Lumen Dental × Storyworks"');
  });

  it("tells the model how to judge WhatsApp scams, cautiously", () => {
    expect(SYSTEM).toContain("WHATSAPP MESSAGES");
    expect(SYSTEM).toMatch(/when in doubt leave it false/i);
  });
});
