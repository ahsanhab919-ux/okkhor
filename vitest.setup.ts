import "@testing-library/jest-dom/vitest";

// A configured signing secret is now mandatory (audit L13). Tests use a fixed, obviously-test-only
// value; individual tests that assert the missing/short-secret behaviour stub their own value.
process.env.AUTH_JWT_SECRET ??= "okkhor-test-only-signing-secret-please-do-not-use";
