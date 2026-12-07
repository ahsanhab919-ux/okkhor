import { pickCappedLevelIndex } from "@/src/modules/experience/ui/consumer/watch-player";

const LADDER = [{ height: 360 }, { height: 720 }, { height: 1080 }, { height: 2160 }];

describe("pickCappedLevelIndex", () => {
  it("returns the highest level at or below the cap", () => {
    expect(pickCappedLevelIndex(LADDER, 720)).toBe(1);
    expect(pickCappedLevelIndex(LADDER, 1080)).toBe(2);
  });

  it("never exceeds the top of the ladder", () => {
    expect(pickCappedLevelIndex(LADDER, 4320)).toBe(3);
  });

  it("falls back to the lowest level when nothing fits the cap", () => {
    expect(pickCappedLevelIndex([{ height: 1080 }, { height: 2160 }], 480)).toBe(0);
  });

  it("treats a missing cap or an empty ladder as 'no cap' (-1)", () => {
    expect(pickCappedLevelIndex(LADDER, undefined)).toBe(-1);
    expect(pickCappedLevelIndex([], 720)).toBe(-1);
  });
});
