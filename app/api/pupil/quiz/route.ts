import { NextResponse } from "next/server";
import { cloneDemoData, adminDb, ensureCurrentRound } from "@/lib/server/repository";
import { requirePupil } from "@/lib/server/session";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";
import type { Language, QuizQuestion } from "@/lib/types";

const locales = { mk, sq, tr };
type QuizDefinition = { id: string; kind: string; prompt: string; answers: { id: string; label: string; strength?: string }[] };

function hideStrengthKeys(question: QuizDefinition) {
  return { ...question, answers: question.answers.map(({ strength: _strength, ...answer }) => answer) };
}

export async function GET(request: Request) {
  const session = await requirePupil();
  if (!session) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const requestedLanguage = new URL(request.url).searchParams.get("lang");
  const language = requestedLanguage && Object.hasOwn(locales, requestedLanguage) ? requestedLanguage as Language : "mk";
  const locale = locales[language];
  const choiceQuestions: QuizDefinition[] = locale.quizQuestions.filter((question) => question.kind === "choice");
  const mapQuestion = (question: Pick<QuizQuestion, "id" | "kind" | "content" | "options">): QuizDefinition => ({
    id: question.id,
    kind: question.kind,
    prompt: question.content?.[language] || question.content?.mk || "",
    answers: (question.options?.[language] || question.options?.mk || []).map((answer) => ({ ...answer })),
  });
  try {
    if (session.mode === "demo") {
      const data = cloneDemoData();
      const pupil = data.pupils.find((candidate) => candidate.id === session.pupilId && candidate.consentGiven);
      const round = data.rounds.find((candidate) => candidate.status === "open");
      if (!pupil || data.class.id !== session.classId) return NextResponse.json({ error: "Pupil session is no longer active." }, { status: 401 });
      if (!round) return NextResponse.json({ error: "No open quiz." }, { status: 404 });
      return NextResponse.json({
        pupil: { id: pupil.id, firstName: pupil.firstName },
        round: { id: round.id, number: round.number },
        questions: [
          ...data.questions.filter((question) => question.kind !== "choice").sort((first, second) => first.position - second.position).map((question) => hideStrengthKeys(mapQuestion(question))),
          ...choiceQuestions.map((question) => hideStrengthKeys(question)),
        ],
        classmates: data.pupils.filter((candidate) => candidate.id !== pupil.id && candidate.consentGiven).map(({ id, firstName }) => ({ id, firstName })),
      });
    }
    const db = adminDb();
    const round = await ensureCurrentRound(session.classId);
    if (!round) return NextResponse.json({ error: "No open quiz." }, { status: 404 });
    const [pupilResult, classResult, questionResult, answerResult, classMetadata] = await Promise.all([
      db.from("pupils").select("id,first_name,consent_given").eq("id", session.pupilId).eq("class_id", session.classId).eq("consent_given", true).single(),
      db.from("pupils").select("id,first_name").eq("class_id", session.classId).eq("consent_given", true),
      db.from("questions").select("question_key,kind,position,content_json,options_json").eq("round_id", round.id).order("position"),
      db.from("answers").select("id").eq("pupil_id", session.pupilId).eq("round_id", round.id).limit(1),
      db.from("classes").select("simulated").eq("id", session.classId).single(),
    ]);
    if (pupilResult.error || classResult.error || questionResult.error || answerResult.error || classMetadata.error) return NextResponse.json({ error: "Pupil session is no longer active." }, { status: 401 });
    const questions = (questionResult.data ?? [])
      .filter((question) => question.kind !== "choice")
      .map((question) => mapQuestion({
        id: question.question_key,
        kind: question.kind as QuizQuestion["kind"],
        content: question.content_json as QuizQuestion["content"],
        options: question.options_json as QuizQuestion["options"],
      }))
      .map(hideStrengthKeys);
    return NextResponse.json({
      pupil: { id: pupilResult.data.id, firstName: pupilResult.data.first_name },
      round: { id: round.id, number: round.round_number },
      questions: [...questions, ...choiceQuestions.map((question) => hideStrengthKeys(question))],
      classmates: (classResult.data ?? []).filter((pupil) => pupil.id !== session.pupilId).map(({ id, first_name }) => ({ id, firstName: first_name })),
      submitted: Boolean(answerResult.data?.length) && !classMetadata.data.simulated,
    });
  } catch {
    return NextResponse.json({ error: "Could not load quiz." }, { status: 500 });
  }
}
