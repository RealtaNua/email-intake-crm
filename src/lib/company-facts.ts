/**
 * The checks behind the company lookup, kept pure so they can be tested.
 *
 * The rule (from the owner, 4 Dec 2026): the lookup must never make up a
 * detail it could not find. The model is asked to quote, for every fact, the
 * exact words on the page it took it from; `keepSupportedFacts` then throws
 * away any fact whose quote is not actually on the page. A fact can be
 * misread, but it cannot be invented and survive.
 */

export type FactField = "company_name" | "what_they_do" | "industry" | "location";

export const FACT_FIELDS: FactField[] = ["company_name", "what_they_do", "industry", "location"];

/** What the model returns for one field: a value and the words it came from. */
export type ClaimedFact = { value: string | null; quote: string | null };

export type ClaimedFacts = Record<FactField, ClaimedFact>;

export type SupportedFacts = Record<FactField, string | null>;

/** Lowercase, straight quotes, plain dashes, single spaces. */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fields whose value must itself appear inside its quote, not merely be
 * supported by it. A company's name and location are stated facts: a value
 * the page doesn't spell out is a guess. "What they do" and "industry" are
 * short descriptions, so they only need a genuine quote behind them.
 */
const VALUE_MUST_BE_IN_QUOTE: FactField[] = ["company_name", "location"];

/** Shortest quote accepted. Two or three characters match almost anything. */
const MIN_QUOTE_LENGTH = 4;

/**
 * Keep only the facts the source text backs up. Everything else becomes null,
 * which the screens show as "Not stated on their website".
 */
export function keepSupportedFacts(claimed: ClaimedFacts, sourceText: string): SupportedFacts {
  const source = normalizeForMatch(sourceText);
  const result = {} as SupportedFacts;

  for (const field of FACT_FIELDS) {
    const value = claimed[field]?.value?.trim() || null;
    const quote = claimed[field]?.quote?.trim() || null;
    result[field] = null;
    if (!value || !quote) continue;

    const q = normalizeForMatch(quote);
    if (q.length < MIN_QUOTE_LENGTH || !source.includes(q)) continue;
    if (VALUE_MUST_BE_IN_QUOTE.includes(field) && !q.includes(normalizeForMatch(value))) continue;

    result[field] = value;
  }
  return result;
}

/**
 * Readable text from an HTML page: title, meta description and visible text,
 * without scripts, styles, navigation markup or tags. Good enough for a model
 * to read and for quotes to be checked against; not a full HTML parser.
 */
export function htmlToText(html: string, maxChars = 15000): string {
  const pick = (re: RegExp) => re.exec(html)?.[1]?.trim() ?? "";
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const description =
    pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    pick(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) ||
    pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);

  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|section|article|li|h[1-6]|br|tr|header|footer|nav)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeEntities([title, description, body].filter(Boolean).join("\n"));
  return decoded
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, maxChars);
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
    rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: "-", mdash: "-", hellip: "...",
  };
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => named[name.toLowerCase()] ?? m);
}

/**
 * Whether an IP address is on the public internet. The lookup fetches a
 * website named by whoever emailed us, so it must refuse to fetch anything on
 * a private or local network.
 */
export function isPublicAddress(ip: string): boolean {
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a >= 224) return false; // multicast and reserved
    return true;
  }
  const v6 = ip.toLowerCase();
  if (v6 === "::1" || v6 === "::") return false;
  if (v6.startsWith("fc") || v6.startsWith("fd")) return false; // unique local
  if (v6.startsWith("fe80")) return false; // link local
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return isPublicAddress(mapped[1]);
  return true;
}

/** A hostname worth trying: has a dot, isn't an IP literal, isn't local. */
export function isPlausibleDomain(domain: string): boolean {
  const d = domain.toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(d)) return false;
  return !/(^|\.)(localhost|local|internal|example|test|invalid)$/.test(d);
}

/** Whether a URL's host is the domain itself or one of its subdomains. */
export function hostMatchesDomain(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const d = domain.toLowerCase();
    return host === d || host.endsWith(`.${d}`);
  } catch {
    return false;
  }
}
