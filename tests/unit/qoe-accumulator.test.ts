import { describe, expect, it } from "vitest";

import { createQoeAccumulator } from "@/src/modules/experience/ui/consumer/qoe-accumulator";

describe("createQoeAccumulator", () => {
  it("measures startup latency from the play intent to the first playing", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(1_000);
    accumulator.playing(2_600);

    expect(accumulator.snapshot("hls").startupMs).toBe(1_600);
  });

  it("sums played seconds from forward ticks and never counts a seek", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(0);
    accumulator.playing(0);
    accumulator.timeUpdate(0.5);
    accumulator.timeUpdate(1);
    accumulator.timeUpdate(60);
    accumulator.timeUpdate(60.5);

    expect(accumulator.snapshot("hls").playedSeconds).toBeCloseTo(1.5, 10);
  });

  it("counts a rebuffer and the seconds it lasted", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(0);
    accumulator.playing(0);
    accumulator.waiting(1_000);
    accumulator.playing(3_500);

    const snapshot = accumulator.snapshot("hls");
    expect(snapshot.rebufferCount).toBe(1);
    expect(snapshot.rebufferSeconds).toBeCloseTo(2.5, 10);
  });

  it("tracks delivered bytes, rendition switches, failures, and completion", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(0);
    accumulator.playing(0);
    accumulator.bytes(1_024);
    accumulator.bytes(2_048);
    accumulator.rendition(720);
    accumulator.rendition(720);
    accumulator.rendition(1_080);
    accumulator.failure();
    accumulator.ended();

    const snapshot = accumulator.snapshot("stream");
    expect(snapshot.lane).toBe("stream");
    expect(snapshot.deliveredBytes).toBe(3_072);
    expect(snapshot.renditionHeight).toBe(1_080);
    expect(snapshot.renditionSwitches).toBe(1);
    expect(snapshot.failures).toBe(1);
    expect(snapshot.completed).toBe(true);
  });
});
