import type { KeptLoadRow } from "../domain/restPlan";

/** Why a position keeps the extra rest, in everyday words. */
export const keepLoadReason = (reason: KeptLoadRow["reason"]) =>
  reason === "unavailable"
    ? "só sobraria um dia em que a pessoa não pode"
    : "passaria de 6 dias seguidos";
