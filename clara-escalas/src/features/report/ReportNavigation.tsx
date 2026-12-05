import { ChartNoAxesCombined, FileImage } from "lucide-react";

export default function ReportNavigation({
  current,
  onNavigate,
}: {
  current: string;
  onNavigate: (page: string) => void;
}) {
  return (
    <nav className="report-destinations" aria-label="Tipo de relatório">
      <button
        className={current === "gestao" ? "active" : ""}
        aria-current={current === "gestao" ? "page" : undefined}
        onClick={() => onNavigate("gestao")}
      >
        <ChartNoAxesCombined size={19} />
        <span>
          <strong>Para sua gestão</strong>
          <small>Cobertura, horas e equilíbrio</small>
        </span>
      </button>
      <button
        className={current === "relatorio" ? "active" : ""}
        aria-current={current === "relatorio" ? "page" : undefined}
        onClick={() => onNavigate("relatorio")}
      >
        <FileImage size={19} />
        <span>
          <strong>Para a equipe</strong>
          <small>Escala pronta para compartilhar</small>
        </span>
      </button>
    </nav>
  );
}
