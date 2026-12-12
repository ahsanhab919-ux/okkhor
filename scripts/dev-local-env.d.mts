export function parseStatusEnv(text: string): Record<string, string>;

export function commandShell(platform?: string): boolean;

export function missingLocalSupabaseEnv(
  existing: Record<string, string | undefined>,
  status: Record<string, string | undefined>,
): Record<string, string>;
