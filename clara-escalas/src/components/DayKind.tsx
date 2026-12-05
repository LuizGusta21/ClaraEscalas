import { DAY_KIND_LABELS, type DayKind } from "../domain/demandProfile";

const LEVEL: Record<DayKind, number> = { calm: 1, normal: 2, busy: 3, peak: 4 };

/** Four rising bars, filled up to the kind of day (calm 1 … peak 4). */
export function KindMeter({ kind }: { kind: DayKind }) {
  return (
    <svg
      className="kind-meter"
      width="14"
      height="12"
      viewBox="0 0 14 12"
      aria-hidden="true"
      focusable="false"
    >
      {[0, 1, 2, 3].map((bar) => (
        <rect
          key={bar}
          x={bar * 3.6}
          y={9 - bar * 3}
          width="2.4"
          height={3 + bar * 3}
          rx="0.8"
          className={bar < LEVEL[kind] ? "on" : "off"}
        />
      ))}
    </svg>
  );
}

/** Kind of day by the movement profile, shown on day cards. Normal days stay plain. */
export function DayKindTag({ kind, need }: { kind: DayKind; need: number }) {
  if (kind === "normal") return null;
  const label = DAY_KIND_LABELS[kind];
  return (
    <span
      className={`day-kind ${kind}`}
      title={`Pelo movimento que você contou: dia ${label}, pede ${need} ${need === 1 ? "pessoa" : "pessoas"}`}
    >
      <KindMeter kind={kind} />
      {label}
    </span>
  );
}
