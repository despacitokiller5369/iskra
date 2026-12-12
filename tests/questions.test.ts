import { describe, expect, it } from "vitest";
import { validateQuizAnswers } from "@/lib/questions";
import type { QuizQuestion } from "@/lib/types";

const questions: QuizQuestion[] = [
  {
    id: "belonging5",
    kind: "belonging",
    position: 11,
    promptKey: "belonging5",
    editable: true,
    options: {
      mk: ["always", "sometimes", "rarely", "prefer_not"].map((id) => ({ id, label: id })),
      sq: ["always", "sometimes", "rarely", "prefer_not"].map((id) => ({ id, label: id })),
      tr: ["always", "sometimes", "rarely", "prefer_not"].map((id) => ({ id, label: id })),
    },
  },
  {
    id: "custom-a1b2c3d4",
    kind: "custom",
    position: 12,
    promptKey: "custom-a1b2c3d4",
    editable: true,
    options: {
      mk: [{ id: "option-one", label: "Option one" }, { id: "option-two", label: "Option two" }],
    },
  },
  { id: "firstChoice", kind: "choice", position: 13, promptKey: "firstChoice", editable: false },
  { id: "secondChoice", kind: "choice", position: 14, promptKey: "secondChoice", editable: false },
];
const classmates = new Set(["pupil-a", "pupil-b", "pupil-c"]);
const choices = ["pupil-b", "pupil-c"];

describe("dynamic quiz answers", () => {
  it("accepts answers for belonging and custom questions without scoring custom answers", () => {
    const checked = validateQuizAnswers([
      { questionId: "belonging5", answerKey: "rarely" },
      { questionId: "custom-a1b2c3d4", answerKey: "option-two" },
    ], choices, "pupil-a", classmates, questions);

    expect(checked).toEqual([
      { questionId: "belonging5", answerKey: "rarely", strength: undefined },
      { questionId: "custom-a1b2c3d4", answerKey: "option-two", strength: undefined },
    ]);
  });

  it("rejects missing, extra, duplicate, or invalid answers", () => {
    expect(validateQuizAnswers([{ questionId: "belonging5", answerKey: "always" }], choices, "pupil-a", classmates, questions)).toBeNull();
    expect(validateQuizAnswers([
      { questionId: "belonging5", answerKey: "always" },
      { questionId: "custom-a1b2c3d4", answerKey: "unknown" },
    ], choices, "pupil-a", classmates, questions)).toBeNull();
    expect(validateQuizAnswers([
      { questionId: "belonging5", answerKey: "always" },
      { questionId: "belonging5", answerKey: "rarely" },
    ], choices, "pupil-a", classmates, questions)).toBeNull();
    expect(validateQuizAnswers([
      { questionId: "belonging5", answerKey: "always" },
      { questionId: "custom-a1b2c3d4", answerKey: "option-one" },
      { questionId: "another", answerKey: "anything" },
    ], choices, "pupil-a", classmates, questions)).toBeNull();
  });

  it("requires two distinct classmate choices", () => {
    const answers = [
      { questionId: "belonging5", answerKey: "always" },
      { questionId: "custom-a1b2c3d4", answerKey: "option-one" },
    ];
    expect(validateQuizAnswers(answers, ["pupil-b", "pupil-b"], "pupil-a", classmates, questions)).toBeNull();
    expect(validateQuizAnswers(answers, ["pupil-a", "pupil-b"], "pupil-a", classmates, questions)).toBeNull();
  });
});
