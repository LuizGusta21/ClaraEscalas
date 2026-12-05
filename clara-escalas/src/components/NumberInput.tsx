import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "min" | "max"
> & {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
};

/**
 * Whole-number field that lets people clear it and type another number, as
 * they do on phones. While typing, the text stays as typed and only valid
 * numbers are passed on (rounded, within min and max); an empty field keeps the
 * last value and shows it again on leaving the field. Without this, clearing
 * "3" to type "4" turned into "1", then "14", then the team size.
 */
export default function NumberInput({
  value,
  min,
  max,
  onChange,
  onBlur,
  ...rest
}: Props) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text ?? String(value)}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        if (raw.trim() === "") return;
        const number = Math.round(Number(raw));
        if (!Number.isFinite(number)) return;
        if (number > max) {
          // More digits cannot bring it back: show the largest allowed.
          setText(String(max));
          if (max !== value) onChange(max);
          return;
        }
        // Below the minimum, wait for the next digit; leaving restores the value.
        if (number < min) return;
        if (number !== value) onChange(number);
      }}
      onBlur={(event) => {
        setText(null);
        onBlur?.(event);
      }}
    />
  );
}
