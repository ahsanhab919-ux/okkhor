import { type NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  getEventSubscriber,
  type StreamEvent,
  userChannel,
} from "@/src/modules/platform/infrastructure/redis-pubsub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEARTBEAT_INTERVAL_MS = 25_000;

/**
 * §4.6 — the authenticated SSE stream. Each connection subscribes to the caller's own `user:{id}`
 * channel; the browser re-fetches authoritative state on reconnect, so the stream carries hints
 * rather than a replayable log.
 */
export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return authErrorResponse(new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401));
  }

  let userId: string;

  try {
    const session = await getSessionFromAccessToken(accessToken);
    userId = session.user.id;
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }

  const encoder = new TextEncoder();
  const channel = userChannel(userId);
  let cleanup: (() => Promise<void>) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The client disconnected mid-write; cancellation performs teardown.
        }
      };

      // An initial comment flushes the response headers so `EventSource` fires `open` promptly.
      write(": connected\n\n");

      const unsubscribe = await getEventSubscriber().subscribe(channel, (event: StreamEvent) => {
        write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      });

      const heartbeat = setInterval(() => {
        write(": heartbeat\n\n");
      }, HEARTBEAT_INTERVAL_MS);

      cleanup = async () => {
        clearInterval(heartbeat);
        await unsubscribe();
      };

      request.signal.addEventListener("abort", () => {
        void cleanup?.();
      });
    },
    async cancel() {
      await cleanup?.();
      cleanup = undefined;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
