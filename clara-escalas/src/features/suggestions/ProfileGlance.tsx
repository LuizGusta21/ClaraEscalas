import {
  MONTH_PARTS,
  MONTH_SHORT,
  profileFacts,
  type DemandProfile,
  type ProfileLevel,
} from "../../domain/demandProfile";
import { SHORT_DAYS } from "../../domain/dates";

const LEVEL_WORDS: Record<ProfileLevel, string> = {
  [-1]: "mais calmo",
  0: "normal",
  1: "mais cheio",
};
const levelClass = (level: ProfileLevel) =>
  level > 0 ? "busy" : level < 0 ? "calm" : "normal";

/** Seven bars, one per weekday; closed days are struck through. */
export function WeekShape({
  levels,
  openDays,
}: {
  levels: readonly ProfileLevel[];
  openDays: readonly number[];
}) {
  return (
    <div
      className="shape-week"
      role="img"
      aria-label={`Semana: ${SHORT_DAYS.map((day, index) =>
        openDays.includes(index)
          ? `${day} ${LEVEL_WORDS[levels[index]]}`
          : `${day} fechado`,
      ).join(", ")}`}
    >
      {SHORT_DAYS.map((day, index) => {
        const open = openDays.includes(index);
        return (
          <span
            key={day}
            className={`shape-day ${open ? levelClass(levels[index]) : "closed"} ${index === 6 ? "is-sunday" : ""}`}
          >
            <i />
            <small>{day}</small>
          </span>
        );
      })}
    </div>
  );
}

/** Three blocks: start, middle and end of the month. */
export function MonthShape({ levels }: { levels: readonly ProfileLevel[] }) {
  return (
    <div
      className="shape-month"
      role="img"
      aria-label={`Mês: ${MONTH_PARTS.map((part, index) => `${part.short} ${LEVEL_WORDS[levels[index]]}`).join(", ")}`}
    >
      {MONTH_PARTS.map((part, index) => (
        <span
          key={part.label}
          className={`shape-part ${levelClass(levels[index])}`}
        >
          <i />
          <small>{["1–10", "11–20", "21–31"][index]}</small>
        </span>
      ))}
    </div>
  );
}

/** Twelve cells, January to December. */
export function YearShape({ levels }: { levels: readonly ProfileLevel[] }) {
  return (
    <div
      className="shape-year"
      role="img"
      aria-label={`Ano: ${MONTH_SHORT.map((month, index) => `${month} ${LEVEL_WORDS[levels[index]]}`).join(", ")}`}
    >
      {MONTH_SHORT.map((month, index) => (
        <span
          key={month}
          className={`shape-month-cell ${levelClass(levels[index])}`}
        >
          <i />
          <small>{month}</small>
        </span>
      ))}
    </div>
  );
}

export function ShapeLegend() {
  return (
    <div className="shape-legend" aria-hidden="true">
      <span>
        <i className="calm" /> mais calmo
      </span>
      <span>
        <i className="normal" /> normal
      </span>
      <span>
        <i className="busy" /> mais cheio
      </span>
    </div>
  );
}

/** The whole profile at a glance: week, month and year, plus plain facts. */
export default function ProfileGlance({
  profile,
  openDays,
  facts = true,
}: {
  profile: DemandProfile;
  openDays: readonly number[];
  facts?: boolean;
}) {
  return (
    <div className="profile-glance">
      <div className="profile-glance-shapes">
        <figure>
          <figcaption>Semana</figcaption>
          <WeekShape levels={profile.weekdays} openDays={openDays} />
        </figure>
        <figure>
          <figcaption>Mês</figcaption>
          <MonthShape levels={profile.monthParts} />
        </figure>
        <figure className="wide">
          <figcaption>Ano</figcaption>
          <YearShape levels={profile.months} />
        </figure>
      </div>
      <ShapeLegend />
      {facts && (
        <ul className="profile-facts">
          {profileFacts(profile, openDays).map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
