/**
 * A tiny in-process metrics registry — a few counters and gauges, nothing more.
 *
 * The platform has no metrics backend: there is no Prometheus scrape, no StatsD sidecar. What it
 * does need is a handful of numbers that make background work legible — how many outbox events
 * published, how many dead-lettered, how many scheduler ticks ran. Those live here as a
 * process-local registry and are exposed as JSON by `GET /api/metrics` for the deploy smoke test
 * and an operator.
 *
 * The registry is deliberately not a metrics framework: no histograms, no exemplars, no background
 * flush, no cardinality guard. A counter only ever increases; a gauge is the last set value. State
 * is held on `globalThis` so it survives a module reload in development and is trivially reset
 * between tests.
 */

export type MetricLabels = Record<string, string>;

export type MetricSample = {
  name: string;
  labels: MetricLabels;
  value: number;
};

export type MetricKind = "counter" | "gauge";

type Entry = MetricSample & { kind: MetricKind };

type Registry = Map<string, Entry>;

declare global {
  var __okkhorMetrics: Registry | undefined;
}

function registry(): Registry {
  if (!globalThis.__okkhorMetrics) {
    globalThis.__okkhorMetrics = new Map();
  }

  return globalThis.__okkhorMetrics;
}

/** A stable series key: the name plus labels sorted, so `{a,b}` and `{b,a}` are one series. */
function seriesKey(name: string, labels: MetricLabels): string {
  const labelPart = Object.keys(labels)
    .sort()
    .map((key) => `${key}=${labels[key]}`)
    .join(",");

  return labelPart.length === 0 ? name : `${name}{${labelPart}}`;
}

function series(kind: MetricKind, name: string, labels: MetricLabels): Entry {
  const store = registry();
  const key = seriesKey(name, labels);
  const existing = store.get(key);

  if (existing) {
    return existing;
  }

  const created: Entry = { kind, name, labels, value: 0 };
  store.set(key, created);

  return created;
}

/** Adds to a counter series (default `by` is 1). Counters never decrease. */
export function incrementCounter(name: string, labels: MetricLabels = {}, by = 1): void {
  series("counter", name, labels).value += by;
}

/** Sets a gauge to its latest value — the last write wins. */
export function setGauge(name: string, value: number, labels: MetricLabels = {}): void {
  series("gauge", name, labels).value = value;
}

/** A stable, JSON-ready snapshot of every series, counters and gauges separated. */
export function renderMetrics(): { counters: MetricSample[]; gauges: MetricSample[] } {
  const counters: MetricSample[] = [];
  const gauges: MetricSample[] = [];

  for (const entry of registry().values()) {
    const sample: MetricSample = { name: entry.name, labels: entry.labels, value: entry.value };

    if (entry.kind === "counter") {
      counters.push(sample);
    } else {
      gauges.push(sample);
    }
  }

  const byName = (a: MetricSample, b: MetricSample) => a.name.localeCompare(b.name) || seriesKey(a.name, a.labels).localeCompare(seriesKey(b.name, b.labels));

  return { counters: counters.sort(byName), gauges: gauges.sort(byName) };
}

/** Clears every series. Test-only — nothing in production should call this. */
export function resetMetricsForTesting(): void {
  registry().clear();
}
