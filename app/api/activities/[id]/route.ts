import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDb, getClassForPedagogue, getDemoStore } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { id } = await context.params;
  const body = await parseJsonObjectBody<{ status?: string }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const { status } = body;
  if (status !== "approved" && status !== "done") return NextResponse.json({ error: "invalid_status" }, { status: 400 });
  if (role.demo) {
    const store = getDemoStore();
    const round = [...store.data.rounds].reverse().find((item) => item.status === "open");
    if (!round || !store.data.activities.some((activity) => activity.id === id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    let item = store.data.classActivities.find((entry) => entry.activityId === id && entry.roundId === round.id);
    if (!item) {
      item = { id: `class-activity-${randomUUID()}`, activityId: id, roundId: round.id, status: "suggested" };
      store.data.classActivities.push(item);
    }
    if (status === "done" && item.status !== "approved") return NextResponse.json({ error: "Approve before marking done." }, { status: 409 });
    item.status = status;
    return NextResponse.json({ ok: true });
  }
  try {
    const classRow = await getClassForPedagogue(role.userId!);
    const db = adminDb();
    const { data: round } = await db.from("rounds").select("id").eq("class_id", classRow.id).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
    const { data: activity } = await db.from("activities").select("id").eq("activity_key", id).maybeSingle();
    if (!round || !activity) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const { data: previous } = await db.from("class_activities").select("status").eq("class_id", classRow.id).eq("round_id", round.id).eq("activity_id", activity.id).maybeSingle();
    if (status === "done" && previous?.status !== "approved") return NextResponse.json({ error: "Approve before marking done." }, { status: 409 });
    const { error } = await db.from("class_activities").upsert({ class_id: classRow.id, round_id: round.id, activity_id: activity.id, status }, { onConflict: "class_id,round_id,activity_id" });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not update activity." }, { status: 500 });
  }
}
