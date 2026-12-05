"use client";

import { useActionState, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { VisibilityResult } from "@/app/dashboard/actions";

function SubmitButton({ count, verb }: { count: number; verb: string }) {
  // useFormStatus clears itself on a thrown action too (gotcha 2).
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={count === 0 || pending}
      className="rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {pending ? "Updating and re-reading…" : count ? `${verb} ${count} selected` : `${verb} selected`}
    </button>
  );
}

/**
 * A list of timeline entries with a tick box each (name="ids"), and one button
 * that acts on every ticked entry at once: hide from the dashboard, or show
 * again. The entries themselves are rendered by the server and passed in.
 */
export function SelectionForm({
  verb,
  hint,
  action,
  children,
}: {
  verb: string;
  hint: string;
  action: (prev: VisibilityResult, formData: FormData) => Promise<VisibilityResult>;
  children: ReactNode;
}) {
  const [state, formAction] = useActionState<VisibilityResult, FormData>(action, { status: "idle" });
  const [count, setCount] = useState(0);

  // React clears the form after a successful action; the count must follow.
  // Adjusted during render off a changed result, as in RemarksForm.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.status === "done") setCount(0);
  }

  return (
    <form
      action={formAction}
      onChange={(e) => setCount(e.currentTarget.querySelectorAll('input[name="ids"]:checked').length)}
    >
      <div className="sticky top-0 z-10 -mx-2 mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-surface/95 px-2 py-2 backdrop-blur">
        <SubmitButton count={count} verb={verb} />
        <span className="text-xs text-ink-muted">{hint}</span>
        {state.status !== "idle" && state.message ? (
          <span
            role="status"
            className={`text-xs ${state.status === "error" ? "text-red-700" : "text-emerald-700"}`}
          >
            {state.message}
          </span>
        ) : null}
      </div>
      {children}
    </form>
  );
}

/** The tick box for one timeline entry; a WhatsApp burst carries all its ids. */
export function RowCheckbox({ ids, label }: { ids: string[]; label: string }) {
  return (
    <input
      type="checkbox"
      name="ids"
      value={ids.join(",")}
      aria-label={label}
      className="mr-2 h-3.5 w-3.5 cursor-pointer align-middle accent-[var(--brand)]"
    />
  );
}
