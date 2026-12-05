/** Isolate the management report from navigation and the employee publication. */
export async function printManagementReport(
  element: HTMLElement,
  start: string,
): Promise<void> {
  const frame = document.createElement("iframe");
  frame.title = "Impressão do relatório gerencial";
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;width:1100px;height:800px;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    throw new Error("Não foi possível preparar o relatório para impressão.");
  }
  const base = doc.createElement("base");
  base.href = document.baseURI;
  doc.head.appendChild(base);
  doc.title = `CLARA — Relatório gerencial — ${start}`;
  const pending: Promise<void>[] = [];
  for (const source of document.querySelectorAll(
    'style, link[rel="stylesheet"]',
  )) {
    const clone = source.cloneNode(true) as HTMLElement;
    if (clone.tagName === "LINK")
      pending.push(
        new Promise((resolve) => {
          clone.addEventListener("load", () => resolve(), { once: true });
          clone.addEventListener("error", () => resolve(), { once: true });
          window.setTimeout(resolve, 4000);
        }),
      );
    doc.head.appendChild(clone);
  }
  const reset = doc.createElement("style");
  reset.textContent =
    'html,body{margin:0!important;padding:0!important;background:#fff!important;min-height:0!important;} @page{size:A4 portrait;margin:12mm 12mm 16mm; @bottom-right{content:"CLARA · " counter(page);font:8pt Arial;color:#62665f;}}';
  doc.head.appendChild(reset);
  doc.body.appendChild(element.cloneNode(true));
  await Promise.all(pending);
  if (doc.fonts?.ready) await doc.fonts.ready;
  win.addEventListener("afterprint", () => frame.remove(), { once: true });
  win.focus();
  win.print();
  window.setTimeout(() => frame.remove(), 60_000);
}
