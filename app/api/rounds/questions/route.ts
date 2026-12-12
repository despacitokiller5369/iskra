import { NextResponse } from "next/server";
import type { Language, QuizOption, QuizQuestion } from "@/lib/types";
import { adminDb, getClassForPedagogue, getDemoStore } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";

const languages: Language[] = ["mk", "sq", "tr"];
const locales = { mk, sq: sq as typeof mk, tr: tr as typeof mk };
const coreQuestions = mk.quizQuestions.filter((question) => question.kind !== "choice");
const coreIds = new Set(coreQuestions.map((question) => question.id));
const presetQuestions = new Map(mk.questionBank.map((question) => [question.id, question]));
const maximumAnswerableQuestions = 28;
const maximumTotalQuestions = 30;

type DraftQuestion = {
  id: string;
  kind: "situation" | "belonging" | "custom";
  content: Record<Language, string>;
  options?: Record<Language, QuizOption[]>;
};

type SavedQuestion = {
  id: string;
  kind: QuizQuestion["kind"];
  content: Record<Language, string>;
  options: Record<Language, QuizOption[]>;
  editable: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function localizedPrompts(value: unknown): value is Record<Language, string> {
  return isRecord(value) && languages.every((language) => typeof value[language] === "string" && value[language].trim().length > 0 && value[language].length <= 240);
}

function localizedOptions(value: unknown): value is Record<Language, QuizOption[]> {
  if (!isRecord(value)) return false;
  const optionLists = languages.map((language) => value[language]);
  if (!optionLists.every((items) => Array.isArray(items) && items.length >= 2 && items.length <= 6)) return false;
  const first = optionLists[0] as unknown[];
  const ids = first.map((option) => isRecord(option) ? option.id : undefined);
  if (ids.some((id) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) || new Set(ids).size !== ids.length) return false;
  return optionLists.every((items) => {
    const options = items as unknown[];
    return options.length === ids.length && options.every((option, index) => isRecord(option) && option.id === ids[index] && typeof option.label === "string" && option.label.trim().length > 0 && option.label.length <= 120 && option.strength === undefined);
  });
}

function parseDrafts(value: unknown): DraftQuestion[] | null {
  if (!Array.isArray(value) || value.length < coreIds.size || value.length > maximumAnswerableQuestions) return null;
  const result: DraftQuestion[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || !localizedPrompts(item.content)) return null;
    const id = item.id;
    if (coreIds.has(id)) {
      const template = coreQuestions.find((question) => question.id === id)!;
      if (item.kind !== template.kind) return null;
      result.push({ id, kind: template.kind as DraftQuestion["kind"], content: item.content });
      continue;
    }
    if (presetQuestions.has(id)) {
      if (item.kind !== "belonging") return null;
      result.push({ id, kind: "belonging", content: item.content });
      continue;
    }
    if (!/^custom-[a-zA-Z0-9-]{8,64}$/.test(id) || item.kind !== "custom" || !localizedOptions(item.options)) return null;
    result.push({ id, kind: "custom", content: item.content, options: item.options });
  }
  const ids = new Set(result.map((question) => question.id));
  if (ids.size !== result.length || [...coreIds].some((id) => !ids.has(id))) return null;
  return result;
}

function makeSavedQuestions(drafts: DraftQuestion[]): SavedQuestion[] {
  return drafts.map((draft) => {
    if (coreIds.has(draft.id)) {
      return {
        id: draft.id,
        kind: draft.kind,
        content: draft.content,
        options: Object.fromEntries(languages.map((language) => {
          const question = locales[language].quizQuestions.find((item) => item.id === draft.id)!;
          return [language, question.answers.map((answer) => ({ ...answer }))];
        })) as Record<Language, QuizOption[]>,
        editable: true,
      };
    }
    if (presetQuestions.has(draft.id)) {
      return {
        id: draft.id,
        kind: "belonging",
        content: Object.fromEntries(languages.map((language) => [language, locales[language].questionBank.find((question) => question.id === draft.id)!.prompt])) as Record<Language, string>,
        options: Object.fromEntries(languages.map((language) => {
          const question = locales[language].quizQuestions.find((item) => item.id === "belonging1")!;
          return [language, question.answers.map((answer) => ({ ...answer }))];
        })) as Record<Language, QuizOption[]>,
        editable: true,
      };
    }
    return { id: draft.id, kind: "custom", content: draft.content, options: draft.options!, editable: true };
  });
}

