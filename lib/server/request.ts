/**
 * Parses a request body as a JSON object. Returns null when the body is not
 * valid JSON or is not a plain object (arrays, scalars, and null are rejected),
 * so callers can answer 400 instead of crashing with a 500.
 */
export async function parseJsonObjectBody<T extends object>(request: Request): Promise<T | null> {
  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
    return body as T;
  } catch {
    return null;
  }
}