/**
 * The structured logger — one JSON object per line on stdout/stderr.
 *
 * The codebase historically logs with ad-hoc `console.*` string interpolation, which forces every
 * operator to parse prose and cannot be filtered. Background work (the scheduler, the outbox relay)
 * and the health probe emit their events through this helper instead, so a log line is a machine
 * record: a stable `level`, a `scope`, a `message`, and named fields.
 *
 * It is deliberately tiny — no transports, no sampling, no dependency. The output format is
 * `console`-native JSON so any collector can read it; a level filter (`LOG_LEVEL`) keeps `debug`
 * out of production without a code change. It owns formatting only: it never decides *what* to log.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

/** Ordered so a configured level suppresses everything below it. */
const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/** Structured context attached to a line. Values are JSON-serialised, never interpolated. */
export type LogFields = Record<string, unknown>;

export type Logger = {
  debug: (message: string, fields?: LogFields) => void;
  info: (message: string, fields?: LogFields) => void;
  warn: (message: string, fields?: LogFields) => void;
  error: (message: string, fields?: LogFields, error?: unknown) => void;
  /** A logger sharing this configuration with a more specific scope (`outbox.relay` → `…:claim`). */
  child: (scope: string) => Logger;
};

function configuredLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL?.trim().toLowerCase();

  return raw === "debug" || raw === "info" || raw === "warn" || raw === "error" ? raw : "info";
}

/** Serialises an `Error` (or anything thrown) into JSON-safe fields. */
function serializeError(error: unknown): LogFields {
  if (error instanceof Error) {
    return { errorName: error.name, errorMessage: error.message, stack: error.stack };
  }

  return { errorMessage: String(error) };
}

/** One-line JSON record. Never throws: a circular field degrades to the message alone. */
function emit(level: LogLevel, scope: string, message: string, fields: LogFields, error?: unknown): void {
  const record: LogFields = {
    time: new Date().toISOString(),
    level,
    scope,
    message,
    ...fields,
    ...(error === undefined ? {} : serializeError(error)),
  };

  const line = (() => {
    try {
      return JSON.stringify(record);
    } catch {
      return JSON.stringify({ time: record.time, level, scope, message: "[unserialisable log fields]" });
    }
  })();

  if (level === "error") {
    console.error(line);
    return;
  }

  if (level === "warn") {
    console.warn(line);
    return;
  }

  console.info(line);
}

/**
 * Creates a logger bound to a `scope`. The threshold is read once at creation from `LOG_LEVEL`
 * (default `info`), so `debug` lines are not even constructed in production.
 */
export function createLogger(scope: string): Logger {
  const threshold = LEVEL_WEIGHT[configuredLevel()];

  const log = (level: LogLevel, message: string, fields: LogFields = {}, error?: unknown): void => {
    if (LEVEL_WEIGHT[level] < threshold) {
      return;
    }

    emit(level, scope, message, fields, error);
  };

  return {
    debug: (message, fields) => log("debug", message, fields),
    info: (message, fields) => log("info", message, fields),
    warn: (message, fields) => log("warn", message, fields),
    error: (message, fields, error) => log("error", message, fields, error),
    child: (childScope) => createLogger(`${scope}:${childScope}`),
  };
}
