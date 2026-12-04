import { describe, expect, it } from "vitest";
import {
  hostMatchesDomain,
  htmlToText,
  isPlausibleDomain,
  isPublicAddress,
  keepSupportedFacts,
  type ClaimedFacts,
} from "@/lib/company-facts";

const page =
  "Harbourline Events\nWe plan corporate retreats and conferences for teams across Asia.\n" +
  "Our office is in Singapore. Call us today!";

const claim = (overrides: Partial<ClaimedFacts> = {}): ClaimedFacts => ({
  company_name: { value: "Harbourline Events", quote: "Harbourline Events" },
  what_they_do: { value: "Plans corporate retreats and conferences.", quote: "We plan corporate retreats and conferences" },
  industry: { value: "Events", quote: "corporate retreats and conferences" },
  location: { value: "Singapore", quote: "Our office is in Singapore" },
  ...overrides,
});

describe("keepSupportedFacts (no made-up details)", () => {
  it("keeps facts whose quote is on the page", () => {
    expect(keepSupportedFacts(claim(), page)).toEqual({
      company_name: "Harbourline Events",
      what_they_do: "Plans corporate retreats and conferences.",
      industry: "Events",
      location: "Singapore",
    });
  });

  it("drops a fact whose quote is not on the page", () => {
    const facts = keepSupportedFacts(
      claim({ location: { value: "Kuala Lumpur", quote: "Headquartered in Kuala Lumpur" } }),
      page,
    );
    expect(facts.location).toBeNull();
    expect(facts.company_name).toBe("Harbourline Events");
  });

  it("drops a name or location the quote doesn't actually contain", () => {
    const facts = keepSupportedFacts(
      claim({
        location: { value: "Jurong East", quote: "Our office is in Singapore" },
        company_name: { value: "Harbourline Events Pte Ltd", quote: "Harbourline Events" },
      }),
      page,
    );
    expect(facts.location).toBeNull();
    expect(facts.company_name).toBeNull();
  });

  it("drops a fact with no quote, or a quote too short to mean anything", () => {
    const facts = keepSupportedFacts(
      claim({
        industry: { value: "Events", quote: null },
        what_they_do: { value: "Events company", quote: "We" },
      }),
      page,
    );
    expect(facts.industry).toBeNull();
    expect(facts.what_they_do).toBeNull();
  });

  it("returns all empty for an empty page", () => {
    expect(keepSupportedFacts(claim(), "")).toEqual({
      company_name: null, what_they_do: null, industry: null, location: null,
    });
  });

  it("ignores case, curly quotes and spacing differences", () => {
    const facts = keepSupportedFacts(
      claim({ what_they_do: { value: "Plans retreats.", quote: "WE  PLAN corporate\nretreats" } }),
      page,
    );
    expect(facts.what_they_do).toBe("Plans retreats.");
  });
});

describe("htmlToText", () => {
  it("keeps title, description and visible text; drops scripts and tags", () => {
    const html =
      `<html><head><title>Acme &amp; Co</title><meta name="description" content="We make widgets">` +
      `<script>var secret = 1;</script><style>p{}</style></head>` +
      `<body><nav><a href="/">Home</a></nav><h1>Hello&nbsp;world</h1><p>Based in Singapore.</p></body></html>`;
    const text = htmlToText(html);
    expect(text).toContain("Acme & Co");
    expect(text).toContain("We make widgets");
    expect(text).toContain("Based in Singapore.");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("<");
  });
});

describe("network safety for the website fetch", () => {
  it("refuses private and local addresses", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "192.168.1.5", "172.16.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:10.0.0.1"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    expect(isPublicAddress("8.8.8.8")).toBe(true);
  });

  it("only tries plausible public domains", () => {
    expect(isPlausibleDomain("acme.com.sg")).toBe(true);
    expect(isPlausibleDomain("localhost")).toBe(false);
    expect(isPlausibleDomain("10.0.0.1")).toBe(false);
    expect(isPlausibleDomain("demo.example")).toBe(false);
  });

  it("matches a URL to the company's own domain only", () => {
    expect(hostMatchesDomain("https://www.acme.sg/about", "acme.sg")).toBe(true);
    expect(hostMatchesDomain("https://acme.sg", "acme.sg")).toBe(true);
    expect(hostMatchesDomain("https://notacme.sg", "acme.sg")).toBe(false);
    expect(hostMatchesDomain("https://acme.sg.evil.com", "acme.sg")).toBe(false);
  });
});
