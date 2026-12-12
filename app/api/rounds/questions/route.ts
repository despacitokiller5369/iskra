import { NextResponse } from "next/server";
import type { Language } from "@/lib/types";
import { adminDb, getClassForPedagogue, getDemoStore } from "@/lib/server/repository";
import { requirePedagogue } from "@/lib/server/session";
import { parseJsonObjectBody } from "@/lib/server/request";

const languages = new Set<Language>(["mk", "sq", "tr"]);

export async function PATCH(request: Request) {
  const role = await requirePedagogue();
  if (!role) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const body = await parseJsonObjectBody<{ language: Language; questions?: { id: string; prompt: string }[] }>(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const { language, questions } = body;
  if (!languages.has(language) || !Array.isArray(questions) || questions.length !== 10 || questions.some((question) => typeof question.prompt !== "string" || !question.prompt.trim() || question.prompt.length > 240)) return NextResponse.json({ error: "invalid_questions" }, { status: 400 });
  if (role.demo) {
    const currentRound = [...getDemoStore().data.rounds].reverse().find((round) => round.status === "open");
    if (currentRound && getDemoStore().data.answers.some((answer) => answer.roundId === currentRound.id)) return NextResponse.json({ error: "questions_locked" }, { status: 409 });
    const current = getDemoStore().data.questions.filter((question) => question.kind !== "choice");
    if (questions.some((question) => !current.some((item) => item.id === question.id && item.editable))) return NextResponse.json({ error: "invalid_questions" }, { status: 400 });
    for (const edit of questions) {
      const question = current.find((item) => item.id === edit.id)!;
      question.content ??= {};
      question.content[language] = edit.prompt.trim();
    }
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
    const { data: existing, error: lookupError } = await db.from("questions").select("id,question_key,content_json,editable").eq("round_id", round.id);
    if (lookupError) throw lookupError;
    if (questions.some((edit) => !existing?.some((question) => question.question_key === edit.id && question.editable))) return NextResponse.json({ error: "invalid_questions" }, { status: 400 });
    for (const edit of questions) {
      const question = existing!.find((item) => item.question_key === edit.id)!;
      const content = { ...(question.content_json as Record<string, string>), [language]: edit.prompt.trim() };
      const { error } = await db.from("questions").update({ content_json: content }).eq("id", question.id);
      if (error) throw error;
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save questions." }, { status: 500 });
  }
}
