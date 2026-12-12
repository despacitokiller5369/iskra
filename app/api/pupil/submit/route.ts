import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { classifySignal } from "@/lib/logic";
import type { PupilAnswer, PeerChoice } from "@/lib/types";
import { adminDb, cloneDemoData, getDemoStore } from "@/lib/server/repository";
import { requirePupil } from "@/lib/server/session";
import mk from "@/i18n/mk.json";

type Submission = { answers?: { questionId: string; answerKey: string }[]; choices?: string[]; askedToTalk?: boolean };
type QuizDefinition = { id: string; kind: string; answers: { id: string; label: string; strength?: string }[] };
const questionById = new Map(mk.quizQuestions.map((question): [string, QuizDefinition] => [question.id, question]));
const belongingKeys = new Set(["always", "sometimes", "rarely", "prefer_not"]);

function validateSubmission(body: Submission, pupilId: string, classmateIds: Set<string>) {
  if (!Array.isArray(body.answers) || body.answers.length !== 10 || !Array.isArray(body.choices) || body.choices.length !== 2) return null;
  if (new Set(body.answers.map((answer) => answer.questionId)).size !== 10 || new Set(body.choices).size !== 2) return null;
  if (body.choices.some((id) => !classmateIds.has(id) || id === pupilId)) return null;
  const checked = [] as { questionId: string; answerKey: string; strength?: string }[];
  for (const answer of body.answers) {
    const question = questionById.get(answer.questionId);
    if (!question || question.kind === "choice") return null;
    const option = question.answers.find((candidate) => candidate.id === answer.answerKey);
    if (!option) return null;
    if (question.kind === "belonging" && !belongingKeys.has(answer.answerKey)) return null;
    checked.push({ questionId: answer.questionId, answerKey: answer.answerKey, strength: option.strength });
  }
  return checked;
}

