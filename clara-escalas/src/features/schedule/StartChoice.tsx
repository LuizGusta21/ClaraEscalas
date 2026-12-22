import { useState } from "react";
import {
  addDays,
  isCivilDate,
  mondayOf,
  todayCivil,
  weeksBetween,
} from "../../domain/dates";
import { fmt } from "../../components/format";
import { Choices } from "./controls";
import "./schedule.css";

const LAST_MONDAY = "2099-12-28";

/** The Monday a schedule starts: the next ones in chips, any other by date. */
export default function StartChoice({
  label,
  dateLabel,
  first,
  value,
  onChange,
}: {
  label: string;
  dateLabel: string;
  /** First Monday that may be chosen. */
  first: string;
  value: string;
  onChange: (monday: string) => void;
}) {
  const [other, setOther] = useState(false);
  const thisWeek = mondayOf(todayCivil());
  const mondays = [0, 7, 14].map((days) => addDays(first, days));
  const custom = other || !mondays.includes(value);
  const nameOf = (monday: string) => {
    const weeks = weeksBetween(thisWeek, monday);
    return weeks === 0
      ? "Esta semana"
      : weeks === 1
        ? "Semana que vem"
        : `Daqui a ${weeks} semanas`;
  };
  return (
    <>
      <Choices
        label={label}
        value={custom ? "other" : value}
        options={[
          ...mondays.map((monday) => ({
            value: monday,
            label: nameOf(monday),
            hint: `segunda, ${fmt(monday)}`,
          })),
          { value: "other", label: "Outra data" },
        ]}
        onChange={(next) => {
          setOther(next === "other");
          if (next !== "other") onChange(next);
        }}
      />
      {custom && (
        <label className="field sb-date">
          <span>{dateLabel}</span>
          <input
            type="date"
            step={7}
            min={first}
            max={LAST_MONDAY}
            value={value}
            onChange={(event) => {
              const { value: date } = event.target;
              if (!isCivilDate(date)) return;
              const monday = mondayOf(date);
              if (monday >= first && monday <= LAST_MONDAY) onChange(monday);
            }}
          />
          <small>
            A escala muda sempre numa segunda-feira: se você escolher outro dia,
            vale a segunda daquela semana.
          </small>
        </label>
      )}
    </>
  );
}
