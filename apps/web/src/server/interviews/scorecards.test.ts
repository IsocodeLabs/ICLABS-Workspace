import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  eq,
  applications,
  candidates,
  cycles,
  interviewScorecards,
  roles,
  users,
  workflows,
  type Db,
} from "@iclabs/db";
import { createTestDb } from "@iclabs/db/testing";
import { teamActor } from "../../test/fixtures";
import { SCORECARD_CRITERIA, checkScores, saveScorecard, scorecardBoard, verdict } from "./scorecards";

let db: Db;
let close: () => Promise<void>;
let admin: Awaited<ReturnType<typeof teamActor>>;
let hm: Awaited<ReturnType<typeof teamActor>>;
let inRound: string;
let notInRound: string;

const sde = (n: number) => Object.fromEntries(SCORECARD_CRITERIA.sde.map((c) => [c.id, n]));

async function person(name: string, roleId: string, workflowId: string, round: boolean) {
  const [u] = await db.insert(users).values({ email: `${name}@x.com`, name, kind: "candidate" }).returning();
  const [c] = await db.insert(candidates).values({ userId: u!.id, name }).returning();
  const [a] = await db
    .insert(applications)
    .values({ candidateId: c!.id, roleId, workflowId, interviewRoundAt: round ? new Date() : null })
    .returning();
  return a!.id;
}

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  admin = await teamActor(db, "admin");
  hm = await teamActor(db, "hiring_manager");
  const [role] = await db.insert(roles).values({ title: "Software Engineer Intern", slug: "sde" }).returning();
  const [cycle] = await db.insert(cycles).values({ roleId: role!.id, name: "Dec" }).returning();
  const [wf] = await db.insert(workflows).values({ cycleId: cycle!.id, name: "Main" }).returning();
  inRound = await person("asha", role!.id, wf!.id, true);
  notInRound = await person("bilal", role!.id, wf!.id, false);
});
afterAll(() => close());

describe("interview scorecards", () => {
  it("checks every parameter is scored 1-10", () => {
    const c = SCORECARD_CRITERIA.sde;
    expect(checkScores(c, sde(7))).toBeNull();
    expect(checkScores(c, { ...sde(7), problem_solving: 11 })).toMatch(/1 to 10/);
    expect(checkScores(c, { problem_solving: 5 })).toMatch(/Score/);
    expect(checkScores(c, { ...sde(7), extra: 3 })).toMatch(/Unknown/);
  });

  it("colours a candidate green or red only when every reviewer agrees", () => {
    expect(verdict([])).toBeNull();
    expect(verdict(["strong_yes"])).toBe("strong_yes");
    expect(verdict(["strong_yes", "yes"])).toBe("yes");
    expect(verdict(["strong_yes", "no"])).toBeNull();
    expect(verdict(["no"])).toBe("no");
    expect(verdict(["strong_no"])).toBe("strong_no");
    expect(verdict(["strong_no", "no"])).toBe("no");
  });

  it("refuses candidates not in the interview round", async () => {
    const res = await saveScorecard(db, admin, notInRound, { scores: sde(5), recommendation: "yes" });
    expect(res.ok).toBe(false);
  });

  it("keeps one editable card per interviewer and averages across them", async () => {
    expect((await saveScorecard(db, admin, inRound, { scores: sde(6), recommendation: "yes" })).ok).toBe(true);
    expect((await saveScorecard(db, admin, inRound, { scores: sde(8), recommendation: "strong_yes", notes: "Great" })).ok).toBe(true);
    await saveScorecard(db, hm, inRound, { scores: sde(4), recommendation: "no" });

    const rows = await db.select().from(interviewScorecards).where(eq(interviewScorecards.applicationId, inRound));
    expect(rows).toHaveLength(2);

    const board = await scorecardBoard(db, admin);
    expect(board.map((p) => p.applicationId)).toEqual([inRound]);
    const p = board[0]!;
    expect(p.average).toBe(6);
    const mine = p.cards.find((c) => c.isMine)!;
    expect(mine).toMatchObject({ average: 8, recommendation: "strong_yes", notes: "Great" });
  });
});
