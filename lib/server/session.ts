import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

const cookieName = "iskra_session";
type Session = { role: "pedagogue"; mode: "demo" } | { role: "pupil"; mode: "demo" | "supabase"; pupilId: string; classId: string };
type AttemptWindow = { count: number; expiresAt: number };
const attemptRuntime = globalThis as typeof globalThis & { iskraCodeAttempts?: Map<string, AttemptWindow> };

function getSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set in production.");
  return "local-iskra-demo-secret-please-change";
}

export function allowCodeAttempt(identifier: string, now = Date.now()): boolean {
  const attempts = attemptRuntime.iskraCodeAttempts ??= new Map();
  const current = attempts.get(identifier);
  if (!current || current.expiresAt <= now) {
    attempts.set(identifier, { count: 1, expiresAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (current.count >= 60) return false;
  current.count += 1;
  return true;
}

function signature(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

export function makeSessionToken(session: Session): string {
  const value = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${value}.${signature(value)}`;
}

export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const [value, suppliedSignature] = token.split(".");
  if (!value || !suppliedSignature) return null;
  const expectedSignature = signature(value);
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Session;
  } catch {
    return null;
  }
}

export async function setSession(session: Session): Promise<void> {
  (await cookies()).set(cookieName, makeSessionToken(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(cookieName);
}

export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function getAuthenticatedPedagogue(): Promise<string | null> {
  if (!supabaseConfigured()) return null;
  const cookieStore = await cookies();
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => {
        for (const { name, value, options } of values) cookieStore.set(name, value, options);
      },
    },
  });
  const { data: { user } } = await client.auth.getUser();
  return user?.id ?? null;
}

export async function requirePedagogue(): Promise<{ demo: boolean; userId?: string } | null> {
  const session = await readSession();
  if (session?.role === "pupil") return null;
  if (session?.role === "pedagogue" && session.mode === "demo" && process.env.DEMO_MODE !== "false") return { demo: true };
  const userId = await getAuthenticatedPedagogue();
  return userId ? { demo: false, userId } : null;
}

export async function requirePupil(): Promise<Extract<Session, { role: "pupil" }> | null> {
  const session = await readSession();
  return session?.role === "pupil" ? session : null;
}
