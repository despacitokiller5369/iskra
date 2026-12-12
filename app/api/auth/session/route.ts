import { NextResponse } from "next/server";
import { getAuthenticatedPedagogue, readSession } from "@/lib/server/session";

export async function GET() {
  const demoAllowed = process.env.DEMO_MODE !== "false";
  const session = await readSession();
  if (session?.role === "pedagogue" && session.mode === "demo" && demoAllowed) return NextResponse.json({ role: "pedagogue", demo: true, demoAllowed });
  if (session?.role === "pupil") return NextResponse.json({ role: "pupil", demoAllowed });
  const userId = await getAuthenticatedPedagogue();
  return NextResponse.json(userId ? { role: "pedagogue", demo: false, demoAllowed } : { role: null, demoAllowed });
}