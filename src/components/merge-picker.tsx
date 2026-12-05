"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import type { MergeResult } from "@/app/dashboard/actions";
import { Chevron } from "@/components/chevron";
import { LocalTime } from "@/components/local-time";
import { contactSubtitle, displayName } from "@/lib/channels";
import { searchContacts } from "@/lib/similar-contacts";

export type MergeOption = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  last_seen_at: string;
  messages: number;
};

function MergeButton({ disabled }: { disabled: boolean }) {
  // useFormStatus clears itself on a thrown action too (gotcha 2).
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? "Merging and re-reading…" : "Merge into this record"}
    </button>
  );
}

function Option({
  option,
  checked,
  onPick,
}: {
  option: MergeOption;
  checked: boolean;
  onPick: (id: string) => void;
}) {
  const channels = [option.email ? "Email" : null, option.phone ? "WhatsApp" : null].filter(Boolean).join(" + ");
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 ${
        checked ? "bg-brand/10" : "hover:bg-slate-50"
      }`}
    >
      <input
        type="radio"
        name="absorb_id"
        value={option.id}
        checked={checked}
        onChange={() => onPick(option.id)}
        className="mt-1 accent-[var(--brand)]"
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{displayName(option)}</span>
        <span className="block truncate text-xs text-ink-muted">
          {contactSubtitle(option)}
          {channels ? ` · ${channels}` : ""}
          {` · ${option.messages} ${option.messages === 1 ? "message" : "messages"} · last `}
          <LocalTime iso={option.last_seen_at} variant="date" />
        </span>
      </span>
    </label>
  );
}

/**
 * "Same person, two records": pick the other record and fold it into this one.
 *
 * Likely matches by name are listed first; the search box finds anyone else.
 * One contact per merge, confirmed in a dialog, because a wrong merge mixes
 * two people's conversations. Possible matches are shown only here, never as
 * a hint on the cards (owner's choice, 5 Dec 2026).
 */
export function MergePicker({
  keepName,
  suggestions,
  all,
  action,
}: {
  keepName: string;
  suggestions: MergeOption[];
  all: MergeOption[];
  action: (prev: MergeResult, formData: FormData) => Promise<MergeResult>;
}) {
  const [state, formAction] = useActionState<MergeResult, FormData>(action, { status: "idle" });
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const suggestedIds = new Set(suggestions.map((s) => s.id));
  const found = searchContacts(query, all).filter((o) => !suggestedIds.has(o.id));
  const pickedOption = all.find((o) => o.id === picked) ?? null;

  return (
    <section className="card mt-4 p-6">
      <details className="group" open={state.status !== "idle" || undefined}>
        <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-ink hover:text-brand">
          <Chevron className="mt-0" />
          Merge with another contact
        </summary>

        <form
          action={formAction}
          onSubmit={(e) => {
            const ok = pickedOption
              ? window.confirm(
                  `Merge "${displayName(pickedOption)}" into "${keepName}"?\n\n` +
                    "All its messages move to this record, and the AI re-reads the whole " +
                    "conversation once to update the next step (1 AI call).\n\n" +
                    "This can only be undone by hand.",
                )
              : false;
            if (!ok) e.preventDefault();
          }}
          className="mt-3"
        >
          <p className="text-xs text-ink-muted">
            Same person under another name, email address or WhatsApp number? Pick the other
            record and it&apos;s folded into this one. One at a time.
          </p>

          <p className="mt-4 text-xs font-medium uppercase tracking-wide text-ink-muted">Possible matches</p>
          {suggestions.length ? (
            <div className="mt-1 space-y-1">
              {suggestions.map((o) => (
                <Option key={o.id} option={o} checked={picked === o.id} onPick={setPicked} />
              ))}
            </div>
          ) : (
            <p className="mt-1 text-sm text-ink-muted">No similar names found.</p>
          )}

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search other contacts by name, email or number…"
            className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
          {query.trim() ? (
            found.length ? (
              <div className="mt-1 space-y-1">
                {found.map((o) => (
                  <Option key={o.id} option={o} checked={picked === o.id} onPick={setPicked} />
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">No other contacts match.</p>
            )
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <MergeButton disabled={!pickedOption} />
            <span className="text-xs text-ink-muted">1 AI call · counts against the daily cap</span>
          </div>

          {state.status !== "idle" && state.message ? (
            <p
              className={`mt-3 text-sm ${state.status === "error" ? "text-red-700" : "text-emerald-700"}`}
              role="status"
            >
              {state.message}
            </p>
          ) : null}
        </form>
      </details>
    </section>
  );
}
