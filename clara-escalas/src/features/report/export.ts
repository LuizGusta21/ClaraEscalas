import { downloadBlob } from "./download";

export { downloadBlob };

/** Export the same rendered sheet the manager reviewed, at a width of 1080 px. */
export async function createReportBlob(element: HTMLElement): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;
  const width = element.offsetWidth;
  if (!width || !element.offsetHeight) {
    throw new Error("Abra a prévia do relatório antes de gerar a imagem.");
  }
  // Loaded on first use: the image library is not needed to open the app.
  const { toBlob } = await import("html-to-image");
  const blob = await toBlob(element, {
    backgroundColor: "#ffffff",
    pixelRatio: 1080 / width,
    cacheBust: false,
    style: { margin: "0", borderRadius: "0", boxShadow: "none" },
  });
  if (!blob || blob.size < 100)
    throw new Error("Não foi possível gerar a imagem. Tente novamente.");
  return blob;
}

export async function downloadReport(
  element: HTMLElement,
  filename: string,
): Promise<Blob> {
  const blob = await createReportBlob(element);
  downloadBlob(blob, filename);
  return blob;
}

export async function shareReport(
  element: HTMLElement,
  filename: string,
  retained?: Blob,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = retained ?? (await createReportBlob(element));
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({
        files: [file],
        title: "Escala da semana · CLARA",
      });
      return "shared";
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError")
        return "cancelled";
      // A browser may expose Web Share but refuse file sharing. Download remains available.
    }
  }
  downloadBlob(blob, filename);
  return "downloaded";
}

export function reportFilename(
  monday: string,
  model: import("../../domain/types").Model,
  version: number,
): string {
  return `clara_escala_${monday}_modelo-${model}_v${String(version).padStart(2, "0")}.png`;
}

/** Print in an isolated document so navigation, dialogs, and off-screen content cannot add blank pages. */
export async function printReport(element: HTMLElement): Promise<void> {
  const frame = document.createElement("iframe");
  frame.title = "Impressão da escala";
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;width:800px;height:1100px;border:0;";
  document.body.appendChild(frame);
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow) {
    frame.remove();
    throw new Error(
      "Não foi possível preparar a impressão. Baixe a imagem ou tente em outro navegador.",
    );
  }
  const base = frameDocument.createElement("base");
  base.href = document.baseURI;
  frameDocument.head.appendChild(base);
  frameDocument.title = "CLARA — Escala da semana";
  const pendingStyles: Promise<void>[] = [];
  for (const source of document.querySelectorAll(
    'style, link[rel="stylesheet"]',
  )) {
    const clone = source.cloneNode(true) as HTMLElement;
    if (clone.tagName === "LINK") {
      pendingStyles.push(
        new Promise((resolve) => {
          clone.addEventListener("load", () => resolve(), { once: true });
          clone.addEventListener("error", () => resolve(), { once: true });
          window.setTimeout(resolve, 4000);
        }),
      );
    }
    frameDocument.head.appendChild(clone);
  }
  const reset = frameDocument.createElement("style");
  reset.textContent =
    "html,body{margin:0!important;padding:0!important;background:#fff!important;min-height:0!important;} .report-sheet{box-shadow:none!important;}";
  frameDocument.head.appendChild(reset);
  frameDocument.body.appendChild(element.cloneNode(true));
  await Promise.all(pendingStyles);
  if (frameDocument.fonts?.ready) await frameDocument.fonts.ready;
  frameWindow.addEventListener("afterprint", () => frame.remove(), {
    once: true,
  });
  frameWindow.focus();
  frameWindow.print();
  window.setTimeout(() => frame.remove(), 60_000);
}
