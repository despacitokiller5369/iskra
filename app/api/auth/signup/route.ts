import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfigured } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";

export async function POST(request: Request) {
  if (!supabaseConfigured()) return NextResponse.json({ error: "signup_unavailable" }, { status: 503 });
  const body = await parseJsonObjectBody<{ email?: string; password?: string }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });

  const email = body.email?.trim();
  const password = body.password;
  if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return NextResponse.json({ error: "invalid_password" }, { status: 400 });
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  });
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: new URL("/auth/confirm", request.url).toString() },
  });

  if (error || !data.user) return NextResponse.json({ error: "signup_failed" }, { status: 400 });
  return NextResponse.json({ signedIn: Boolean(data.session) });
}
