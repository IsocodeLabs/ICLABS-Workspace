import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Actor, TeamRole } from "@iclabs/core";
import { db } from "../db";
import { hasConsented } from "../portal";
import { loadActor } from "./actor";
import { auth } from "./index";
import { redirectIfMaintenance } from "../maintenance";

/** Once per request: the layout and the page both ask, but the database is hit once. */
export const getSession = cache(async () => {
  // Read request headers first: it marks the page dynamic before any secret is needed.
  const requestHeaders = await headers();
  return auth().api.getSession({ headers: requestHeaders });
});

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/**
 * Guards every candidate page and action. Until the first-login password change is done,
 * the only reachable page is /change-password (which also serves voluntary changes later).
 */
export async function requireCandidate(
  opts: { passwordChangePage?: boolean; consentPage?: boolean } = {},
): Promise<{ session: Session; actor: Extract<Actor, { kind: "candidate" }> }> {
  // Every candidate page and action: closed during maintenance (except to testers).
  await redirectIfMaintenance();
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.kind !== "candidate") redirect("/team");
  if (session.user.mustChangePassword && !opts.passwordChangePage) redirect("/change-password");
  const actor = await loadActor(db(), session.user.id);
  if (actor?.kind !== "candidate" || !actor.active) redirect("/login");
  // Privacy notice (DPDP) is accepted once, right after the first password change.
  if (!opts.passwordChangePage) {
    const consented = await hasConsented(db(), actor);
    if (!consented && !opts.consentPage) redirect("/welcome");
    if (consented && opts.consentPage) redirect("/dashboard");
  }
  return { session, actor };
}

/** Once per request, so the team layout and page share one session + actor lookup. */
const teamContext = cache(async () => {
  const session = await getSession();
  if (!session) redirect("/team/login");
  if (session.user.kind !== "team") redirect("/dashboard");
  const actor = await loadActor(db(), session.user.id);
  if (actor?.kind !== "team" || !actor.active) redirect("/team/login?error=not_allowed");
  return { session, actor };
});

export async function requireTeam(
  roles?: TeamRole[],
): Promise<{ session: Session; actor: Extract<Actor, { kind: "team" }> }> {
  const ctx = await teamContext();
  if (roles && !roles.includes(ctx.actor.role)) redirect("/team?error=forbidden");
  return ctx;
}
