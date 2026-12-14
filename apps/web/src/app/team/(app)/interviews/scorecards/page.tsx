import { Card, EmptyState, Page, PageHeader } from "@/components/admin";
import { db } from "@/server/db";
import { requireTeam } from "@/server/auth/session";
import { scorecardBoard, verdict } from "@/server/interviews/scorecards";
import { ScorecardForm } from "./scorecard-form";

const REC_LABEL = { strong_yes: "Strong yes", yes: "Yes", no: "No", strong_no: "Strong no" } as const;

const TINT = {
  strong_yes: { card: "relative bg-green-800! text-white", muted: "text-white/80", score: "text-white" },
  yes: { card: "relative bg-green-100!", muted: "text-muted", score: "" },
  no: { card: "relative bg-red-100!", muted: "text-muted", score: "" },
  strong_no: { card: "relative bg-red-800! text-white", muted: "text-white/80", score: "text-white" },
  none: { card: "relative", muted: "text-muted", score: "" },
};

export default async function ScorecardsPage() {
  const { actor } = await requireTeam(["admin", "hiring_manager"]);
  const people = await scorecardBoard(db(), actor);
  const roles = [...new Set(people.map((p) => p.roleTitle))];

  return (
    <Page>
      <PageHeader
        title="Interview scorecards"
        subtitle="Score each candidate 1 to 10 on every parameter and write your review. Each interviewer keeps one scorecard per candidate."
      />
      {people.length === 0 && (
        <EmptyState title="Nobody in the interview round yet" body="Candidates show up here once they are moved to interviews." />
      )}
      {roles.map((role) => (
        <section key={role} className="mb-10">
          <h2 className="mb-3 font-display text-xl font-bold">{role}</h2>
          <div className="space-y-3">
            {people
              .filter((p) => p.roleTitle === role)
              .map((p) => {
                const mine = p.cards.find((c) => c.isMine) ?? null;
                const others = p.cards.filter((c) => !c.isMine);
                const tint = TINT[verdict(p.cards.map((c) => c.recommendation)) ?? "none"];
                return (
                  <Card key={p.applicationId} className={tint.card}>
                    <div className="absolute right-2 top-2 flex gap-1">
                      {p.cards.map((c) => (
                        <span
                          key={c.reviewerUserId}
                          role="img"
                          aria-label={`Scored by ${c.reviewer}: ${REC_LABEL[c.recommendation]}`}
                          title={`${c.reviewer}: ${REC_LABEL[c.recommendation]}`}
                          className="grid size-6 place-items-center rounded-full bg-neutral-900 text-xs font-bold text-white"
                        >
                          {c.reviewer.trim().charAt(0).toUpperCase()}
                        </span>
                      ))}
                    </div>
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 pr-10">
                        <span>
                          <span className="font-semibold">{p.name}</span>{" "}
                          <span className={`text-sm ${tint.muted}`}>{p.email}</span>
                        </span>
                        <span className={`text-sm ${tint.muted}`}>
                          {p.cards.length} scorecard{p.cards.length === 1 ? "" : "s"}
                          {p.average !== null && (
                            <>
                              {" · "}
                              <span className={`font-display text-lg font-bold tabular-nums ${tint.score}`}>{p.average}</span>/10
                            </>
                          )}
                        </span>
                      </summary>
                      <div className="mt-4 space-y-6 rounded-xl bg-surface p-4 text-text">
                        {others.map((c) => (
                          <div key={c.reviewerUserId} className="rounded-xl border border-border p-3 text-sm">
                            <p className="font-semibold">
                              {c.reviewer} · {REC_LABEL[c.recommendation]} · {c.average}/10
                            </p>
                            <ul className="mt-1 flex flex-wrap gap-x-4 text-muted">
                              {p.criteria.map((cr) => (
                                <li key={cr.id}>
                                  {cr.name}: <span className="font-semibold text-fg">{c.scores[cr.id] ?? "–"}</span>
                                </li>
                              ))}
                            </ul>
                            {c.notes && <p className="mt-2 whitespace-pre-wrap">{c.notes}</p>}
                          </div>
                        ))}
                        <ScorecardForm
                          applicationId={p.applicationId}
                          criteria={p.criteria}
                          mine={mine && { scores: mine.scores, recommendation: mine.recommendation, notes: mine.notes }}
                        />
                      </div>
                    </details>
                  </Card>
                );
              })}
          </div>
        </section>
      ))}
    </Page>
  );
}
