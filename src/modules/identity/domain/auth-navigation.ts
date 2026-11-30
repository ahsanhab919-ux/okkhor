export function resolveSafeNextPath(nextPath?: string | null, fallback = "/community") {
  const candidate = nextPath?.trim();

  if (!candidate) {
    return fallback;
  }

  if (
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.startsWith("/auth") ||
    candidate.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(candidate)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(candidate, "https://okkhor.local");

    if (parsed.origin !== "https://okkhor.local" || parsed.pathname.startsWith("/auth")) {
      return fallback;
    }
  } catch {
    return fallback;
  }

  return candidate;
}
