import { NextResponse } from "next/server";
import { adminDb, getDemoStore, getClassForPedagogue } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { id } = await context.params;
  const body = await parseJsonObjectBody<{ consentGiven?: unknown }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const { consentGiven } = body;
  if (role.demo) {
    const pupil = getDemoStore().data.pupils.find((candidate) => candidate.id === id);
    if (!pupil) return NextResponse.json({ error: "Not found." }, { status: 404 });
    pupil.consentGiven = Boolean(consentGiven);
    return NextResponse.json({ ok: true });
  }
  const classRow = await getClassForPedagogue(role.userId!);
  const { error } = await adminDb().from("pupils").update({ consent_given: Boolean(consentGiven) }).eq("id", id).eq("class_id", classRow.id);
  if (error) return NextResponse.json({ error: "Could not update consent." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, context: Context) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { id } = await context.params;
  if (role.demo) {
    const store = getDemoStore();
    store.data.pupils = store.data.pupils.filter((pupil) => pupil.id !== id);
    store.codes.delete(id);
    store.data.answers = store.data.answers.filter((answer) => answer.pupilId !== id);
    store.data.peerChoices = store.data.peerChoices.filter((choice) => choice.pupilId !== id && choice.selectedPupilId !== id);
    store.data.helpRequests = store.data.helpRequests.filter((item) => item.pupilId !== id);
    store.data.signals = store.data.signals.filter((signal) => signal.pupilId !== id);
    store.data.groups = store.data.groups.map((group) => {
      const reasons = { ...group.reasons };
      delete reasons[id];
      return { ...group, pupilIds: group.pupilIds.filter((pupilId) => pupilId !== id), reasons };
    });
    return NextResponse.json({ ok: true });
  }
  const classRow = await getClassForPedagogue(role.userId!);
  const { error } = await adminDb().from("pupils").delete().eq("id", id).eq("class_id", classRow.id);
  if (error) return NextResponse.json({ error: "Could not delete pupil." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
