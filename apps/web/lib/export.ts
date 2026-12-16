/** CSV download + print-to-PDF helpers shared by the Discover and Analytics tabs.
 *
 *  PDF goes through the browser's own print dialog ("Save as PDF") rather than a
 *  JS PDF library: the SVG charts stay vector-sharp and we add no dependency.
 *  `@media print` rules in globals.css do the layout work — elements marked
 *  `print-hide` drop out, `print-flow` containers stop clipping their scroll
 *  area, `print-block` keeps a widget from being split across pages. */

export type CsvColumn<T> = {
  header: string;
  value: (row: T) => string | number | null | undefined;
};

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  // Quote when the value could otherwise break the row apart.
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Timestamp suffix for export filenames, e.g. "2026-09-21_1432". */
export function exportStamp(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` +
    `_${p(d.getHours())}${p(d.getMinutes())}`
  );
}

export function downloadCsv<T>(
  filename: string,
  columns: CsvColumn<T>[],
  rows: T[],
): void {
  const lines = [columns.map((c) => csvCell(c.header)).join(",")];
  for (const row of rows) {
    lines.push(columns.map((c) => csvCell(c.value(row))).join(","));
  }
  // Leading BOM so Excel reads €, č/š/ž as UTF-8 instead of mojibake.
  const blob = new Blob(["﻿" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke on the next tick — Safari needs the URL alive during the click.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Open the print dialog. `title` becomes the suggested PDF filename in
 *  Chrome/Edge, which derive it from document.title. */
export function printToPdf(title?: string): void {
  if (!title) {
    window.print();
    return;
  }
  const prev = document.title;
  document.title = title;
  const restore = () => {
    document.title = prev;
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  window.print();
  // Firefox fires afterprint reliably; this is the belt-and-braces path for
  // browsers that resolve print() synchronously without the event.
  setTimeout(restore, 1000);
}
