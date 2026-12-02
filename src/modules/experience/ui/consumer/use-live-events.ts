"use client";

import { useEffect, useRef } from "react";

/** §4.6 — the named SSE events the stream can deliver, one per `publisher` in the server. */
export const LIVE_EVENT_TYPES = ["watch-progress", "notification", "unread-count"] as const;
export type LiveEventType = (typeof LIVE_EVENT_TYPES)[number];

export type LiveEvent = {
  type: string;
  payload: unknown;
  occurredAt: string;
};

export const LIVE_EVENTS_ENDPOINT = "/api/stream/events";

/**
 * Subscribes the island to the authenticated SSE stream (§4.6). `EventSource` is cookie-authenticated
 * by the browser and reconnects on its own; the connection is torn down when the island unmounts or
 * `enabled` flips false. Frames are handed to `onEvent`; a malformed frame is ignored.
 */
export function useLiveEvents({
  enabled,
  onEvent,
}: {
  enabled: boolean;
  onEvent: (event: LiveEvent) => void;
}): void {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") {
      return;
    }

    const source = new EventSource(LIVE_EVENTS_ENDPOINT, { withCredentials: true });

    const handle = (event: MessageEvent<string>) => {
      try {
        handlerRef.current(JSON.parse(event.data) as LiveEvent);
      } catch {
        // Ignore a malformed frame rather than tearing down the stream.
      }
    };

    for (const type of LIVE_EVENT_TYPES) {
      source.addEventListener(type, handle as EventListener);
    }

    return () => {
      source.close();
    };
  }, [enabled]);
}
