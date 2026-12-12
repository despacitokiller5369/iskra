import { NextResponse } from "next/server";
import { cloneDemoData, adminDb, ensureCurrentRound } from "@/lib/server/repository";
import { requirePupil } from "@/lib/server/session";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";
import type { Language } from "@/lib/types";

const locales = { mk, sq, tr };
type QuizDefinition = { id: string; kind: string; prompt: string; answers: { id: string; label: string; strength?: string }[] };

function hideStrengthKeys(question: QuizDefinition) {
  return { ...question, answers: question.answers.map(({ strength: _strength, ...answer }) => answer) };
}

export async function GET(request: Request) {
  const session = await requirePupil();
  if (!session) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const language = new URL(request.url).searchParams.get("lang") as Language;
  const locale = language && Object.hasOwn(locales, language) ? locales[language] : mk;
  const quiz: QuizDefinition[] = locale.quizQuestions;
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
        questions: quiz.map((question) => ({ ...hideStrengthKeys(question), prompt: data.questions.find((item) => item.id === question.id)?.content?.[language] || question.prompt })),
        classmates: data.pupils.filter((candidate) => candidate.id !== pupil.id && candidate.consentGiven).map(({ id, firstName }) => ({ id, firstName })),
      });
    }
    const db = adminDb();
    const round = await ensureCurrentRound(session.classId);
    if (!round) return NextResponse.json({ error: "No open quiz." }, { status: 404 });
    const [pupilResult, classResult, questionResult, answerResult, classMetadata] = await Promise.all([
      db.from("pupils").select("id,first_name,consent_given").eq("id", session.pupilId).eq("class_id", session.classId).eq("consent_given", true).single(),
      db.from("pupils").select("id,first_name").eq("class_id", session.classId).eq("consent_given", true),
      db.from("questions").select("question_key,content_json").eq("round_id", round.id).order("position"),
      db.from("answers").select("id").eq("pupil_id", session.pupilId).eq("round_id", round.id).limit(1),
      db.from("classes").select("simulated").eq("id", session.classId).single(),
    ]);
    if (pupilResult.error || classResult.error || questionResult.error || answerResult.error || classMetadata.error) return NextResponse.json({ error: "Pupil session is no longer active." }, { status: 401 });
    const customPrompts = new Map((questionResult.data ?? []).map((question) => [question.question_key, question.content_json]));
    const questions = quiz.map((question) => {
      const promptMap = customPrompts.get(question.id) as Record<string, string> | undefined;
      return { ...hideStrengthKeys(question), prompt: promptMap?.[language] || promptMap?.mk || question.prompt };
    });
    return NextResponse.json({
      pupil: { id: pupilResult.data.id, firstName: pupilResult.data.first_name },
      round: { id: round.id, number: round.round_number },
      questions,
      classmates: (classResult.data ?? []).filter((pupil) => pupil.id !== session.pupilId).map(({ id, first_name }) => ({ id, firstName: first_name })),
      submitted: Boolean(answerResult.data?.length) && !classMetadata.data.simulated,
    });
  } catch {
    return NextResponse.json({ error: "Could not load quiz." }, { status: 500 });
  }
}
