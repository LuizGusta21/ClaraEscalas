import { useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Image,
  Printer,
  Share2,
  ShieldCheck,
} from "lucide-react";
import type { AppData, Week } from "../domain/types";
import {
  authorizeWeek,
  publicationStatus,
  publishWeek,
  updateSettings,
} from "../domain";
import { isCoverageIssue } from "../domain/dayTurns";
import { getPublishedReport, savePublishedReport } from "../data/db";
import { ReportSheet } from "./report/ReportSheet";
import RevisionDiff from "./report/RevisionDiff";
import { reportText } from "./report/reportText";
import {
  createReportBlob,
  downloadBlob,
  downloadReport,
  printReport,
  reportFilename,
  shareReport,
} from "./report/export";
import { Badge, Dialog, Field, Notice, PageHeading } from "../components/ui";
import { fmt } from "../components/format";
export default function ReportView({
  data,
  week,
  onNavigate,
  onSave,
  notify,
}: {
  data: AppData;
  week: Week;
  onNavigate: (page: string) => void;
  onSave: (next: AppData, message: string) => Promise<void>;
  notify: (message: string) => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const [generatedAt] = useState(() => new Date().toISOString());
  const [selected, setSelected] = useState("current");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  // The message and the names live next to the image the team gets (2.14).
  const [note, setNote] = useState(data.settings.publicNote);
  const [nameStyle, setNameStyle] = useState(data.settings.nameStyle);
  const noteChanged =
    note !== data.settings.publicNote ||
    nameStyle !== data.settings.nameStyle;
  const publications = data.publications.filter(
    (p) => p.weekMonday === week.monday,
  );
  const latest = publications.at(-1);
  const historical =
    selected === "current"
      ? undefined
      : publications.find((p) => p.id === selected);
  const status = publicationStatus(data, week.monday);
  const isDraft = !historical && (!status.published || status.changed);
  const snapshot = historical?.snapshot ?? week;
  const publicationBlocked = snapshot.issues.some(
    (i) =>
      (i.severity === "error" && !i.authorized) || i.code === "holiday_pending",
  );
  // Only days below the minimum stand in the way (no pending holiday, no
  // other error): the manager may run the week like that, with a reason.
  const onlyShortDays =
    isDraft &&
    publicationBlocked &&
    !snapshot.issues.some((i) => i.code === "holiday_pending") &&
    snapshot.issues
      .filter((i) => i.severity === "error" && !i.authorized)
      .every((i) => isCoverageIssue(i));
  const [exception, setException] = useState("");
  const version = historical?.version ?? status.version;
  const timestamp =
    historical?.reportGeneratedAt ??
    historical?.publishedAt ??
    (!isDraft
      ? (latest?.reportGeneratedAt ?? latest?.publishedAt)
      : undefined) ??
    generatedAt;
  const filename = reportFilename(snapshot.monday, snapshot.model, version);
  const publication = historical ?? (!isDraft ? latest : undefined);
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    await action(async () => {
      const retained = publication
        ? await getPublishedReport(publication.id)
        : undefined;
      if (retained) downloadBlob(retained, filename);
      else await downloadReport(sheet.current!, filename);
      notify("Imagem PNG pronta para compartilhar.");
    });
  }
  async function publish() {
    await action(async () => {
      const next = publishWeek(data, week.monday, timestamp);
      const pub = next.publications
        .filter((p) => p.weekMonday === week.monday)
        .at(-1)!;
      const blob = await createReportBlob(sheet.current!);
      await onSave(
        next,
        `Versão ${pub.version} marcada como publicada pelo gestor.`,
      );
      try {
        await savePublishedReport(pub.id, blob);
      } catch {
        // Publication is already committed; retain image best-effort.
      }
      setConfirm(false);
    });
  }
  return (
    <>
      <button className="back-link" onClick={() => onNavigate("semana")}>
        <ArrowLeft size={16} /> Voltar para a semana
      </button>
      <PageHeading
        title={
          publicationBlocked ? "Revise antes de enviar" : "Relatório da equipe"
        }
        description="A imagem que a equipe recebe: dias, horários, quem trabalha e quem folga. Sem salários, custos ou observações privadas."
      />
      <div className="report-layout">
        <div className="report-preview-area">
          <div className="report-preview-label">
            <Image size={15} /> Prévia da imagem{" "}
            <Badge tone="violet">1080 px</Badge>
          </div>
          <ReportSheet
            ref={sheet}
            snapshot={snapshot}
            version={version}
            generatedAt={timestamp}
          />
        </div>
        <aside className="report-actions-panel">
          <div className="panel">
            <span className="eyebrow">Semana de {fmt(week.monday)}</span>
            <h2>Enviar para a equipe</h2>
            <p>
              Envie a imagem no grupo da equipe (ou baixe, imprima e salve em
              PDF). Depois, registre a publicação.
            </p>
            <Badge tone={isDraft ? "amber" : "green"}>
              {isDraft
                ? `Prévia da versão ${version}`
                : `Publicada · v${version}`}
            </Badge>
            <div className="report-buttons">
              <button
                className="button primary full"
                disabled={busy}
                onClick={download}
              >
                <Download size={18} />
                {busy ? "Preparando…" : "Baixar imagem PNG"}
              </button>
              <button
                className="button secondary full"
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    const retained = publication
                      ? await getPublishedReport(publication.id)
                      : undefined;
                    const result = await shareReport(
                      sheet.current!,
                      filename,
                      retained,
                    );
                    if (result === "downloaded")
                      notify("Compartilhamento indisponível: imagem baixada.");
                  })
                }
              >
                <Share2 size={17} /> Enviar no WhatsApp
              </button>
              <button
                className="button secondary full"
                disabled={busy}
                onClick={() => action(() => printReport(sheet.current!))}
              >
                <Printer size={17} /> Imprimir / Salvar PDF
              </button>
              <button
                className="text-button full"
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    await navigator.clipboard.writeText(
                      reportText(snapshot, version),
                    );
                    notify("Resumo copiado para colar no WhatsApp.");
                  })
                }
              >
                <Copy size={15} /> Copiar texto para o WhatsApp
              </button>
            </div>
            <div className="publish-section">
              <ShieldCheck size={22} />
              <h3>Já enviou para a equipe?</h3>
              <p>
                Este registro confirma sua ação. Não verifica entrega ou leitura
                no WhatsApp.
              </p>
              <button
                className="button secondary full"
                disabled={busy || !isDraft || publicationBlocked}
                onClick={() => setConfirm(true)}
              >
                <Check size={17} />
                {isDraft
                  ? version > 1
                    ? "Publicar revisão"
                    : "Marcar como publicada"
                  : "Publicação registrada"}
              </button>
              {onlyShortDays && (
                <div className="publish-exception">
                  <p>
                    Há dias abaixo do mínimo nesta semana. Se a equipe vai
                    trabalhar assim mesmo, registre o motivo para liberar a
                    publicação. A falta continua aparecendo, como exceção
                    autorizada.
                  </p>
                  <label className="field">
                    <span>Motivo (fica só no histórico da gestão)</span>
                    <textarea
                      value={exception}
                      maxLength={300}
                      placeholder="Ex.: contratação em andamento; ninguém disponível para chamar."
                      onChange={(event) => setException(event.target.value)}
                    />
                  </label>
                  <button
                    className="button secondary full"
                    disabled={busy || exception.trim().length < 5}
                    onClick={() =>
                      action(async () => {
                        await onSave(
                          authorizeWeek(data, week.monday, exception),
                          "Exceção registrada. Agora é possível marcar a semana como publicada.",
                        );
                        setException("");
                      })
                    }
                  >
                    Autorizar esta semana com menos gente
                  </button>
                </div>
              )}
            </div>
          </div>
          {error && <Notice tone="red">{error}</Notice>}
          {!historical && (
            <details className="panel report-note">
              <summary>Mensagem e nomes no relatório</summary>
              <Field label="Nomes">
                <select
                  value={nameStyle}
                  onChange={(event) =>
                    setNameStyle(event.target.value as "full" | "first")
                  }
                >
                  <option value="full">Nome completo</option>
                  <option value="first">Primeiro nome</option>
                </select>
              </Field>
              <Field
                label="Mensagem para a equipe"
                hint="Aparece na imagem, no PDF e no texto do WhatsApp. Numa semana já publicada, a mudança vira uma revisão."
              >
                <textarea
                  value={note}
                  maxLength={300}
                  onChange={(event) => setNote(event.target.value)}
                />
              </Field>
              <button
                type="button"
                className="button secondary full"
                disabled={busy || !noteChanged}
                onClick={() =>
                  action(() =>
                    onSave(
                      updateSettings(data, { publicNote: note, nameStyle }),
                      "Mensagem e nomes do relatório salvos.",
                    ),
                  )
                }
              >
                Salvar mensagem e nomes
              </button>
            </details>
          )}
          {isDraft && snapshot.issues.length > 0 && (
            <Notice>
              <strong>Confira os pontos de atenção</strong>
              <p>{snapshot.issues.map((i) => i.message).join(" ")}</p>
              <button
                className="text-button"
                onClick={() => onNavigate("semana")}
              >
                Revisar escala <ArrowLeft size={14} />
              </button>
            </Notice>
          )}
          {isDraft && latest && (
            <RevisionDiff
              before={latest.snapshot}
              after={snapshot}
              version={latest.version}
            />
          )}
          {publications.length > 0 && (
            <div className="panel">
              <h3>Versões preservadas</h3>
              <label className="field">
                <span>Visualizar versão</span>
                <select
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  <option value="current">
                    Escala atual{isDraft ? " · rascunho" : ""}
                  </option>
                  {publications.map((p) => (
                    <option key={p.id} value={p.id}>
                      v{p.version} ·{" "}
                      {new Date(p.publishedAt).toLocaleDateString("pt-BR")}
                    </option>
                  ))}
                </select>
              </label>
              <p className="footnote">
                Cada publicação conserva nomes, horários e decisões daquele
                momento.
              </p>
            </div>
          )}
          <span className="report-privacy">
            <ShieldCheck size={15} /> Observações privadas, salários e custos
            ficam fora da imagem, do PDF e do texto.
          </span>
        </aside>
      </div>
      {confirm && (
        <Dialog
          title={
            version > 1 ? "Publicar esta revisão?" : "Registrar a publicação?"
          }
          subtitle={`Semana de ${fmt(week.monday)} · versão ${version}`}
          onClose={() => setConfirm(false)}
        >
          <Notice tone="neutral">
            Confirme somente depois de compartilhar a escala com sua equipe.
            Esta versão será preservada e alterações futuras precisarão de uma
            revisão.
          </Notice>
          {error && <Notice tone="red">{error}</Notice>}
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setConfirm(false)}
            >
              Ainda não
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={publish}
            >
              <Check size={17} /> Sim, já compartilhei
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
