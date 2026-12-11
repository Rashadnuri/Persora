import "server-only";
import type { Actor } from "../auth/actor";
import type { Tx } from "../db/client";
import * as identity from "../repositories/identity";

/** The caller's identity and access, as resolved by the database — never taken from the client. */
export async function getMe(tx: Tx, actor: Actor) {
  // one transaction = one connection: queries run sequentially
  const profile = await identity.getProfile(tx, actor.userId);
  const memberships = await identity.listMemberships(tx, actor.userId);
  const guardianships = await identity.listGuardianships(tx, actor.userId);
  const platformRoles = await identity.listPlatformRoles(tx, actor.userId);
  return {
    user: {
      id: actor.userId,
      email: actor.email,
      fullName: profile?.fullName ?? null,
      locale: profile?.locale ?? null,
      mfa: actor.aal === "aal2",
    },
    memberships,
    guardianships,
    platformRoles,
  };
}
