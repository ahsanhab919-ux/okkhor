export function parseStatusEnv(text: string): Record<string, string>;

export function commandShell(platform?: string): boolean;

export function effectiveMigrationUrl(
  processEnv: Record<string, string | undefined>,
  fileEnv: Record<string, string | undefined>,
): string;

export function localMigrationHost(url: string): string | null;

export function missingLocalSupabaseEnv(
  existing: Record<string, string | undefined>,
  status: Record<string, string | undefined>,
): Record<string, string>;
