import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { IskraData, Language, Strength } from "@/lib/types";
import { createDemoData, demoActivities, getDemoCode } from "@/lib/demo-data";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";

type DemoStore = { data: IskraData; codes: Map<string, string> };
const runtime = globalThis as typeof globalThis & { iskraDemoStore?: DemoStore };

export function getDemoStore(): DemoStore {
  if (!runtime.iskraDemoStore) {
    const data = createDemoData();
    const codes = new Map(data.pupils.map((pupil, index) => [pupil.id, getDemoCode(index)]));
    runtime.iskraDemoStore = { data, codes };
  }
  return runtime.iskraDemoStore;
}

export function resetDemoStore(): void {
  const data = createDemoData();
  runtime.iskraDemoStore = { data, codes: new Map(data.pupils.map((pupil, index) => [pupil.id, getDemoCode(index)])) };
}

export function cloneDemoData(): IskraData {
  return structuredClone(getDemoStore().data);
}

export function adminDb() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase server credentials are not configured.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function hashAccessCode(code: string): string {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

export function newAccessCode(): string {
  return `ISK-${randomBytes(6).toString("hex").toUpperCase()}`;
}

export function verifyDemoPupil(classCode: string, personalCode: string): { pupilId: string; classId: string } | null {
  const store = getDemoStore();
  if (classCode.trim().toUpperCase() !== store.data.class.code.toUpperCase()) return null;
  const pupil = store.data.pupils.find((candidate) => store.codes.get(candidate.id) === personalCode.trim().toUpperCase());
  return pupil?.consentGiven ? { pupilId: pupil.id, classId: store.data.class.id } : null;
}

export function createDemoPupil(firstName: string, consentGiven: boolean): { pupilId: string; code: string } {
  const store = getDemoStore();
  const pupilId = `pupil-${Date.now()}-${randomBytes(2).toString("hex")}`;
  const code = newAccessCode();
  store.data.pupils.push({ id: pupilId, firstName: firstName.trim(), accessCodeHash: hashAccessCode(code), consentGiven });
  store.codes.set(pupilId, code);
  return { pupilId, code };
}

export async function getClassForPedagogue(userId: string) {
  const db = adminDb();
  const { data, error } = await db.from("classes").select("*").eq("pedagogue_id", userId).order("created_at").limit(1).maybeSingle();
  if (error) throw error;
  if (data) return data;
  const classCode = `ISKRA-${randomBytes(2).toString("hex").toUpperCase()}`;
  const { data: created, error: insertError } = await db.from("classes").insert({ pedagogue_id: userId, name: "6-A", grade: "6", class_code: classCode }).select("*").single();
  if (insertError) throw insertError;
  // Two concurrent first-requests can each insert a class (the random class
  // code defeats the unique constraint). Re-select the oldest class and drop
  // the duplicate so the pedagogue never ends up with two classes.
  const { data: oldest, error: reselectError } = await db.from("classes").select("*").eq("pedagogue_id", userId).order("created_at").limit(1).maybeSingle();
  if (reselectError) throw reselectError;
  const winner = oldest ?? created;
  if (winner.id !== created.id) {
    const { error: deleteError } = await db.from("classes").delete().eq("id", created.id);
    if (deleteError) throw deleteError;
  }
  await initializeClass(db, winner);
  return winner;
}

const localeFiles = { mk, sq, tr };

async function initializeClass(db: ReturnType<typeof adminDb>, classRow: { id: string }) {
  const { data: rounds, error: roundsError } = await db.from("rounds").select("id").eq("class_id", classRow.id).limit(1);
  if (roundsError) throw roundsError;
  if (!rounds?.length) {
    const { error } = await db.from("rounds").insert({ class_id: classRow.id, round_number: 1, label: "Round 1", round_date: new Date().toISOString().slice(0, 10), status: "open" });
    if (error) throw error;
  }

  const { data: currentRound, error: currentRoundError } = await db.from("rounds").select("id").eq("class_id", classRow.id).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
  if (currentRoundError || !currentRound) throw currentRoundError ?? new Error("No open round.");
  const { data: existingQuestions, error: questionsError } = await db.from("questions").select("id").eq("round_id", currentRound.id).limit(1);
  if (questionsError) throw questionsError;
  if (!existingQuestions?.length) {
    const translated = (Object.keys(localeFiles) as Language[]).map((lang) => [lang, localeFiles[lang].quizQuestions] as const);
    const source = mk.quizQuestions;
    const rows = source.map((question, position) => {
      const content = Object.fromEntries(translated.map(([lang, questions]) => [lang, questions[position].prompt]));
      const options = Object.fromEntries(translated.map(([lang, questions]) => [lang, questions[position].answers]));
      return { class_id: classRow.id, round_id: currentRound.id, question_key: question.id, kind: question.kind, position: position + 1, content_json: content, options_json: options, editable: question.kind !== "choice" };
    });
    const { error } = await db.from("questions").insert(rows);
    if (error) throw error;
  }

  const { data: existingActivities, error: activitiesError } = await db.from("activities").select("id").limit(1);
  if (activitiesError) throw activitiesError;
  if (!existingActivities?.length) {
    const rows = demoActivities.map((activity, index) => ({
      activity_key: activity.id,
      focus: activity.focus,
      content_json: Object.fromEntries((Object.keys(localeFiles) as Language[]).map((lang) => [lang, localeFiles[lang].activities[index]])),
      duration_minutes: activity.durationMinutes,
      group_size_json: Object.fromEntries((Object.keys(localeFiles) as Language[]).map((lang) => [lang, localeFiles[lang].activities[index].groupSize])),
      steps_json: Object.fromEntries((Object.keys(localeFiles) as Language[]).map((lang) => [lang, localeFiles[lang].activities[index].steps])),
    }));
    const { error } = await db.from("activities").insert(rows);
    if (error) throw error;
  }
}

export async function loadPedagogueData(userId: string): Promise<IskraData> {
  const db = adminDb();
  const classRow = await getClassForPedagogue(userId);
  await initializeClass(db, classRow);
  const roundResult = await db.from("rounds").select("id,round_number,label,round_date,status").eq("class_id", classRow.id).order("round_number");
  if (roundResult.error) throw roundResult.error;
  const rounds = roundResult.data ?? [];
  const roundIds = rounds.length ? rounds.map((round) => round.id) : [""];
  const currentRound = [...rounds].reverse().find((round) => round.status === "open") ?? [...rounds].at(-1);
  const [pupilResult, questionResult, answerResult, choiceResult, helpResult, signalResult, activityResult, classActivityResult, groupResult] = await Promise.all([
    db.from("pupils").select("id,first_name,access_code_hash,consent_given").eq("class_id", classRow.id),
    db.from("questions").select("id,round_id,question_key,kind,position,editable,content_json,options_json").eq("class_id", classRow.id).order("position"),
    db.from("answers").select("pupil_id,round_id,question_id,answer_key,strength_key").in("round_id", roundIds),
    db.from("peer_choices").select("pupil_id,round_id,selected_pupil_id,choice_order").in("round_id", roundIds),
    db.from("help_requests").select("id,pupil_id,round_id,created_at").in("round_id", roundIds),
    db.from("signals").select("id,pupil_id,round_id,signal_type,deadline,followed_up_at").in("round_id", roundIds),
    db.from("activities").select("id,activity_key,focus,duration_minutes"),
    db.from("class_activities").select("id,round_id,activity_id,status").eq("class_id", classRow.id),
    db.from("groups").select("id,round_id,name,accepted").eq("round_id", currentRound?.id ?? ""),
  ]);
  for (const result of [pupilResult, questionResult, answerResult, choiceResult, helpResult, signalResult, activityResult, classActivityResult, groupResult]) if (result.error) throw result.error;

  // Scope membership to the current round's groups instead of reading every
  // group_members row in the database.
  const groupIds = (groupResult.data ?? []).map((group) => group.id);
  const members: { group_id: string; pupil_id: string; private_reasons: string[] }[] = [];
  if (groupIds.length) {
    const { data: memberRows, error: memberError } = await db.from("group_members").select("group_id,pupil_id,private_reasons").in("group_id", groupIds);
    if (memberError) throw memberError;
    members.push(...(memberRows ?? []));
  }

  const activityRows = [...(activityResult.data ?? [])].sort((first, second) => Number(first.activity_key.split("-").at(-1)) - Number(second.activity_key.split("-").at(-1)));
  const questionIds = new Map((questionResult.data ?? []).map((question) => [question.id, question.question_key]));
  return {
    class: { id: classRow.id, name: classRow.name, grade: classRow.grade, code: classRow.class_code, simulated: classRow.simulated },
    pupils: (pupilResult.data ?? []).map((pupil) => ({ id: pupil.id, firstName: pupil.first_name, accessCodeHash: pupil.access_code_hash, consentGiven: pupil.consent_given })),
    rounds: rounds.map((round) => ({ id: round.id, number: round.round_number, label: round.label, date: round.round_date, status: round.status })),
    questions: (questionResult.data ?? []).filter((question) => question.round_id === currentRound?.id).map((question) => ({ id: question.question_key, kind: question.kind, position: question.position, promptKey: question.question_key, editable: question.editable, content: question.content_json as Partial<Record<Language, string>>, options: question.options_json as IskraData["questions"][number]["options"] })),
    answers: (answerResult.data ?? []).filter((answer) => questionIds.has(answer.question_id)).map((answer) => ({ pupilId: answer.pupil_id, roundId: answer.round_id, questionId: questionIds.get(answer.question_id)!, answerKey: answer.answer_key, strength: answer.strength_key as Strength | undefined })),
    peerChoices: (choiceResult.data ?? []).map((choice) => ({ pupilId: choice.pupil_id, roundId: choice.round_id, selectedPupilId: choice.selected_pupil_id, choiceOrder: choice.choice_order as 1 | 2 })),
    helpRequests: (helpResult.data ?? []).map((request) => ({ id: request.id, pupilId: request.pupil_id, roundId: request.round_id, createdAt: request.created_at })),
    signals: (signalResult.data ?? []).map((signal) => ({ id: signal.id, pupilId: signal.pupil_id, roundId: signal.round_id, type: signal.signal_type, deadline: signal.deadline, followedUpAt: signal.followed_up_at ?? undefined })),
    groups: (groupResult.data ?? []).map((group) => ({ id: group.id, name: group.name, accepted: group.accepted, pupilIds: members.filter((member) => member.group_id === group.id).map((member) => member.pupil_id), reasons: Object.fromEntries(members.filter((member) => member.group_id === group.id).map((member) => [member.pupil_id, member.private_reasons])) })),
    activities: activityRows.map((activity, index) => ({ id: activity.activity_key, focus: activity.focus, titleKey: `activity${index + 1}Title`, goalKey: `activity${index + 1}Goal`, durationMinutes: activity.duration_minutes, groupSizeKey: `activity${index + 1}GroupSize`, stepsKey: `activity${index + 1}Steps` })),
    classActivities: (classActivityResult.data ?? []).map((item) => ({ id: item.id, activityId: activityRows.find((activity) => activity.id === item.activity_id)?.activity_key ?? "", roundId: item.round_id, status: item.status })),
  };
}

export async function findPupilByCodes(classCode: string, personalCode: string) {
  const db = adminDb();
  const { data: classRow, error: classError } = await db.from("classes").select("id,class_code").eq("class_code", classCode.trim().toUpperCase()).maybeSingle();
  if (classError || !classRow) return null;
  const { data: pupil, error } = await db.from("pupils").select("id,class_id,consent_given").eq("class_id", classRow.id).eq("access_code_hash", hashAccessCode(personalCode)).eq("consent_given", true).maybeSingle();
  if (error || !pupil) return null;
  return { pupilId: pupil.id, classId: pupil.class_id };
}

export async function ensureCurrentRound(classId: string) {
  const db = adminDb();
  const { data: round, error } = await db.from("rounds").select("id,round_number,label,round_date,status").eq("class_id", classId).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return round;
}

export async function rotatePupilCodes(classId: string) {
  const db = adminDb();
  const { data: pupils, error } = await db.from("pupils").select("id,first_name,consent_given").eq("class_id", classId).order("first_name");
  if (error) throw error;
  const rotated = (pupils ?? []).map((pupil) => ({ id: pupil.id, firstName: pupil.first_name, code: newAccessCode(), consentGiven: pupil.consent_given }));
  if (rotated.length) {
    const { error: updateError } = await db.rpc("apply_pupil_code_updates", { p_updates: rotated.map(({ id, code }) => ({ id, hash: hashAccessCode(code) })) });
    if (updateError) throw updateError;
  }
  return rotated.map(({ firstName, code, consentGiven }) => ({ firstName, code, consentGiven }));
}
