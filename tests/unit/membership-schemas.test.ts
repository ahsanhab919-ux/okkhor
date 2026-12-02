import { checkoutSchema, providerEventSchema } from "@/src/modules/membership/domain/membership-schemas";

describe("membership schemas", () => {
  it("rejects a checkout with an empty plan code", () => {
    const result = checkoutSchema.safeParse({ planCode: "   " });
    expect(result.success).toBe(false);
  });

  it("accepts a checkout with a plan code and an optional next path", () => {
    const result = checkoutSchema.parse({ planCode: "annual", next: "/archive/abc" });
    expect(result).toEqual({ planCode: "annual", next: "/archive/abc" });
  });

  it("requires a positive integer amount on a provider event", () => {
    const result = providerEventSchema.safeParse({
      providerReference: "ref-1",
      status: "confirmed",
      amountMinor: 0,
      currency: "BDT",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a well-formed confirmed provider event", () => {
    const result = providerEventSchema.parse({
      providerReference: "ref-1",
      status: "confirmed",
      amountMinor: 249900,
      currency: "BDT",
    });
    expect(result.status).toBe("confirmed");
  });
});
