/**
 * Which other contacts might be the same person, for the merge picker.
 *
 * Plain text matching, no AI and no database: the few hundred contacts a
 * business has are already on the page, so this runs in a millisecond and
 * costs nothing. It only ever SUGGESTS; a person picks and confirms every
 * merge.
 *
 * What it catches: case and spacing ("CS KOH" / "cs koh"), close spellings
 * ("Chinsiong" / "Chin Siong"), word order ("Koh Chin Siong" / "Chin Siong
 * Koh"), and an email username that spells the name ("chinsiongk@…").
 * Initials against a full name ("CS" / "Chin Siong") are a weak clue and
 * rank lower.
 */

export type MatchCandidate = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
};

/** "Koh, Chin-Siong" -> ["koh", "chin", "siong"] */
function words(text: string | null | undefined): string[] {
  return (text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** The part of an email address before the @, as words, digits dropped. */
function emailWords(email: string | null): string[] {
  if (!email) return [];
  return words(email.split("@")[0].replace(/\d+/g, " "));
}

function trigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** 0..1, how alike two strings are by shared three-letter pieces. */
function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const ta = trigrams(a);
  const tb = trigrams(b);
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

/** "cs" against ["chin", "siong", ...]: every letter starts one of the words. */
function initialsMatch(short: string, others: string[]): boolean {
  if (short.length < 2 || short.length > 4 || !/^\p{L}+$/u.test(short)) return false;
  const firsts = others.map((w) => w[0]);
  return [...short].every((ch) => firsts.includes(ch));
}

/** Two sets of words -> 0..1. Word order never matters. */
function compareWords(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sortedA = [...a].sort().join("");
  const sortedB = [...b].sort().join("");
  if (sortedA === sortedB) return 1;
  // Spelling and spacing: "chinsiong koh" vs "chin siong koh".
  let best = Math.max(trigramSimilarity(sortedA, sortedB), trigramSimilarity(a.join(""), b.join("")));
  // Initials: "cs koh" vs "chin siong koh". Count the remaining words too.
  const restA = a.filter((w) => !initialsMatch(w, b));
  const restB = b.filter((w) => !initialsMatch(w, a));
  if (restA.length < a.length || restB.length < b.length) {
    const rest = restA.length && restB.length ? trigramSimilarity(restA.sort().join(""), restB.sort().join("")) : 0;
    best = Math.max(best, 0.4 + 0.3 * rest);
  }
  return best;
}

/** 0..1: how likely `b` is the same person as `a`, from names and email usernames. */
export function similarity(a: MatchCandidate, b: MatchCandidate): number {
  if (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase()) return 1;
  if (a.phone && b.phone && a.phone === b.phone) return 1;
  const aNames = [words(a.name), emailWords(a.email)].filter((w) => w.length);
  const bNames = [words(b.name), emailWords(b.email)].filter((w) => w.length);
  let best = 0;
  for (const x of aNames) for (const y of bNames) best = Math.max(best, compareWords(x, y));
  return best;
}

/** Below this, a contact isn't suggested (it can still be found by searching). */
export const SUGGEST_THRESHOLD = 0.35;

/** The most likely matches for `target`, best first, at most `limit`. */
export function suggestMatches<T extends MatchCandidate>(
  target: MatchCandidate,
  candidates: T[],
  limit = 5,
): T[] {
  return candidates
    .filter((c) => c.id !== target.id)
    .map((c) => ({ c, score: similarity(target, c) }))
    .filter((x) => x.score >= SUGGEST_THRESHOLD)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((x) => x.c);
}

/** Free-text search box: every word typed must appear in the name, email or phone. */
export function searchContacts<T extends MatchCandidate>(query: string, candidates: T[], limit = 8): T[] {
  const terms = words(query);
  if (!terms.length) return [];
  const digits = query.replace(/\D/g, "");
  return candidates
    .filter((c) => {
      const hay = [c.name, c.email].filter(Boolean).join(" ").toLowerCase();
      const phoneHit = digits.length >= 3 && (c.phone ?? "").replace(/\D/g, "").includes(digits);
      return phoneHit || terms.every((t) => hay.includes(t));
    })
    .slice(0, limit);
}
