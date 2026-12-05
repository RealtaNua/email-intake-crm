/**
 * Hiding messages from the dashboard (never deleting them), several at a time.
 *
 * Pure helpers, shared by the server action and the tests. A timeline row can
 * be a whole WhatsApp burst, so each checkbox carries every message id in its
 * row, comma-separated.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checkbox values ("id1,id2", "id3") -> unique message ids. */
export function selectedIds(values: unknown[]): string[] {
  const ids = values
    .flatMap((v) => String(v ?? "").split(","))
    .map((s) => s.trim())
    .filter((s) => UUID.test(s));
  return [...new Set(ids)];
}

export type VisibilityPlan = { ok: true; ids: string[] } | { ok: false; message: string };

/**
 * Checks a hide or show-again request against the lead's own messages.
 * Refuses ids from another lead, and hiding the last message still shown:
 * a lead with nothing on its timeline has nothing for the AI to read.
 */
export function planVisibility(
  thread: { id: string; hidden_at: string | null }[],
  ids: string[],
  hide: boolean,
): VisibilityPlan {
  if (!ids.length) return { ok: false, message: "Tick at least one entry first." };
  const own = new Set(thread.map((m) => m.id));
  if (ids.some((id) => !own.has(id))) {
    return { ok: false, message: "Some of those messages don't belong to this lead. Reload the page and try again." };
  }
  if (hide) {
    const chosen = new Set(ids);
    const stillShown = thread.filter((m) => !m.hidden_at && !chosen.has(m.id)).length;
    if (stillShown === 0) {
      return { ok: false, message: "Keep at least one entry showing, so the AI has something to read." };
    }
  }
  return { ok: true, ids };
}

/** Messages still shown on the dashboard. */
export function visible<T extends { hidden_at?: string | null }>(messages: T[]): T[] {
  return messages.filter((m) => !m.hidden_at);
}
