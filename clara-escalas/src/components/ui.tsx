import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import type { Employee, Issue } from "../domain/types";

/**
 * The mark is a desk calendar page: a week of seven days, one of them a rest
 * day (lighter) and Sunday in calendar red, as on Brazilian wall calendars.
 */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="48" height="48" rx="12" fill="#1f5f4f" />
      <rect x="8" y="12" width="32" height="27" rx="5" fill="#fffdf6" />
      <rect x="15" y="8" width="4" height="8" rx="2" fill="#fffdf6" />
      <rect x="29" y="8" width="4" height="8" rx="2" fill="#fffdf6" />
      {[0, 1, 2, 3, 4, 5, 6].map((day) => (
        <rect
          key={day}
          x={11.2 + day * 3.75}
          y="19.5"
          width="2.6"
          height="14"
          rx="1.3"
          fill={day === 6 ? "#c8432f" : day === 2 ? "#b9d3c7" : "#1f5f4f"}
        />
      ))}
    </svg>
  );
}
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <BrandMark size={compact ? 28 : 34} />
      <span>
        clara<span className="brand-period">.</span>
        {!compact && <small>escala da equipe</small>}
      </span>
    </div>
  );
}
export function Avatar({
  employee,
  small = false,
}: {
  employee: Employee;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`avatar color-${employee.position % 5} ${small ? "small" : ""}`}
    >
      {employee.name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}
export function Person({
  employee,
  rest = false,
}: {
  employee: Employee;
  rest?: boolean;
}) {
  return (
    <span
      className={`person ${rest ? "rest-person" : ""}`}
      title={employee.name}
    >
      <Avatar employee={employee} small />
      {employee.name}
    </span>
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Notice({
  children,
  tone = "amber",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <div className={`notice ${tone}`}>
      <AlertTriangle size={19} />
      <div>{children}</div>
    </div>
  );
}
export function Issues({ issues }: { issues: Issue[] }) {
  return issues.length ? (
    <div className="issue-list">
      {issues.map((issue, i) => (
        <Notice
          key={`${issue.code}-${i}`}
          tone={issue.severity === "error" ? "red" : "amber"}
        >
          {issue.message}
          {issue.authorized && <strong> · Exceção autorizada</strong>}
        </Notice>
      ))}
    </div>
  ) : (
    <div className="success-line">
      <Check size={16} /> Cobertura preservada. Nenhum conflito encontrado.
    </div>
  );
}
export function Dialog({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`dialog ${wide ? "wide" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-head">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          className="icon-button"
          aria-label="Fechar janela"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
