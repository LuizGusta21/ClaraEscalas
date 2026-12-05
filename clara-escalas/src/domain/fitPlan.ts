import type { RestPlan } from "./types";

/**
 * The small pieces of the movement analysis that screens need right away.
 * The analysis itself (profileFit) loads only in the Web Worker or on demand,
 * so it stays out of the first screen.
 */

/** Weeks the movement analysis looks ahead. */
export const ANALYSIS_WEEKS = 52;

/** Rotations 01 and 02: one rest day Monday–Saturday that moves every week. */
export function rotationAsPlan(sequence: readonly number[]): RestPlan {
  return {
    openDays: [0, 1, 2, 3, 4, 5],
    workDays: 5,
    rhythm: "rotating",
    everyWeeks: 1,
    slots: sequence.map((day) => (1 << day) | (1 << 6)),
  };
}
