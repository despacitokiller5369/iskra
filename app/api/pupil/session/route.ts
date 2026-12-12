import { NextResponse } from "next/server";
import { allowCodeAttempt, setSession } from "@/lib/server/session";
import { findPupilByCodes, verifyDemoPupil } from "@/lib/server/repository";
import { supabaseConfigured } from "@/lib/server/session";

export async function POST(request: Request) {
  const address = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!allowCodeAttempt(address)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const { classCode, personalCode } = await request.json();
  const demo = process.env.DEMO_MODE !== "false" ? verifyDemoPupil(String(classCode ?? ""), String(personalCode ?? "")) : null;
  const pupil = demo ?? (supabaseConfigured() ? await findPupilByCodes(String(classCode ?? ""), String(personalCode ?? "")) : null);
  if (!pupil) return NextResponse.json({ error: "invalid_or_no_consent" }, { status: 401 });
  await setSession({ role: "pupil", mode: demo ? "demo" : "supabase", pupilId: pupil.pupilId, classId: pupil.classId });
  return NextResponse.json({ ok: true });
}
