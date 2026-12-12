import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { clearSession, readSession, supabaseConfigured } from "@/lib/server/session";

export async function POST() {
  const session = await readSession();
  if (session?.role !== "pupil" && supabaseConfigured()) {
    const cookieStore = await cookies();
    const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
      },
    });
    await client.auth.signOut();
  }
  await clearSession();
  return NextResponse.json({ ok: true });
}
