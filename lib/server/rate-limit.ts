const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 60;
const MAX_IDENTIFIERS = 10_000;

type AttemptWindow = { count: number; expiresAt: number };
const attemptRuntime = globalThis as typeof globalThis & { iskraCodeAttempts?: Map<string, AttemptWindow> };

/**
 * Fixed-window rate limiter for access-code attempts.
 *
 * Trust assumption: callers must pass a client identifier that a trusted
 * reverse proxy sets (e.g. Vercel sets `x-real-ip` / `x-forwarded-for`).
 * On self-hosted deployments without a proxy that overwrites these headers,
 * clients can spoof them and reset their own bucket — see README.
 *
 * The window for an identifier resets once it expires. Entries are only
 * removed when the map reaches MAX_IDENTIFIERS (oldest inserted first, which
 * is also oldest-expiring since every window is created at insert time), so
 * distributed attempts cannot grow memory without bound.
 */
export function allowCodeAttempt(identifier: string, now = Date.now()): boolean {
  const attempts = attemptRuntime.iskraCodeAttempts ??= new Map();
  const current = attempts.get(identifier);
  if (!current || current.expiresAt <= now) {
    if (!current && attempts.size >= MAX_IDENTIFIERS) {
      let overflow = attempts.size - MAX_IDENTIFIERS + 1;
      for (const key of attempts.keys()) {
        if (overflow <= 0) break;
        attempts.delete(key);
        overflow -= 1;
      }
    }
    attempts.set(identifier, { count: 1, expiresAt: now + WINDOW_MS });
    return true;
  }
  if (current.count >= MAX_ATTEMPTS) return false;
  current.count += 1;
  return true;
}

export const RATE_LIMIT_WINDOW_MS = WINDOW_MS;
export const RATE_LIMIT_MAX_ATTEMPTS = MAX_ATTEMPTS;
export const RATE_LIMIT_MAX_IDENTIFIERS = MAX_IDENTIFIERS;