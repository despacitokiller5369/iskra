import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfigured } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";

export async function POST(request: Request) {
  if (!supabaseConfigured()) return NextResponse.json({ error: "Supabase authentication is not configured." }, { status: 503 });
  const body = await parseJsonObjectBody<{ email?: string; password?: string }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const { email, password } = body;
  const cookieStore = await cookies();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  });
  const { data, error } = await supabase.auth.signInWithPassword({ email: email ?? "", password: password ?? "" });
  // Supabase rejects sign-in until the email is confirmed; surface that
  // separately so the UI can tell the user to check their inbox instead of
  // implying the credentials are wrong.
  if (error && (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message))) {
    return NextResponse.json({ error: "email_not_confirmed" }, { status: 403 });
  }
  if (error || !data.user) return NextResponse.json({ error: "Authentication failed." }, { status: 401 });
  return NextResponse.json({ role: "pedagogue", demo: false });
}
