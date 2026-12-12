import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfigured } from "@/lib/server/session";

export async function POST(request: Request) {
  if (!supabaseConfigured()) return NextResponse.json({ error: "Supabase authentication is not configured." }, { status: 503 });
  const { email, password } = await request.json();
  const cookieStore = await cookies();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  });
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return NextResponse.json({ error: "Authentication failed." }, { status: 401 });
  return NextResponse.json({ role: "pedagogue", demo: false });
}
