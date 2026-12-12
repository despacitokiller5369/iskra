import { describe, expect, it } from "vitest";
import { allowCodeAttempt, RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_MAX_IDENTIFIERS, RATE_LIMIT_WINDOW_MS } from "@/lib/server/rate-limit";

describe("access-code rate limiter", () => {
  it("allows attempts up to the limit and blocks beyond it", () => {
    const now = 1_000_000;
    for (let attempt = 0; attempt < RATE_LIMIT_MAX_ATTEMPTS; attempt += 1) {
      expect(allowCodeAttempt("limit-test", now)).toBe(true);
    }
    expect(allowCodeAttempt("limit-test", now)).toBe(false);
  });

  it("resets the window once it expires", () => {
    const now = 2_000_000;
    for (let attempt = 0; attempt < RATE_LIMIT_MAX_ATTEMPTS; attempt += 1) allowCodeAttempt("expiry-test", now);
    expect(allowCodeAttempt("expiry-test", now)).toBe(false);
    expect(allowCodeAttempt("expiry-test", now + RATE_LIMIT_WINDOW_MS)).toBe(true);
  });

  it("tracks identifiers independently", () => {
    const now = 3_000_000;
    for (let attempt = 0; attempt < RATE_LIMIT_MAX_ATTEMPTS; attempt += 1) allowCodeAttempt("blocked-a", now);
    expect(allowCodeAttempt("blocked-a", now)).toBe(false);
    expect(allowCodeAttempt("fresh-b", now)).toBe(true);
  });

  it("evicts the oldest entries when the map reaches its cap", () => {
    // Start from a clean slate so the case does not depend on other cases' entries.
    delete (globalThis as { iskraCodeAttempts?: Map<string, unknown> }).iskraCodeAttempts;
    const now = 4_000_000;
    for (let index = 0; index < RATE_LIMIT_MAX_IDENTIFIERS; index += 1) allowCodeAttempt(`cap-${index}`, now);
    for (let attempt = 1; attempt < RATE_LIMIT_MAX_ATTEMPTS; attempt += 1) allowCodeAttempt("cap-0", now);
    expect(allowCodeAttempt("cap-0", now)).toBe(false);
    // A new identifier pushes the map past the cap and evicts the oldest entry.
    allowCodeAttempt("cap-new", now);
    // cap-0 was evicted, so it receives a fresh window.
    expect(allowCodeAttempt("cap-0", now)).toBe(true);
  });
});