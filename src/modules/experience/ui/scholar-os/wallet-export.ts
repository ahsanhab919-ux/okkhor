import type { ScholarOsLedgerRow } from "./types";

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

function sanitizeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw == null ? "" : String(raw);
  const safe = FORMULA_TRIGGER.test(str) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');

  return `"${escaped}"`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** Downloads the settlement ledger as a spreadsheet-formula-safe CSV file. */
export function downloadWalletLedgerCsv(rows: readonly ScholarOsLedgerRow[], viewerName: string) {
  const header = ["ID", "Label", "Source", "Status", "Amount (BDT)", "Recorded At"];
  const lines = [
    header.map(sanitizeCsvCell).join(","),
    ...rows.map((row) =>
      [row.id, row.label, row.source, row.status, row.amount, row.recordedAt]
        .map(sanitizeCsvCell)
        .join(","),
    ),
  ];
  const slug = viewerName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "scholar";

  triggerDownload(`okkhor-wallet-ledger-${slug}.csv`, lines.join("\n"), "text/csv;charset=utf-8");
}

/** Downloads an HTML-escaped printable settlement statement. */
export function downloadWalletStatementHtml(input: {
  viewerName: string;
  availableBdt: number;
  pendingBdt: number;
  totalBdt: number;
  rows: readonly ScholarOsLedgerRow[];
}) {
  const tableRows = input.rows
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.recordedAt.slice(0, 10))}</td>
        <td>${escapeHtml(row.label)}</td>
        <td>${escapeHtml(row.source)}</td>
        <td>${escapeHtml(row.status)}</td>
        <td style="text-align:right">৳${row.amount.toLocaleString("en-US")}</td>
      </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Okkhor Settlement Statement</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 820px; margin: 40px auto; padding: 0 24px; }
  h1 { font-size: 22px; margin-bottom: 4px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 24px; }
  .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 24px; }
  .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 16px; }
  .card span { display: block; font-size: 11px; text-transform: uppercase; color: #64748b; }
  .card strong { font-size: 20px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 10px 8px; text-align: left; }
  th { color: #475569; font-size: 11px; text-transform: uppercase; }
</style>
</head>
<body>
  <h1>Okkhor Scholar OS — Settlement Statement</h1>
  <div class="meta">Account: ${escapeHtml(input.viewerName)} · Generated: ${escapeHtml(new Date().toISOString().slice(0, 10))}</div>
  <div class="summary">
    <div class="card"><span>Settled Available</span><strong>৳${input.availableBdt.toLocaleString("en-US")}</strong></div>
    <div class="card"><span>Pending Clearance</span><strong>৳${input.pendingBdt.toLocaleString("en-US")}</strong></div>
    <div class="card"><span>Total Ledger Volume</span><strong>৳${input.totalBdt.toLocaleString("en-US")}</strong></div>
  </div>
  <table>
    <thead><tr><th>Date</th><th>Description</th><th>Source</th><th>Status</th><th style="text-align:right">Amount</th></tr></thead>
    <tbody>${tableRows || '<tr><td colspan="5">No settlement entries recorded.</td></tr>'}</tbody>
  </table>
</body>
</html>`;

  triggerDownload("okkhor-settlement-statement.html", html, "text/html;charset=utf-8");
}
