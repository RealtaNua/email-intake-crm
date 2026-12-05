import { describe, expect, it } from "vitest";
import { planVisibility, selectedIds, visible } from "@/lib/hidden";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const thread = [
  { id: id(1), hidden_at: null },
  { id: id(2), hidden_at: null },
  { id: id(3), hidden_at: "2026-12-05T10:00:00Z" },
];

describe("hiding messages from the dashboard", () => {
  it("reads whole bursts from the checkboxes, once each, and ignores junk", () => {
    expect(selectedIds([`${id(1)},${id(2)}`, id(2), "nope", null])).toEqual([id(1), id(2)]);
  });

  it("hides several entries at once while one is still shown", () => {
    expect(planVisibility(thread, [id(1)], true)).toEqual({ ok: true, ids: [id(1)] });
  });

  it("refuses to hide the last entry still shown", () => {
    const plan = planVisibility(thread, [id(1), id(2)], true);
    expect(plan.ok).toBe(false);
  });

  it("shows entries again, even all of them", () => {
    expect(planVisibility(thread, [id(3)], false)).toEqual({ ok: true, ids: [id(3)] });
  });

  it("refuses an empty selection and messages from another lead", () => {
    expect(planVisibility(thread, [], true).ok).toBe(false);
    expect(planVisibility(thread, [id(9)], false).ok).toBe(false);
  });

  it("keeps only what is shown", () => {
    expect(visible(thread).map((m) => m.id)).toEqual([id(1), id(2)]);
  });
});
