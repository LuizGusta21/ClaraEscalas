import type { KeptLoadRow } from "../domain/restPlan";

/** Why a position keeps the extra rest, in everyday words. */
export const keepLoadReason = (reason: KeptLoadRow["reason"]) =>
  reason === "unavailable"
    ? "só sobraria um dia em que a pessoa não pode"
    : reason === "no-weekday-rest"
      ? "não há folgas de dia útil suficientes para trocar"
      : "passaria de 6 dias seguidos";
