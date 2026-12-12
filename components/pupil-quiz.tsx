"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";
import { getLanguage, setLanguage, useLanguage } from "@/lib/language";
import type { Language } from "@/lib/types";

type Copy = typeof mk;
type QuizItem = { id: string; kind: "situation" | "belonging" | "choice" | "custom"; prompt: string; answers: { id: string; label: string; strength?: string }[] };
type QuizData = { pupil: { id: string; firstName: string }; round: { id: string; number: number }; questions: QuizItem[]; classmates: { id: string; firstName: string }[]; submitted?: boolean };
const translations: Record<Language, Copy> = { mk, sq: sq as Copy, tr: tr as Copy };

function Icon({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5 14.2 9.8 20.5 12l-6.3 2.2L12 20.5l-2.2-6.3L3.5 12l6.3-2.2L12 3.5Z" /></svg>;
}

export default function PupilQuiz() {
  const language = useLanguage();
  const [phase, setPhase] = useState<"login" | "notice" | "quiz" | "review" | "complete">("login");
  const [classCode, setClassCode] = useState(mk.quiz.demoClassCode);
  const [personalCode, setPersonalCode] = useState(mk.quiz.demoPersonalCode);
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [askedToTalk, setAskedToTalk] = useState(false);
  const [talkStatus, setTalkStatus] = useState<"sent" | "error" | null>(null);
  const [error, setError] = useState("");
  const [exitError, setExitError] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const copy = translations[language];

  const fetchQuiz = useCallback(async (nextLanguage: Language) => {
    const response = await fetch(`/api/pupil/quiz?lang=${nextLanguage}`, { cache: "no-store" });
    if (!response.ok) throw new Error("quiz_unavailable");
    const result = await response.json() as QuizData;
    setQuiz(result);
    return result;
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    const loadSession = async () => {
      const response = await fetch("/api/auth/session", { cache: "no-store" });
      const session = await response.json() as { role: string | null };
      if (session.role === "pupil") {
        try { const existingQuiz = await fetchQuiz(getLanguage()); setPhase(existingQuiz.submitted ? "complete" : "notice"); } catch { setPhase("login"); }
      }
    };
    void loadSession();
  }, [fetchQuiz]);

  const changeLanguage = async (nextLanguage: Language) => {
    setLanguage(nextLanguage);
    if (quiz) {
      try { await fetchQuiz(nextLanguage); } catch { setError(copy.quiz.offline); }
    }
  };

  const signIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/pupil/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ classCode, personalCode }) });
      if (!response.ok) {
        setError(`${copy.quiz.invalidCode} ${copy.quiz.consentRequired}`);
        return;
      }
      const nextQuiz = await fetchQuiz(language);
      setResponses({});
      setCurrentQuestion(0);
      setAskedToTalk(false);
      setTalkStatus(null);
      setPhase(nextQuiz.submitted ? "complete" : "notice");
    } catch {
      setError(copy.common.error);
    } finally {
      setBusy(false);
    }
  };

  const requestTalk = async () => {
    try {
      const response = await fetch("/api/pupil/talk", { method: "POST" });
      if (response.ok) {
        setAskedToTalk(true);
        setTalkStatus("sent");
      } else setTalkStatus("error");
    } catch {
      setTalkStatus("error");
    }
  };

  const questions: QuizItem[] = quiz?.questions ?? copy.quizQuestions as unknown as QuizItem[];
  const question = questions[currentQuestion];
  const choiceOne = responses.firstChoice;
  const canContinue = question ? Boolean(responses[question.id]) : false;

  const submit = async () => {
    if (!quiz || !question || !canContinue) return;
    if (currentQuestion < questions.length - 1) {
      setCurrentQuestion(currentQuestion + 1);
      return;
    }
    setPhase("review");
  };

  const submitAnswers = async () => {
    if (!quiz) return;
    setBusy(true);
    setError("");
    try {
      const answers = questions.filter((item) => item.kind !== "choice").map((item) => ({ questionId: item.id, answerKey: responses[item.id] }));
      const response = await fetch("/api/pupil/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers, choices: [responses.firstChoice, responses.secondChoice], askedToTalk }) });
      if (response.ok) setPhase("complete");
      else setError(response.status === 409 ? copy.quiz.alreadyCompleted : copy.common.error);
    } catch {
      setError(copy.common.error);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    try { await fetch("/api/auth/logout", { method: "POST" }); } catch {}
    setQuiz(null);
    setPhase("login");
    setResponses({});
    setCurrentQuestion(0);
    setAskedToTalk(false);
    setTalkStatus(null);
    setError("");
  };

  const returnToDashboard = async () => {
    setLeaving(true);
    setExitError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("logout_failed");
      window.location.replace("/");
    } catch {
      setExitError(copy.common.error);
      setLeaving(false);
    }
  };

  const questionCount = questions.length;
  const progress = question ? ((currentQuestion + 1) / questionCount) * 100 : 0;
  return <main className="pupil-page"><div className="quiz-shell">
    <header className="quiz-top"><Link href="/pupil" className="brand" style={{ padding: 0, textDecoration: "none" }}><span className="brand-mark"><Icon size={21} /></span><span className="brand-name">{copy.brand}</span></Link><div className="quiz-top-actions"><button type="button" className="button secondary small quiz-dashboard-button" onClick={() => void returnToDashboard()} disabled={leaving}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7" /></svg>{leaving ? copy.common.loading : copy.quiz.backDashboard}</button><select className="select quiz-language" aria-label={copy.quiz.language} value={language} onChange={(event) => void changeLanguage(event.target.value as Language)}>{(["mk", "sq", "tr"] as Language[]).map((key) => <option key={key} value={key}>{translations[key].meta.languageName}</option>)}</select></div></header>
    {exitError && <p className="quiz-exit-error" role="alert">{exitError}</p>}
    <section className="quiz-card">
      {phase === "login" && <>
        <h1>{copy.quiz.title}</h1><p className="quiz-intro">{copy.quiz.enterCodes}</p><div className="notice-box access-notice">{copy.quiz.sharingNotice}</div>
        <form className="login-fields" onSubmit={(event) => void signIn(event)}><div><label className="field-label" htmlFor="class-code">{copy.quiz.classCode}</label><input id="class-code" className="input" autoComplete="off" autoCapitalize="characters" value={classCode} onChange={(event) => setClassCode(event.target.value)} required /></div><div><label className="field-label" htmlFor="personal-code">{copy.quiz.personalCode}</label><input id="personal-code" className="input" autoComplete="one-time-code" autoCapitalize="characters" value={personalCode} onChange={(event) => setPersonalCode(event.target.value)} required /></div>{error && <p className="login-error">{error}</p>}<button className="button" type="submit" disabled={busy}>{busy ? copy.common.loading : copy.quiz.continue}<Icon size={15} /></button></form>
      </>}
      {phase === "notice" && <>
        <div className="eyebrow">{copy.quiz.pupilName}: {quiz?.pupil.firstName}</div><h1>{copy.quiz.title}</h1><div className="notice-box">{copy.quiz.sharingNotice}</div>{error && <p className="login-error">{error}</p>}<button className="button" style={{ width: "100%" }} onClick={() => setPhase("quiz")}>{copy.quiz.start}<Icon size={15} /></button>
        <button className="quiz-talk" onClick={() => void requestTalk()}><Icon size={16} />{copy.quiz.talk}</button>{talkStatus === "sent" && <div className="signal-meta" style={{ textAlign: "center", marginTop: 8 }}>{copy.quiz.talkSent}</div>}{talkStatus === "error" && <div className="login-error" style={{ textAlign: "center", marginTop: 8 }}>{copy.quiz.requestNotSent}</div>}
      </>}
      {phase === "quiz" && question && <>
        <div className="quiz-progress-label"><span>{fillQuestionCount(copy.quiz.questionOf, currentQuestion + 1, questionCount)}</span><span>{Math.round(progress)}%</span></div><div className="quiz-progress" aria-label={copy.quiz.questionOf}><span style={{ width: `${progress}%` }} /></div>
        <h1 className="quiz-question">{question.prompt}</h1>
        {question.kind === "choice" ? <div><label className="field-label" htmlFor={`choice-${question.id}`}>{question.id === "firstChoice" ? copy.quiz.chooseFirst : copy.quiz.chooseSecond}</label><select className="select choice-select" id={`choice-${question.id}`} value={responses[question.id] ?? ""} onChange={(event) => setResponses((previous) => ({ ...previous, [question.id]: event.target.value, ...(question.id === "firstChoice" && previous.secondChoice === event.target.value ? { secondChoice: "" } : {}) }))} required><option value="">{copy.quiz.choosePlaceholder}</option>{quiz?.classmates.filter((pupil) => question.id !== "secondChoice" || pupil.id !== choiceOne).map((pupil) => <option key={pupil.id} value={pupil.id}>{pupil.firstName}</option>)}</select></div> : <div className="quiz-options">{question.answers.map((answer) => <button type="button" key={answer.id} className={`quiz-option ${responses[question.id] === answer.id ? "selected" : ""}`} aria-pressed={responses[question.id] === answer.id} onClick={() => setResponses({ ...responses, [question.id]: answer.id })}>{answer.label}</button>)}</div>}
        {error && <p className="login-error" style={{ marginTop: 12 }}>{error}</p>}
        <div className="quiz-footer quiz-footer-split">{currentQuestion > 0 ? <button className="button secondary" onClick={() => setCurrentQuestion(currentQuestion - 1)}>{copy.quiz.previous}</button> : <span /> }<button className="button" disabled={!canContinue || busy} onClick={() => void submit()}>{currentQuestion === questions.length - 1 ? copy.quiz.reviewAnswers : copy.quiz.next}<Icon size={15} /></button></div>
        <button className="quiz-talk" onClick={() => void requestTalk()}><Icon size={16} />{copy.quiz.talk}</button>{talkStatus === "sent" && <div className="signal-meta" style={{ textAlign: "center", marginTop: 8 }}>{copy.quiz.talkSent}</div>}{talkStatus === "error" && <div className="login-error" style={{ textAlign: "center", marginTop: 8 }}>{copy.quiz.requestNotSent}</div>}
      </>}
      {phase === "review" && <>
        <div className="eyebrow">{copy.quiz.reviewAnswers}</div><h1 className="quiz-question review-heading">{copy.quiz.reviewTitle}</h1><p className="quiz-intro">{copy.quiz.sharingNotice}</p>
        <div className="review-answer-list">{questions.map((item, index) => {
          const answerLabel = item.kind === "choice"
            ? quiz?.classmates.find((pupil) => pupil.id === responses[item.id])?.firstName ?? ""
            : item.answers.find((answer) => answer.id === responses[item.id])?.label ?? "";
          return <article className="review-answer" key={item.id}><div className="review-answer-heading"><span>{fillQuestionCount(copy.quiz.questionOf, index + 1, questionCount)}</span><button className="button secondary small" onClick={() => { setCurrentQuestion(index); setPhase("quiz"); }}>{copy.quiz.editAnswer}</button></div><h2>{item.prompt}</h2><p>{answerLabel}</p></article>;
        })}</div>
        {error && <p className="login-error" style={{ marginTop: 12 }}>{error}</p>}
        <div className="quiz-footer quiz-footer-split"><button className="button secondary" onClick={() => { setCurrentQuestion(questions.length - 1); setPhase("quiz"); }}>{copy.quiz.back}</button><button className="button" disabled={busy} onClick={() => void submitAnswers()}>{busy ? copy.common.loading : copy.quiz.confirmSubmit}<Icon size={15} /></button></div>
      </>}
      {phase === "complete" && <div style={{ textAlign: "center", padding: "16px 0" }}><span className="brand-mark" style={{ width: 54, height: 54, margin: "0 auto 18px" }}><Icon size={26} /></span><h1>{copy.quiz.complete}</h1><p className="quiz-intro" style={{ marginBottom: 24 }}>{copy.quiz.completeDetail}</p><button className="button" onClick={() => void reset()}>{copy.quiz.reset}</button><button className="quiz-talk" onClick={() => void requestTalk()}><Icon size={16} />{copy.quiz.talk}</button>{talkStatus === "sent" && <div className="signal-meta" style={{ textAlign: "center", marginTop: 8 }}>{copy.quiz.talkSent}</div>}{talkStatus === "error" && <div className="login-error" style={{ textAlign: "center", marginTop: 8 }}>{copy.quiz.requestNotSent}</div>}</div>}
    </section>
    {phase === "quiz" && <p className="signal-meta" style={{ textAlign: "center", marginTop: 16 }}>{quiz?.pupil.firstName}</p>}
  </div></main>;
}

function fillQuestionCount(template: string, current: number, total: number) {
  return template.replace("{current}", String(current)).replace("{total}", String(total));
}
