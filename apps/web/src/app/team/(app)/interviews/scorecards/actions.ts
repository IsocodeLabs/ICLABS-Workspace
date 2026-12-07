"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";
import { requireTeam } from "@/server/auth/session";
import { saveScorecard } from "@/server/interviews/scorecards";

const input = z.object({
  scores: z.record(z.string().max(40), z.number().int().min(1).max(10)),
  recommendation: z.enum(["strong_yes", "yes", "no", "strong_no"]),
  notes: z.string().max(5000).optional(),
});

export async function saveScorecardAction(
  applicationId: string,
  raw: z.input<typeof input>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { actor } = await requireTeam(["admin", "hiring_manager"]);
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Score every parameter from 1 to 10 and pick a recommendation." };
  const res = await saveScorecard(db(), actor, applicationId, parsed.data);
  if (res.ok) revalidatePath("/team/interviews/scorecards");
  return res;
}
