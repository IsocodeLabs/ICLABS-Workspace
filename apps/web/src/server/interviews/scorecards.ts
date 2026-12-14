import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  sql,
  applications,
  candidates,
  interviewScorecards,
  roles,
  users,
  type Db,
} from "@iclabs/db";
import type { Actor, Recommendation } from "@iclabs/core";
import { audit } from "../audit";

type TeamActor = Actor & { kind: "team" };

export type Criterion = { id: string; name: string; hint: string };

const OWNERSHIP: Criterion = {
  id: "ownership",
  name: "Ownership and attitude",
  hint: "Takes responsibility, curious, wants to learn",
};
const COMMUNICATION: Criterion = {
  id: "communication",
  name: "Communication",
  hint: "Clear, concise, listens, explains their thinking",
};

/** Interview parameters, scored 1-10. Edit here to change them; old scores keep their ids. */
export const SCORECARD_CRITERIA: Record<"pm" | "sde", Criterion[]> = {
  sde: [
    { id: "problem_solving", name: "Problem solving", hint: "Breaks a problem down, finds a working approach" },
    { id: "technical_depth", name: "Technical depth", hint: "Knows their stack, explains how and why it works" },
    { id: "task_understanding", name: "Their task submission", hint: "Can defend and extend what they built" },
    COMMUNICATION,
    OWNERSHIP,
  ],
  pm: [
    { id: "product_sense", name: "Product sense", hint: "Picks the right problem, sensible trade-offs" },
    { id: "structured_thinking", name: "Structured thinking", hint: "Frameworks, priorities, clear reasoning" },
    { id: "user_empathy", name: "User empathy", hint: "Thinks from the user's side, uses evidence" },
    COMMUNICATION,
    OWNERSHIP,
  ],
};

export const criteriaForRole = (roleTitle: string) =>
  SCORECARD_CRITERIA[/product/i.test(roleTitle) ? "pm" : "sde"];

/** Average of the 1-10 scores, one decimal. Null when there are none. */
export function averageScore(scores: Record<string, number>): number | null {
  const v = Object.values(scores);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}

/** Card colour: green when every reviewer said yes, red when every one said no, dark when all said strong. */
export function verdict(recs: Recommendation[]): Recommendation | null {
  if (!recs.length) return null;
  if (recs.every((r) => r === "yes" || r === "strong_yes"))
    return recs.every((r) => r === "strong_yes") ? "strong_yes" : "yes";
  if (recs.every((r) => r === "no" || r === "strong_no"))
    return recs.every((r) => r === "strong_no") ? "strong_no" : "no";
  return null;
}

/** Every criterion scored with a whole number from 1 to 10, and nothing else. */
export function checkScores(criteria: Criterion[], scores: Record<string, number>): string | null {
  const ids = new Set(criteria.map((c) => c.id));
  if (Object.keys(scores).some((k) => !ids.has(k))) return "Unknown parameter.";
  for (const c of criteria) {
    const v = scores[c.id];
    if (v === undefined) return `Score "${c.name}".`;
    if (!Number.isInteger(v) || v < 1 || v > 10) return `"${c.name}" must be 1 to 10.`;
  }
  return null;
}

/** Everyone in the interview round, with all scorecards. Admins and hiring managers only. */
export async function scorecardBoard(db: Db, actor: TeamActor) {
  const people = await db
    .select({
      applicationId: applications.id,
      name: candidates.name,
      email: users.email,
      roleTitle: roles.title,
      candidateId: candidates.id,
    })
    .from(applications)
    .innerJoin(candidates, eq(candidates.id, applications.candidateId))
    .innerJoin(users, eq(users.id, candidates.userId))
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .where(isNotNull(applications.interviewRoundAt))
    .orderBy(asc(roles.title), asc(sql`lower(${candidates.name})`));

  const cards = people.length
    ? await db
        .select({
          applicationId: interviewScorecards.applicationId,
          reviewerUserId: interviewScorecards.reviewerUserId,
          reviewer: users.name,
          scores: interviewScorecards.scores,
          recommendation: interviewScorecards.recommendation,
          notes: interviewScorecards.notes,
          updatedAt: interviewScorecards.updatedAt,
        })
        .from(interviewScorecards)
        .innerJoin(users, eq(users.id, interviewScorecards.reviewerUserId))
        .where(
          inArray(
            interviewScorecards.applicationId,
            people.map((p) => p.applicationId),
          ),
        )
        .orderBy(asc(interviewScorecards.createdAt))
    : [];

  return people.map((p) => {
    const mine = cards.filter((c) => c.applicationId === p.applicationId);
    const avgs = mine.map((c) => averageScore(c.scores)).filter((a): a is number => a !== null);
    return {
      ...p,
      criteria: criteriaForRole(p.roleTitle),
      cards: mine.map((c) => ({ ...c, average: averageScore(c.scores), isMine: c.reviewerUserId === actor.userId })),
      average: avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10 : null,
    };
  });
}

export type ScorecardInput = {
  scores: Record<string, number>;
  recommendation: Recommendation;
  notes?: string;
};

/** Saves (or updates) the signed-in interviewer's scorecard. Never moves the candidate or emails anyone. */
export async function saveScorecard(
  db: Db,
  actor: TeamActor,
  applicationId: string,
  input: ScorecardInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [app] = await db
    .select({ roleTitle: roles.title, inRound: applications.interviewRoundAt })
    .from(applications)
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .where(eq(applications.id, applicationId));
  if (!app?.inRound) return { ok: false, error: "This candidate isn't in the interview round." };
  const problem = checkScores(criteriaForRole(app.roleTitle), input.scores);
  if (problem) return { ok: false, error: problem };

  const values = {
    scores: input.scores,
    recommendation: input.recommendation,
    notes: input.notes?.trim() || null,
  };
  const [before] = await db
    .select({ id: interviewScorecards.id })
    .from(interviewScorecards)
    .where(
      and(
        eq(interviewScorecards.applicationId, applicationId),
        eq(interviewScorecards.reviewerUserId, actor.userId),
      ),
    );
  await db
    .insert(interviewScorecards)
    .values({ applicationId, reviewerUserId: actor.userId, ...values })
    .onConflictDoUpdate({
      target: [interviewScorecards.applicationId, interviewScorecards.reviewerUserId],
      set: { ...values, updatedAt: new Date() },
    });
  await audit(db, {
    actorUserId: actor.userId,
    action: before ? "interview_scorecard_updated" : "interview_scorecard_added",
    entity: "application",
    entityId: applicationId,
    after: { ...values.scores, recommendation: values.recommendation },
  });
  return { ok: true };
}
