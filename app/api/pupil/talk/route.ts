import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { addSchoolDays } from "@/lib/logic";
import { adminDb, cloneDemoData, getDemoStore } from "@/lib/server/repository";
import { requirePupil } from "@/lib/server/session";

export async function POST() {
  const session = await requirePupil();
  if (!session) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    if (session.mode === "demo") {
      const store = getDemoStore();
      const round = store.data.rounds.find((candidate) => candidate.status === "open");
      const pupil = store.data.pupils.find((candidate) => candidate.id === session.pupilId && candidate.consentGiven);
      if (!pupil || store.data.class.id !== session.classId) return NextResponse.json({ error: "Pupil session is no longer active." }, { status: 401 });
      if (!round) return NextResponse.json({ error: "No open quiz." }, { status: 404 });
      const now = new Date().toISOString();
      if (!store.data.helpRequests.some((item) => item.pupilId === session.pupilId && item.roundId === round.id)) store.data.helpRequests.push({ id: randomUUID(), pupilId: session.pupilId, roundId: round.id, createdAt: now });
      if (store.data.signals.some((signal) => signal.pupilId === session.pupilId && signal.roundId === round.id && signal.type === "requested")) return NextResponse.json({ ok: true });
      store.data.signals = store.data.signals.filter((signal) => !(signal.pupilId === session.pupilId && signal.roundId === round.id));
      store.data.signals.push({ id: randomUUID(), pupilId: session.pupilId, roundId: round.id, type: "requested", deadline: addSchoolDays(new Date().toISOString().slice(0, 10), 2) });
      return NextResponse.json({ ok: true });
    }
    const db = adminDb();
    const [pupil, round] = await Promise.all([
      db.from("pupils").select("id").eq("id", session.pupilId).eq("class_id", session.classId).eq("consent_given", true).maybeSingle(),
      db.from("rounds").select("id").eq("class_id", session.classId).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (pupil.error || !pupil.data) return NextResponse.json({ error: "Pupil session is no longer active." }, { status: 401 });
    if (round.error || !round.data) return NextResponse.json({ error: "No open quiz." }, { status: 404 });
    const { error: helpError } = await db.from("help_requests").upsert({ pupil_id: session.pupilId, round_id: round.data.id }, { onConflict: "pupil_id,round_id" });
    if (helpError) throw helpError;
    const { data: existingSignal, error: existingError } = await db.from("signals").select("id,signal_type").eq("pupil_id", session.pupilId).eq("round_id", round.data.id).maybeSingle();
    if (existingError) throw existingError;
    if (existingSignal?.signal_type !== "requested") {
      const { error } = await db.from("signals").upsert({ pupil_id: session.pupilId, round_id: round.data.id, signal_type: "requested", deadline: addSchoolDays(new Date().toISOString().slice(0, 10), 2), followed_up_at: null }, { onConflict: "pupil_id,round_id" });
      if (error) throw error;
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "request_failed" }, { status: 500 });
  }
}
