import { NextResponse } from "next/server";
import { adminDb, getClassForPedagogue, getDemoStore, resetDemoStore } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";

export async function POST() {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    if (role.demo) {
      const data = getDemoStore().data;
      const previous = [...data.rounds].sort((first, second) => second.number - first.number)[0];
      if (previous) previous.status = "closed";
      const number = (previous?.number ?? 0) + 1;
      const id = `round-${number}`;
      data.rounds.push({ id, number, label: `Round ${number}`, date: new Date().toISOString().slice(0, 10), status: "open" });
      data.groups = [];
      return NextResponse.json({ ok: true });
    }
    const classRow = await getClassForPedagogue(role.userId!);
    const db = adminDb();
    const { data: rounds, error: roundsError } = await db.from("rounds").select("id,round_number,label").eq("class_id", classRow.id).order("round_number", { ascending: false });
    if (roundsError) throw roundsError;
    const previous = rounds?.[0];
    const number = (previous?.round_number ?? 0) + 1;
    const { data: created, error } = await db.from("rounds").insert({ class_id: classRow.id, round_number: number, label: `Round ${number}`, round_date: new Date().toISOString().slice(0, 10), status: "open" }).select("id").single();
    if (error) throw error;
    if (previous) {
      const { data: questions, error: questionsError } = await db.from("questions").select("question_key,kind,position,content_json,options_json,editable").eq("round_id", previous.id);
      if (questionsError) throw questionsError;
      const rows = (questions ?? []).map((question) => ({ ...question, class_id: classRow.id, round_id: created.id }));
      if (rows.length) {
        const { error: insertError } = await db.from("questions").insert(rows);
        if (insertError) throw insertError;
      }
      const { error: closeError } = await db.from("rounds").update({ status: "closed" }).eq("id", previous.id);
      if (closeError) throw closeError;
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not open a new round." }, { status: 500 });
  }
}

export async function DELETE() {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (role.demo) {
    resetDemoStore();
    return NextResponse.json({ ok: true });
  }
  const classRow = await getClassForPedagogue(role.userId!);
  const { error } = await adminDb().from("classes").delete().eq("id", classRow.id).eq("pedagogue_id", role.userId!);
  if (error) return NextResponse.json({ error: "Could not delete class data." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
