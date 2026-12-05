import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";

describe("auth navigation", () => {
  it("returns the fallback when next is missing", () => {
    expect(resolveSafeNextPath()).toBe("/home");
    expect(resolveSafeNextPath("")).toBe("/home");
  });

  it("keeps safe internal paths", () => {
    expect(resolveSafeNextPath("/scholar-verify")).toBe("/scholar-verify");
    expect(resolveSafeNextPath("/community?tab=latest")).toBe("/community?tab=latest");
  });

  it("rejects external and auth-loop destinations", () => {
    expect(resolveSafeNextPath("https://evil.example")).toBe("/home");
    expect(resolveSafeNextPath("//evil.example")).toBe("/home");
    expect(resolveSafeNextPath("/auth?next=/community")).toBe("/home");
  });

  it("refuses a next that points back into the verify screen", () => {
    expect(resolveSafeNextPath("/auth/verify?next=/settings")).toBe("/home");
  });
});
