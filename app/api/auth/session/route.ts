import { NextResponse } from "next/server";
import { getAuthenticatedPedagogue, readSession } from "@/lib/server/session";

export async function GET() {
  const session = await readSession();
  if (session?.role === "pedagogue" && (session.mode !== "demo" || process.env.DEMO_MODE !== "false")) return NextResponse.json({ role: "pedagogue", demo: true });
  if (session?.role === "pupil") return NextResponse.json({ role: "pupil" });
  const userId = await getAuthenticatedPedagogue();
  return NextResponse.json(userId ? { role: "pedagogue", demo: false } : { role: null });
}
