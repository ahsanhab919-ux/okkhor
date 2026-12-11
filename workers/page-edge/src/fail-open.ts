export type EdgeFallbackContext = {
  /** The request pathname. Never logged as-is: ids live in the path, so only the route family is recorded. */
  pathname: string;
  lane: string;
};

export type ArtifactDelivery = {
  response: Response;
  status: "HIT" | "MISS";
};

export type EdgeDeliveryResult =
  | { kind: "edge"; response: Response; status: "HIT" | "MISS" }
  | { kind: "origin"; response: Response };

export function responseWithHeader(response: Response, name: string, value: string): Response {
  const headers = new Headers(response.headers);
  headers.set(name, value);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * The locale and section prefix of a path — `/en/content/brief-1` becomes `/en/content`. The
 * remainder is dropped because detail paths carry content and member ids.
 */
function routeFamily(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  return `/${segments.slice(0, 2).join("/")}`;
}

/** The error's class name: a stable label that, unlike the message, cannot echo request data. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

export function logEdgeFailure(context: EdgeFallbackContext, operation: string, error: unknown): void {
  console.error(`[page-edge] ${operation}`, {
    route: routeFamily(context.pathname),
    lane: context.lane,
    error: errorName(error),
  });
}

/**
 * Keep the origin as the availability fallback when an edge cache or artifact operation fails.
 * The origin callback runs outside the try block, so its errors are not hidden or retried.
 */
export async function serveWithOriginFallback(
  context: EdgeFallbackContext,
  serveArtifact: () => Promise<ArtifactDelivery | undefined>,
  fetchOrigin: () => Promise<Response>,
): Promise<EdgeDeliveryResult> {
  try {
    const artifact = await serveArtifact();
    if (artifact) return { kind: "edge", ...artifact };
  } catch (error) {
    logEdgeFailure(context, "Artifact delivery failed; falling back to origin.", error);
  }

  return { kind: "origin", response: await fetchOrigin() };
}
