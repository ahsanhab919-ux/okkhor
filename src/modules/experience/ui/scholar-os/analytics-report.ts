/**
 * The Analytics screen's CSV export — the okhor-new `downloadAnalyticsReportCsv` helper, reduced to
 * the one export the screen uses. It has no React dependency so the screen island stays concerned
 * with rendering. The CSV's structural column labels stay in English on purpose: they are a
 * machine-readable interchange header, while every localized value (KPI names, the range label) is
 * already resolved by the caller (see `docs/architecture/scholar-os-analytics-slice.md` §4.1).
 */

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  const safe = FORMULA_TRIGGER.test(raw) ? `'${raw}` : raw;

  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function buildCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(","));

  return [headerLine, ...bodyLines].join("\r\n");
}

function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
}

/** Builds and downloads the Analytics report as a CSV, naming the file after the active range. */
export function downloadAnalyticsReportCsv(params: {
  rangeLabel: string;
  kpis: { label: string; value: string; delta: string }[];
  series: { label: string; viewsLabel: string; compLabel: string }[];
  cohorts: { cohort: string; users: string; w1: number; w2: number; w3: number; w4: number }[];
}): void {
  const rows: (string | number)[][] = [["SECTION", "METRIC / PERIOD", "PRIMARY VALUE", "SECONDARY / DELTA", "EXTRA"]];

  for (const kpi of params.kpis) {
    rows.push(["KPI", kpi.label, kpi.value, kpi.delta, params.rangeLabel]);
  }

  for (const point of params.series) {
    rows.push(["ENGAGEMENT", point.label, point.viewsLabel, point.compLabel, "Views / Completions"]);
  }

  for (const cohort of params.cohorts) {
    rows.push([
      "RETENTION COHORT",
      cohort.cohort,
      `${cohort.users} scholars`,
      `W1:${cohort.w1}% W2:${cohort.w2}% W3:${cohort.w3}% W4:${cohort.w4}%`,
      "4-Week Retention",
    ]);
  }

  const csv = buildCsv(rows[0].map(String), rows.slice(1));
  const dateStamp = new Date().toISOString().slice(0, 10);

  downloadFile(
    `okkhor-analytics-${slugify(params.rangeLabel)}-${dateStamp}.csv`,
    csv,
    "text/csv;charset=utf-8",
  );
}
