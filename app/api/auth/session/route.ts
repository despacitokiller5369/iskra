import { NextResponse } from "next/server";
import { getAuthenticatedPedagogue, readSession, supabaseConfigured } from "@/lib/server/session";

export async function GET() {
  const demoAllowed = process.env.DEMO_MODE !== "false";
  const signUpAvailable = supabaseConfigured();
  const session = await readSession();
  if (session?.role === "pedagogue" && session.mode === "demo" && demoAllowed) return NextResponse.json({ role: "pedagogue", demo: true, demoAllowed, signUpAvailable });
  if (session?.role === "pupil") return NextResponse.json({ role: "pupil", demoAllowed, signUpAvailable });
  const userId = await getAuthenticatedPedagogue();
  return NextResponse.json(userId ? { role: "pedagogue", demo: false, demoAllowed, signUpAvailable } : { role: null, demoAllowed, signUpAvailable });
}
