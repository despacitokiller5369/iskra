import { NextResponse } from "next/server";
import { adminDb, getDemoStore, getClassForPedagogue } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(_request: Request, context: Context) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { id } = await context.params;
  const followedUpAt = new Date().toISOString();
  if (role.demo) {
    const signal = getDemoStore().data.signals.find((candidate) => candidate.id === id);
    if (!signal) return NextResponse.json({ error: "Not found." }, { status: 404 });
    signal.followedUpAt = followedUpAt;
    return NextResponse.json({ ok: true });
  }
  const classRow = await getClassForPedagogue(role.userId!);
  const db = adminDb();
  const { data: signal, error: lookupError } = await db.from("signals").select("id,pupil_id").eq("id", id).maybeSingle();
  if (lookupError || !signal) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { data: pupil } = await db.from("pupils").select("id").eq("id", signal.pupil_id).eq("class_id", classRow.id).maybeSingle();
  if (!pupil) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { error } = await db.from("signals").update({ followed_up_at: followedUpAt }).eq("id", id);
  if (error) return NextResponse.json({ error: "Could not save follow-up." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
