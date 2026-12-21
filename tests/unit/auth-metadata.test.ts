import { describe, expect, it, vi } from "vitest";

import { generateMetadata } from "@/app/(staff)/auth/page";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

describe("auth document title", () => {
  it("titles the sign-in surface Sign In", async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({}) });
    expect(metadata.title).toBe("Sign In | Okkhor");
  });

  it("titles the sign-up surface as creating an account", async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({ mode: "signup" }) });
    expect(metadata.title).toBe("Create your account | Okkhor");
  });
});
