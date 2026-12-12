import { NextResponse } from "next/server";
import { readSession, setSession } from "@/lib/server/session";

export async function POST() {
  if (process.env.DEMO_MODE === "false") return NextResponse.json({ error: "Demo mode is disabled." }, { status: 404 });
  if ((await readSession())?.role === "pupil") return NextResponse.json({ error: "A pupil session cannot open the pedagogue view." }, { status: 403 });
  await setSession({ role: "pedagogue", mode: "demo" });
  return NextResponse.json({ role: "pedagogue", demo: true });
}
