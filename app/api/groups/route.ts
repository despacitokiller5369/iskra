import { NextResponse } from "next/server";
import { calculateStrengths, suggestGroups } from "@/lib/logic";
import { adminDb, cloneDemoData, getClassForPedagogue, getDemoStore } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";

export async function POST() {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    if (role.demo) {
      const data = cloneDemoData();
      const round = [...data.rounds].reverse().find((item) => item.status === "open");
      if (!round) return NextResponse.json({ error: "No open round." }, { status: 409 });
      const choices = data.peerChoices.filter((choice) => choice.roundId === round.id);
      const choiceCounts = new Map<string, number>();
      for (const choice of choices) choiceCounts.set(choice.pupilId, (choiceCounts.get(choice.pupilId) ?? 0) + 1);
      const participants = new Set([...choiceCounts].filter(([, count]) => count === 2).map(([pupilId]) => pupilId));
      const pupils = data.pupils.filter((pupil) => pupil.consentGiven && participants.has(pupil.id));
      if (pupils.length < 3) return NextResponse.json({ error: "group_size_unavailable" }, { status: 409 });
      const strengths = Object.fromEntries(pupils.map((pupil) => [pupil.id, calculateStrengths(data.answers, pupil.id, round.id)]));
      const proposed = suggestGroups({ pupils, strengths, choices, roundId: round.id });
      if (proposed.length === 0) return NextResponse.json({ error: "group_size_unavailable" }, { status: 409 });
      getDemoStore().data.groups = proposed.map((group, index) => ({ id: `group-${round.number}-${index + 1}`, name: group.name, pupilIds: group.pupilIds, accepted: false, reasons: group.reasons }));
      return NextResponse.json({ ok: true });
    }
    const classRow = await getClassForPedagogue(role.userId!);
    const db = adminDb();
    const { data: round, error: roundError } = await db.from("rounds").select("id,round_number").eq("class_id", classRow.id).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
    if (roundError || !round) return NextResponse.json({ error: "No open round." }, { status: 409 });
    const [pupilResult, questionResult, answerResult, choiceResult] = await Promise.all([
      db.from("pupils").select("id,first_name,access_code_hash,consent_given").eq("class_id", classRow.id).eq("consent_given", true),
      db.from("questions").select("id,question_key").eq("round_id", round.id),
      db.from("answers").select("pupil_id,round_id,question_id,answer_key,strength_key").eq("round_id", round.id),
      db.from("peer_choices").select("pupil_id,round_id,selected_pupil_id,choice_order").eq("round_id", round.id),
    ]);
    if (pupilResult.error || questionResult.error || answerResult.error || choiceResult.error) throw pupilResult.error ?? questionResult.error ?? answerResult.error ?? choiceResult.error;
    const questionKeys = new Map((questionResult.data ?? []).map((question) => [question.id, question.question_key]));
    const answers = (answerResult.data ?? []).filter((answer) => questionKeys.has(answer.question_id)).map((answer) => ({ pupilId: answer.pupil_id, roundId: answer.round_id, questionId: questionKeys.get(answer.question_id)!, answerKey: answer.answer_key, strength: answer.strength_key }));
    const choices = (choiceResult.data ?? []).map((choice) => ({ pupilId: choice.pupil_id, roundId: choice.round_id, selectedPupilId: choice.selected_pupil_id, choiceOrder: choice.choice_order as 1 | 2 }));
    const submittedChoiceCounts = new Map<string, number>();
    for (const choice of choices) submittedChoiceCounts.set(choice.pupilId, (submittedChoiceCounts.get(choice.pupilId) ?? 0) + 1);
    const participantIds = new Set([...submittedChoiceCounts].filter(([, count]) => count === 2).map(([pupilId]) => pupilId));
    const pupils = (pupilResult.data ?? []).filter((pupil) => participantIds.has(pupil.id)).map((pupil) => ({ id: pupil.id, firstName: pupil.first_name, accessCodeHash: pupil.access_code_hash, consentGiven: pupil.consent_given }));
    if (pupils.length < 3) return NextResponse.json({ error: "group_size_unavailable" }, { status: 409 });
    const strengths = Object.fromEntries(pupils.map((pupil) => [pupil.id, calculateStrengths(answers, pupil.id, round.id)]));
    const proposed = suggestGroups({ pupils, strengths, choices, roundId: round.id });
    if (proposed.length === 0) return NextResponse.json({ error: "group_size_unavailable" }, { status: 409 });
    await db.from("groups").delete().eq("round_id", round.id);
    for (const group of proposed) {
      const { data: created, error } = await db.from("groups").insert({ round_id: round.id, name: group.name }).select("id").single();
      if (error) throw error;
      const rows = group.pupilIds.map((pupilId) => ({ group_id: created.id, pupil_id: pupilId, private_reasons: group.reasons[pupilId] ?? [] }));
      const { error: memberError } = await db.from("group_members").insert(rows);
      if (memberError) throw memberError;
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not create groups." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await parseJsonObjectBody<{ groups?: { id: string; pupilIds: string[] }[] }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const { groups } = body;
  if (!Array.isArray(groups)) return NextResponse.json({ error: "invalid_groups" }, { status: 400 });
  try {
    if (role.demo) {
      const store = getDemoStore();
      const allowed = new Set(store.data.groups.flatMap((group) => group.pupilIds).filter((pupilId) => store.data.pupils.some((pupil) => pupil.id === pupilId && pupil.consentGiven)));
      const assigned = groups.flatMap((group) => group.pupilIds);
      const existingGroupIds = new Set(store.data.groups.map((group) => group.id));
      if (groups.some((group) => !existingGroupIds.has(group.id)) || groups.some((group) => group.pupilIds.length < 3 || group.pupilIds.length > 4) || assigned.length !== allowed.size || new Set(assigned).size !== allowed.size || assigned.some((id) => !allowed.has(id))) return NextResponse.json({ error: "invalid_groups" }, { status: 400 });
      store.data.groups = groups.map((group) => {
        const previous = store.data.groups.find((item) => item.id === group.id);
        return { id: group.id, name: previous?.name ?? group.id, pupilIds: group.pupilIds, accepted: previous?.accepted ?? false, reasons: previous?.reasons ?? {} };
      });
      return NextResponse.json({ ok: true });
    }
    const classRow = await getClassForPedagogue(role.userId!);
    const db = adminDb();
    const { data: round } = await db.from("rounds").select("id").eq("class_id", classRow.id).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
    if (!round) return NextResponse.json({ error: "No open round." }, { status: 409 });
    const { data: currentGroups, error: groupError } = await db.from("groups").select("id").eq("round_id", round.id);
    if (groupError || !currentGroups?.length) return NextResponse.json({ error: "Generate groups first." }, { status: 409 });
    const groupIds = new Set(currentGroups.map((group) => group.id));
    const assigned = groups.flatMap((group) => group.pupilIds);
    if (groups.some((group) => !groupIds.has(group.id) || group.pupilIds.length < 3 || group.pupilIds.length > 4) || new Set(assigned).size !== assigned.length) return NextResponse.json({ error: "invalid_groups" }, { status: 400 });
    const [pupilResult, choiceResult] = await Promise.all([
      db.from("pupils").select("id").eq("class_id", classRow.id).eq("consent_given", true),
      db.from("peer_choices").select("pupil_id").eq("round_id", round.id),
    ]);
    if (pupilResult.error || choiceResult.error) throw pupilResult.error ?? choiceResult.error;
    const choiceCounts = new Map<string, number>();
    for (const choice of choiceResult.data ?? []) choiceCounts.set(choice.pupil_id, (choiceCounts.get(choice.pupil_id) ?? 0) + 1);
    const allowedPupilIds = new Set((pupilResult.data ?? []).filter((pupil) => choiceCounts.get(pupil.id) === 2).map((pupil) => pupil.id));
    if (assigned.length !== allowedPupilIds.size || assigned.some((id) => !allowedPupilIds.has(id))) return NextResponse.json({ error: "invalid_groups" }, { status: 400 });
    const { data: previousMembers } = await db.from("group_members").select("group_id,pupil_id,private_reasons").in("group_id", [...groupIds]);
    const memberRows = groups.flatMap((group) => group.pupilIds.map((pupilId) => ({ group_id: group.id, pupil_id: pupilId, private_reasons: previousMembers?.find((member) => member.pupil_id === pupilId)?.private_reasons ?? [] })));
    const { error: memberError } = await db.rpc("replace_group_members", { p_group_ids: [...groupIds], p_members: memberRows });
    if (memberError) throw memberError;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save group changes." }, { status: 500 });
  }
}

export async function PUT() {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (role.demo) {
    const groups = getDemoStore().data.groups;
    if (!groups.length) return NextResponse.json({ error: "Generate groups first." }, { status: 409 });
    groups.forEach((group) => { group.accepted = true; });
    return NextResponse.json({ ok: true });
  }
  const classRow = await getClassForPedagogue(role.userId!);
  const db = adminDb();
  const { data: round } = await db.from("rounds").select("id").eq("class_id", classRow.id).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
  if (!round) return NextResponse.json({ error: "No open round." }, { status: 409 });
  const { error } = await db.from("groups").update({ accepted: true }).eq("round_id", round.id);
  if (error) return NextResponse.json({ error: "Could not accept groups." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
