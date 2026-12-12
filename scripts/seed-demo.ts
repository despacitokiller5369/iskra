import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createDemoData, demoActivities, getDemoCode } from "@/lib/demo-data";
import { hashAccessCode } from "@/lib/server/repository";
import type { Language } from "@/lib/types";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";

try { process.loadEnvFile(".env.local"); } catch {}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const data = createDemoData();
const locales = { mk, sq, tr };
const languageKeys = Object.keys(locales) as Language[];
const { error: deleteError } = await db.from("classes").delete().eq("class_code", data.class.code);
if (deleteError) throw deleteError;

const { data: createdClass, error: classError } = await db.from("classes").insert({
  pedagogue_id: process.env.SEED_PEDAGOGUE_ID || null,
  name: data.class.name,
  grade: data.class.grade,
  class_code: data.class.code,
  simulated: true,
}).select("id").single();
if (classError) throw classError;

const roundRows = data.rounds.map((round) => ({
  id: randomUUID(),
  class_id: createdClass.id,
  round_number: round.number,
  label: round.label,
  round_date: round.date,
  status: round.status,
}));
const { error: roundError } = await db.from("rounds").insert(roundRows);
if (roundError) throw roundError;
const roundIdByNumber = new Map(roundRows.map((round) => [round.round_number, round.id]));
const roundNumberByDemoId = new Map(data.rounds.map((round) => [round.id, round.number]));

const pupilRows = data.pupils.map((pupil, index) => ({
  id: randomUUID(),
  class_id: createdClass.id,
  first_name: pupil.firstName,
  access_code_hash: hashAccessCode(getDemoCode(index)),
  consent_given: pupil.consentGiven,
}));
const { error: pupilError } = await db.from("pupils").insert(pupilRows);
if (pupilError) throw pupilError;
const pupilIdByDemoId = new Map(data.pupils.map((pupil, index) => [pupil.id, pupilRows[index].id]));

const activityRows = demoActivities.map((activity, index) => ({
  activity_key: activity.id,
  focus: activity.focus,
  content_json: Object.fromEntries(languageKeys.map((language) => [language, locales[language].activities[index]])),
  duration_minutes: activity.durationMinutes,
  group_size_json: Object.fromEntries(languageKeys.map((language) => [language, locales[language].activities[index].groupSize])),
  steps_json: Object.fromEntries(languageKeys.map((language) => [language, locales[language].activities[index].steps])),
}));
const { data: activities, error: activityError } = await db.from("activities").upsert(activityRows, { onConflict: "activity_key" }).select("id,activity_key");
if (activityError) throw activityError;
const activityIdByKey = new Map((activities ?? []).map((activity) => [activity.activity_key, activity.id]));

const questionIdByRoundAndKey = new Map<string, string>();
for (const round of roundRows) {
  const questionRows = languageKeys.length > 0 ? mk.quizQuestions.map((question, position) => ({
    id: randomUUID(),
    class_id: createdClass.id,
    round_id: round.id,
    question_key: question.id,
    kind: question.kind,
    position: position + 1,
    content_json: Object.fromEntries(languageKeys.map((language) => [language, locales[language].quizQuestions[position].prompt])),
    options_json: Object.fromEntries(languageKeys.map((language) => [language, locales[language].quizQuestions[position].answers])),
    editable: question.kind !== "choice",
  })) : [];
  const { error } = await db.from("questions").insert(questionRows);
  if (error) throw error;
  for (const question of questionRows) questionIdByRoundAndKey.set(`${round.round_number}:${question.question_key}`, question.id);
}

const answerRows = data.answers.map((answer) => {
  const roundNumber = roundNumberByDemoId.get(answer.roundId)!;
  return {
    pupil_id: pupilIdByDemoId.get(answer.pupilId)!,
    round_id: roundIdByNumber.get(roundNumber)!,
    question_id: questionIdByRoundAndKey.get(`${roundNumber}:${answer.questionId}`)!,
    answer_key: answer.answerKey,
    strength_key: answer.strength ?? null,
  };
});
const { error: answerError } = await db.from("answers").insert(answerRows);
if (answerError) throw answerError;

const choiceRows = data.peerChoices.map((choice) => ({
  pupil_id: pupilIdByDemoId.get(choice.pupilId)!,
  selected_pupil_id: pupilIdByDemoId.get(choice.selectedPupilId)!,
  round_id: roundIdByNumber.get(roundNumberByDemoId.get(choice.roundId)!)!,
  choice_order: choice.choiceOrder,
}));
const { error: choiceError } = await db.from("peer_choices").insert(choiceRows);
if (choiceError) throw choiceError;

const helpRows = data.helpRequests.map((request) => ({
  pupil_id: pupilIdByDemoId.get(request.pupilId)!,
  round_id: roundIdByNumber.get(roundNumberByDemoId.get(request.roundId)!)!,
  created_at: request.createdAt,
}));
const { error: helpError } = await db.from("help_requests").insert(helpRows);
if (helpError) throw helpError;

const signalRows = data.signals.map((signal) => ({
  id: randomUUID(),
  pupil_id: pupilIdByDemoId.get(signal.pupilId)!,
  round_id: roundIdByNumber.get(roundNumberByDemoId.get(signal.roundId)!)!,
  signal_type: signal.type,
  deadline: signal.deadline,
  followed_up_at: signal.followedUpAt ?? null,
}));
const { error: signalError } = await db.from("signals").insert(signalRows);
if (signalError) throw signalError;

const classActivityRows = data.classActivities.map((item) => ({
  class_id: createdClass.id,
  round_id: roundIdByNumber.get(roundNumberByDemoId.get(item.roundId)!)!,
  activity_id: activityIdByKey.get(item.activityId)!,
  status: item.status,
}));
const { error: classActivityError } = await db.from("class_activities").insert(classActivityRows);
if (classActivityError) throw classActivityError;

console.log(`Seeded ${pupilRows.length} simulated pupils and ${roundRows.length} rounds into class ${data.class.code}.`);
console.log("Pupil demo: class code ISKRA6, personal code ISK-001 (Marko). Other codes use ISK-002 through ISK-025.");