function choiceQuestionRows(positionStart: number) {
  return locales.mk.quizQuestions.filter((question) => question.kind === "choice").map((question, offset) => ({
    id: question.id,
    kind: "choice" as const,
    content: Object.fromEntries(languages.map((language) => [language, locales[language].quizQuestions.find((item) => item.id === question.id)!.prompt])) as Record<Language, string>,
    options: Object.fromEntries(languages.map((language) => [language, locales[language].quizQuestions.find((item) => item.id === question.id)!.answers.map((answer) => ({ ...answer }))])) as Record<Language, QuizOption[]>,
    editable: false,
    position: positionStart + offset,
  }));
}

export async function PATCH(request: Request) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await parseJsonObjectBody<{ questions?: unknown }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const drafts = parseDrafts(body.questions);
  if (!drafts) return NextResponse.json({ error: "invalid_questions" }, { status: 400 });
  const savedQuestions = makeSavedQuestions(drafts);

  if (role.demo) {
    const store = getDemoStore();
    const currentRound = [...store.data.rounds].reverse().find((round) => round.status === "open");
    if (!currentRound) return NextResponse.json({ error: "No open round." }, { status: 409 });
    if (store.data.answers.some((answer) => answer.roundId === currentRound.id)) return NextResponse.json({ error: "questions_locked" }, { status: 409 });
    const editableQuestions = savedQuestions.map((question, index) => ({
      id: question.id,
      kind: question.kind,
      position: index + 1,
      promptKey: question.id,
      editable: question.editable,
      content: question.content,
      options: question.options,
    }));
    const choices = choiceQuestionRows(editableQuestions.length + 1).map((question) => ({
      id: question.id,
      kind: question.kind,
      position: question.position,
      promptKey: question.id,
      editable: question.editable,
      content: question.content,
      options: question.options,
    }));
    store.data.questions = [...editableQuestions, ...choices];
    return NextResponse.json({ ok: true });
  }

  try {
    const classRow = await getClassForPedagogue(role.userId!);
    const db = adminDb();
    const { data: round } = await db.from("rounds").select("id").eq("class_id", classRow.id).eq("status", "open").order("round_number", { ascending: false }).limit(1).maybeSingle();
    if (!round) return NextResponse.json({ error: "No open round." }, { status: 409 });
    const { data: answers, error: answersError } = await db.from("answers").select("id").eq("round_id", round.id).limit(1);
    if (answersError) throw answersError;
    if (answers?.length) return NextResponse.json({ error: "questions_locked" }, { status: 409 });
    const { data: existing, error: lookupError } = await db.from("questions").select("id,question_key,kind,position").eq("round_id", round.id);
    if (lookupError) throw lookupError;

    const desiredIds = new Set(savedQuestions.map((question) => question.id));
    const removedIds = (existing ?? []).filter((question) => question.kind !== "choice" && !desiredIds.has(question.question_key)).map((question) => question.question_key);
    if (removedIds.length) {
      const { error } = await db.from("questions").delete().eq("round_id", round.id).in("question_key", removedIds);
      if (error) throw error;
    }

    const keptRows = (existing ?? []).filter((question) => question.kind === "choice" || desiredIds.has(question.question_key));
    const byKey = new Map(keptRows.map((question) => [question.question_key, question]));
    const occupiedPositions = new Set(keptRows.map((question) => question.position));
    const inserts: Record<string, unknown>[] = [];
    for (const question of savedQuestions) {
      const current = byKey.get(question.id);
      const values = {
        content_json: question.content,
        options_json: question.options,
        kind: question.kind,
        editable: true,
      };
      if (current) {
        const { error } = await db.from("questions").update(values).eq("id", current.id);
        if (error) throw error;
      } else {
        let position = 1;
        while (occupiedPositions.has(position) && position <= maximumTotalQuestions) position += 1;
        if (position > maximumTotalQuestions) return NextResponse.json({ error: "max_questions" }, { status: 400 });
        occupiedPositions.add(position);
        inserts.push({ class_id: classRow.id, round_id: round.id, question_key: question.id, position, ...values });
      }
    }
    if (inserts.length) {
      const { error } = await db.from("questions").insert(inserts);
      if (error) throw error;
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save questions." }, { status: 500 });
  }
}
