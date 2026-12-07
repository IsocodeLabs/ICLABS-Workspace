"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Btn, TextArea } from "@/components/admin";
import { Alert } from "@/components/ui";
import type { Criterion } from "@/server/interviews/scorecards";
import { saveScorecardAction } from "./actions";

type Rec = "strong_yes" | "yes" | "no" | "strong_no";

const RECS: { id: Rec; label: string; tone: string }[] = [
  { id: "strong_yes", label: "Strong yes", tone: "bg-success-bg text-success-fg" },
  { id: "yes", label: "Yes", tone: "bg-success-bg text-success-fg" },
  { id: "no", label: "No", tone: "bg-danger-bg text-danger-fg" },
  { id: "strong_no", label: "Strong no", tone: "bg-danger-bg text-danger-fg" },
];
const TEN = Array.from({ length: 10 }, (_, i) => i + 1);

export function ScorecardForm({
  applicationId,
  criteria,
  mine,
}: {
  applicationId: string;
  criteria: Criterion[];
  mine: { scores: Record<string, number>; recommendation: Rec; notes: string | null } | null;
}) {
  const router = useRouter();
  const [scores, setScores] = useState<Record<string, number>>(mine?.scores ?? {});
  const [rec, setRec] = useState<Rec | null>(mine?.recommendation ?? null);
  const [notes, setNotes] = useState(mine?.notes ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const complete = !!rec && criteria.every((c) => scores[c.id] !== undefined);
  const scored = criteria.map((c) => scores[c.id]).filter((v): v is number => v !== undefined);
  const avg = scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 10) / 10 : null;

  const save = () =>
    start(async () => {
      setMsg(null);
      const res = await saveScorecardAction(applicationId, {
        scores,
        recommendation: rec!,
        notes: notes || undefined,
      });
      setMsg(res.ok ? { ok: true, text: "Saved." } : { ok: false, text: res.error });
      if (res.ok) router.refresh();
    });

  return (
    <div className="space-y-4">
      {criteria.map((c) => (
        <div key={c.id}>
          <p className="font-semibold">
            {c.name} <span className="text-sm font-normal text-muted">· {c.hint}</span>
          </p>
          <div role="radiogroup" aria-label={c.name} className="mt-1.5 flex flex-wrap gap-1.5">
            {TEN.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={scores[c.id] === n}
                onClick={() => setScores((s) => ({ ...s, [c.id]: n }))}
                className={`h-9 min-w-9 rounded-lg px-2 text-sm font-bold tabular-nums transition ${
                  scores[c.id] === n
                    ? "bg-brand-500 text-white shadow-card"
                    : "border border-border bg-surface hover:border-brand-500"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      ))}

      <fieldset>
        <legend className="mb-1.5 font-semibold">Recommendation</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {RECS.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={rec === r.id}
              onClick={() => setRec(r.id)}
              className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${
                rec === r.id ? `${r.tone} ring-2 ring-current` : "border border-border bg-surface hover:bg-neutral-bg"
              }`}
            >
              {rec === r.id && <Check size={14} className="mr-1 inline" aria-hidden />}
              {r.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="block text-sm font-semibold" htmlFor={`notes-${applicationId}`}>
          Review
        </label>
        <TextArea
          id={`notes-${applicationId}`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="What went well, what didn't, anything to check before an offer?"
          className="mt-1"
        />
      </div>

      {msg && <Alert tone={msg.ok ? "success" : undefined}>{msg.text}</Alert>}
      <div className="flex items-center gap-4">
        <Btn variant="gradient" disabled={!complete || pending} onClick={save}>
          {pending ? "Saving…" : mine ? "Update scorecard" : "Save scorecard"}
        </Btn>
        {avg !== null && (
          <span className="text-sm text-muted">
            Your average <span className="font-display text-lg font-bold text-fg tabular-nums">{avg}</span>/10
          </span>
        )}
      </div>
    </div>
  );
}
