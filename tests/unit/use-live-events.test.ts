import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LIVE_EVENTS_ENDPOINT,
  type LiveEvent,
  useLiveEvents,
} from "@/src/modules/experience/ui/consumer/use-live-events";

/** A minimal `EventSource` stand-in so the hook is exercised without a real connection. */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly listeners = new Map<string, Set<(event: MessageEvent<string>) => void>>();
  closed = false;

  constructor(
    readonly url: string,
    readonly init?: EventSourceInit,
  ) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: EventListener) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener as (event: MessageEvent<string>) => void);
    this.listeners.set(type, set);
  }

  emit(type: string, payload: unknown) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(new MessageEvent(type, { data: JSON.stringify(payload) }));
    }
  }

  close() {
    this.closed = true;
  }
}

/*
 * §4.6 — the shell subscribes to the authenticated SSE stream instead of polling the unread badge.
 * The hook owns the `EventSource` lifecycle; the transport is stubbed here so the contract is exact.
 */
describe("useLiveEvents", () => {
  afterEach(() => {
    FakeEventSource.instances = [];
    vi.unstubAllGlobals();
  });

  it("opens the stream and forwards named events to the handler", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const received: LiveEvent[] = [];

    renderHook(() => useLiveEvents({ enabled: true, onEvent: (event) => received.push(event) }));

    const source = FakeEventSource.instances[0];
    expect(source.url).toBe(LIVE_EVENTS_ENDPOINT);

    source.emit("unread-count", {
      type: "unread-count",
      payload: { unread: 4 },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([
      { type: "unread-count", payload: { unread: 4 }, occurredAt: "2026-12-02T00:00:00.000Z" },
    ]);
  });

  it("does not open a stream when disabled", () => {
    vi.stubGlobal("EventSource", FakeEventSource);

    renderHook(() => useLiveEvents({ enabled: false, onEvent: () => {} }));

    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it("closes the stream on unmount", () => {
    vi.stubGlobal("EventSource", FakeEventSource);

    const { unmount } = renderHook(() =>
      useLiveEvents({ enabled: true, onEvent: () => {} }),
    );

    const source = FakeEventSource.instances[0];
    expect(source.closed).toBe(false);

    unmount();

    expect(source.closed).toBe(true);
  });

  it("ignores a malformed frame instead of tearing down the stream", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const received: LiveEvent[] = [];

    renderHook(() => useLiveEvents({ enabled: true, onEvent: (event) => received.push(event) }));

    const source = FakeEventSource.instances[0];

    for (const listener of source.listeners.get("unread-count") ?? []) {
      listener(new MessageEvent("unread-count", { data: "not-json" }));
    }

    expect(received).toEqual([]);
  });
});
