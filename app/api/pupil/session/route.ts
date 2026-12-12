import { NextResponse } from "next/server";
import { setSession, supabaseConfigured } from "@/lib/server/session";
import { allowCodeAttempt } from "@/lib/server/rate-limit";
import { findPupilByCodes, verifyDemoPupil } from "@/lib/server/repository";
import { parseJsonObjectBody } from "@/lib/server/request";

export async function POST(request: Request) {
  const address = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!allowCodeAttempt(address)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const body = await parseJsonObjectBody<{ classCode?: unknown; personalCode?: unknown }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const { classCode, personalCode } = body;
  const demo = process.env.DEMO_MODE !== "false" ? verifyDemoPupil(String(classCode ?? ""), String(personalCode ?? "")) : null;
  const pupil = demo ?? (supabaseConfigured() ? await findPupilByCodes(String(classCode ?? ""), String(personalCode ?? "")) : null);
  if (!pupil) return NextResponse.json({ error: "invalid_or_no_consent" }, { status: 401 });
  await setSession({ role: "pupil", mode: demo ? "demo" : "supabase", pupilId: pupil.pupilId, classId: pupil.classId });
  return NextResponse.json({ ok: true });
}