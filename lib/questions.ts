import type { Language, QuizOption, QuizQuestion, Strength } from "@/lib/types";

export type SubmittedAnswer = { questionId: string; answerKey: string };
export type CheckedAnswer = { questionId: string; answerKey: string; strength?: Strength };

export function validateQuizAnswers(
  answers: SubmittedAnswer[] | undefined,
  choices: string[] | undefined,
  pupilId: string,
  classmateIds: Set<string>,
  questions: Pick<QuizQuestion, "id" | "kind" | "options">[],
): CheckedAnswer[] | null {
  const answerable = questions.filter((question) => question.kind !== "choice");
  const expectedIds = new Set(answerable.map((question) => question.id));
  if (expectedIds.size !== answerable.length || !Array.isArray(answers) || answers.length !== expectedIds.size || !Array.isArray(choices) || choices.length !== 2) return null;
  if (answers.some((answer) => !answer || typeof answer.questionId !== "string" || typeof answer.answerKey !== "string") || choices.some((id) => typeof id !== "string")) return null;
  if (new Set(answers.map((answer) => answer.questionId)).size !== expectedIds.size) return null;
  if (answers.some((answer) => !expectedIds.has(answer.questionId))) return null;
  if (new Set(choices).size !== 2 || choices.some((id) => !classmateIds.has(id) || id === pupilId)) return null;

  const checked: CheckedAnswer[] = [];
  for (const answer of answers) {
    const question = answerable.find((item) => item.id === answer.questionId);
    const option = question && allOptions(question.options).find((candidate) => candidate.id === answer.answerKey);
    if (!option) return null;
    if (question.kind === "belonging" && !["always", "sometimes", "rarely", "prefer_not"].includes(answer.answerKey)) return null;
    checked.push({ questionId: answer.questionId, answerKey: answer.answerKey, strength: option.strength });
  }
  return checked;
}

export function allOptions(options: Partial<Record<Language, QuizOption[]>> | undefined): QuizOption[] {
  return options ? Object.values(options).flatMap((items) => items ?? []) : [];
}