export async function POST(request: Request) {
  const session = await requirePupil();
  if (!session) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  let body: Submission;
  try {
    body = await request.json() as Submission;
  } catch {
    return NextResponse.json({ error: "invalid_submission" }, { status: 400 });
  }
  try {
    if (session.mode === "demo") {
      const store = getDemoStore();
      const data = cloneDemoData();
      const round = data.rounds.find((candidate) => candidate.status === "open");
      const pupil = data.pupils.find((candidate) => candidate.id === session.pupilId && candidate.consentGiven);
      if (!pupil || data.class.id !== session.classId || !round) return NextResponse.json({ error: "Pupil session is no longer active." }, { status: 401 });
      const classmateIds = new Set(data.pupils.filter((candidate) => candidate.consentGiven).map((candidate) => candidate.id));
      const checked = validateSubmission(body, pupil.id, classmateIds);
      if (!checked) return NextResponse.json({ error: "invalid_submission" }, { status: 400 });
      store.data.answers = store.data.answers.filter((answer) => !(answer.pupilId === pupil.id && answer.roundId === round.id));
      store.data.peerChoices = store.data.peerChoices.filter((choice) => !(choice.pupilId === pupil.id && choice.roundId === round.id));
      const answers: PupilAnswer[] = checked.map((answer) => ({ pupilId: pupil.id, roundId: round.id, questionId: answer.questionId, answerKey: answer.answerKey, strength: answer.strength as PupilAnswer["strength"] }));
      const choices: PeerChoice[] = body.choices!.map((selectedPupilId, index) => ({ pupilId: pupil.id, roundId: round.id, selectedPupilId, choiceOrder: (index + 1) as 1 | 2 }));
      store.data.answers.push(...answers);
      store.data.peerChoices.push(...choices);
      if (body.askedToTalk && !store.data.helpRequests.some((item) => item.pupilId === pupil.id && item.roundId === round.id)) store.data.helpRequests.push({ id: randomUUID(), pupilId: pupil.id, roundId: round.id, createdAt: new Date().toISOString() });
      const previousRound = data.rounds.filter((candidate) => candidate.number < round.number).sort((first, second) => second.number - first.number)[0];
      const signal = classifySignal({ pupilId: pupil.id, round, previousRound, answers: store.data.answers, choices: store.data.peerChoices, pupils: store.data.pupils.filter((candidate) => candidate.consentGiven), askedToTalk: body.askedToTalk, signalDate: new Date().toISOString().slice(0, 10) });
      const previousSignal = store.data.signals.find((item) => item.pupilId === pupil.id && item.roundId === round.id && item.type === "requested");
      store.data.signals = store.data.signals.filter((item) => !(item.pupilId === pupil.id && item.roundId === round.id));
      if (signal) store.data.signals.push(signal.type === "requested" && previousSignal ? previousSignal : { ...signal, id: randomUUID() });
      return NextResponse.json({ ok: true });
    }

    const db = adminDb();
    const roundId = await currentRoundId(session.classId);
    if (!roundId) return NextResponse.json({ error: "No open quiz." }, { status: 404 });
    const [roundResult, pupilResult, classPupils, questionRows, classMetadata] = await Promise.all([
      db.from("rounds").select("id,round_number,label,round_date,status").eq("id", roundId).maybeSingle(),
      db.from("pupils").select("id,consent_given").eq("id", session.pupilId).eq("class_id", session.classId).eq("consent_given", true).single(),
      db.from("pupils").select("id").eq("class_id", session.classId).eq("consent_given", true),
      db.from("questions").select("id,question_key").eq("round_id", roundId),
      db.from("classes").select("simulated").eq("id", session.classId).single(),
    ]);
    if (!roundResult.data || pupilResult.error || classMetadata.error || !classMetadata.data) return NextResponse.json({ error: "Pupil session is no longer active." }, { status: 401 });
    if (classPupils.error || questionRows.error) throw classPupils.error ?? questionRows.error;
    const round = { id: roundResult.data.id, number: roundResult.data.round_number, label: roundResult.data.label, date: roundResult.data.round_date, status: "open" as const };
    const classmateIds = new Set((classPupils.data ?? []).map((candidate) => candidate.id));
    const checked = validateSubmission(body, session.pupilId, classmateIds);
    if (!checked) return NextResponse.json({ error: "invalid_submission" }, { status: 400 });
    const questionIds = new Map((questionRows.data ?? []).map((question) => [question.question_key, question.id]));
    if (checked.some((answer) => !questionIds.has(answer.questionId))) return NextResponse.json({ error: "invalid_submission" }, { status: 400 });
    const { data: existingAnswers, error: existingError } = await db.from("answers").select("id").eq("pupil_id", session.pupilId).eq("round_id", round.id).limit(1);
    if (existingError) throw existingError;
    if (existingAnswers?.length && !classMetadata.data.simulated) return NextResponse.json({ error: "already_submitted" }, { status: 409 });
    if (existingAnswers?.length) {
      const { error: deleteChoiceError } = await db.from("peer_choices").delete().eq("pupil_id", session.pupilId).eq("round_id", round.id);
      if (deleteChoiceError) throw deleteChoiceError;
      const { error: deleteAnswerError } = await db.from("answers").delete().eq("pupil_id", session.pupilId).eq("round_id", round.id);
      if (deleteAnswerError) throw deleteAnswerError;
    }
    const now = new Date().toISOString();
    const answerRows = checked.map((answer) => ({ pupil_id: session.pupilId, round_id: round.id, question_id: questionIds.get(answer.questionId), answer_key: answer.answerKey, strength_key: answer.strength ?? null }));
    const choiceRows = body.choices!.map((selected_pupil_id, index) => ({ pupil_id: session.pupilId, round_id: round.id, selected_pupil_id, choice_order: index + 1 }));
    const { error: answerError } = await db.from("answers").insert(answerRows);
    if (answerError) throw answerError;
    const { error: choiceError } = await db.from("peer_choices").insert(choiceRows);
    if (choiceError) {
      await db.from("answers").delete().eq("pupil_id", session.pupilId).eq("round_id", round.id);
      throw choiceError;
    }

    const [allAnswersResult, allChoicesResult, previousRoundResult] = await Promise.all([
      db.from("answers").select("pupil_id,round_id,question_id,answer_key,strength_key").eq("round_id", round.id),
      db.from("peer_choices").select("pupil_id,round_id,selected_pupil_id,choice_order").eq("round_id", round.id),
      db.from("rounds").select("id,round_number,label,round_date,status").eq("class_id", session.classId).lt("round_number", round.number).order("round_number", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (allAnswersResult.error || allChoicesResult.error || previousRoundResult.error) throw allAnswersResult.error ?? allChoicesResult.error ?? previousRoundResult.error;
    const answerKeyById = new Map((questionRows.data ?? []).map((question) => [question.id, question.question_key]));
    const allAnswers: PupilAnswer[] = (allAnswersResult.data ?? []).filter((answer) => answerKeyById.has(answer.question_id)).map((answer) => ({ pupilId: answer.pupil_id, roundId: answer.round_id, questionId: answerKeyById.get(answer.question_id)!, answerKey: answer.answer_key, strength: answer.strength_key as PupilAnswer["strength"] }));
    const allChoices: PeerChoice[] = (allChoicesResult.data ?? []).map((choice) => ({ pupilId: choice.pupil_id, roundId: choice.round_id, selectedPupilId: choice.selected_pupil_id, choiceOrder: choice.choice_order as 1 | 2 }));
    if (body.askedToTalk) {
      const { error } = await db.from("help_requests").upsert({ pupil_id: session.pupilId, round_id: round.id }, { onConflict: "pupil_id,round_id" });
      if (error) throw error;
    }
    const [helpRequestResult, existingSignalResult] = await Promise.all([
      db.from("help_requests").select("id").eq("pupil_id", session.pupilId).eq("round_id", round.id).maybeSingle(),
      db.from("signals").select("id,signal_type").eq("pupil_id", session.pupilId).eq("round_id", round.id).maybeSingle(),
    ]);
    if (helpRequestResult.error || existingSignalResult.error) throw helpRequestResult.error ?? existingSignalResult.error;
    const previousRound = previousRoundResult.data ? { id: previousRoundResult.data.id, number: previousRoundResult.data.round_number, label: previousRoundResult.data.label, date: previousRoundResult.data.round_date, status: previousRoundResult.data.status } : undefined;
    if (previousRound) {
      const { data: previousQuestions, error: previousQuestionsError } = await db.from("questions").select("id,question_key").eq("round_id", previousRound.id);
      if (previousQuestionsError) throw previousQuestionsError;
      for (const question of previousQuestions ?? []) answerKeyById.set(question.id, question.question_key);
      const { data: previousAnswers, error } = await db.from("answers").select("pupil_id,round_id,question_id,answer_key,strength_key").eq("round_id", previousRound.id);
      if (error) throw error;
      allAnswers.push(...(previousAnswers ?? []).filter((answer) => answerKeyById.has(answer.question_id)).map((answer) => ({ pupilId: answer.pupil_id, roundId: answer.round_id, questionId: answerKeyById.get(answer.question_id)!, answerKey: answer.answer_key, strength: answer.strength_key as PupilAnswer["strength"] })));
    }
    const allPupils = (classPupils.data ?? []).map((candidate) => ({ id: candidate.id, firstName: "", accessCodeHash: "", consentGiven: true }));
    const signal = classifySignal({ pupilId: session.pupilId, round, previousRound, answers: allAnswers, choices: allChoices, pupils: allPupils, askedToTalk: body.askedToTalk || Boolean(helpRequestResult.data), signalDate: new Date().toISOString().slice(0, 10) });
    if (signal && !(signal.type === "requested" && existingSignalResult.data?.signal_type === "requested")) {
      const { error } = await db.from("signals").upsert({ pupil_id: session.pupilId, round_id: round.id, signal_type: signal.type, deadline: signal.deadline, followed_up_at: null }, { onConflict: "pupil_id,round_id" });
      if (error) throw error;
    } else if (classMetadata.data.simulated) {
      const { error } = await db.from("signals").delete().eq("pupil_id", session.pupilId).eq("round_id", round.id);
      if (error) throw error;
    }
    return NextResponse.json({ ok: true, savedAt: now });
  } catch {
    return NextResponse.json({ error: "submit_failed" }, { status: 500 });
  }
}

async function currentRoundId(classId: string): Promise<string | null> {
  const db = adminDb();
  const { data } = await db.from("rounds").select("id").eq("class_id", classId).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
  return data?.id ?? null;
}
