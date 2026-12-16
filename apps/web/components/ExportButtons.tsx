"use client";

type Props = {
  /** Omit to render a PDF-only export (Analytics has no tabular view). */
  onCsv?: () => void;
  onPdf: () => void;
  disabled?: boolean;
  /** Shown in the CSV button's tooltip, e.g. "412 rows as shown". */
  csvTitle?: string;
  pdfTitle?: string;
};

const BTN =
  "px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider rounded " +
  "text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-40 " +
  "disabled:cursor-not-allowed transition";

export function ExportButtons({
  onCsv,
  onPdf,
  disabled = false,
  csvTitle = "Download the current view as CSV",
  pdfTitle = "Open the print dialog — pick “Save as PDF” as the destination",
}: Props) {
  return (
    <div className="print-hide inline-flex items-center gap-1 rounded-md bg-slate-900 p-0.5 ring-1 ring-slate-800">
      <span className="pl-2 pr-1 text-[10px] uppercase tracking-wider text-slate-600">
        Export
      </span>
      {onCsv && (
        <button onClick={onCsv} disabled={disabled} title={csvTitle} className={BTN}>
          CSV
        </button>
      )}
      <button onClick={onPdf} disabled={disabled} title={pdfTitle} className={BTN}>
        PDF
      </button>
    </div>
  );
}
