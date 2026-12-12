"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";
import questionBank from "@/lib/question-bank.json";
import { setLanguage, useLanguage } from "@/lib/language";
import { calculateStrengths, pupilsWithoutMutualChoice } from "@/lib/logic";
import type { IskraData, Language, Pupil, QuizOption, Signal, Strength } from "@/lib/types";

type View = "overview" | "pupils" | "rounds" | "groups" | "activities" | "comparison";
type Copy = typeof mk;
type BrowserData = Omit<IskraData, "pupils"> & { pupils: Omit<Pupil, "accessCodeHash">[] };
type CodesView = { classCode: string; pupils: { firstName: string; code: string; consentGiven: boolean }[] };
type EditableQuizQuestion = { id: string; kind: "situation" | "belonging" | "custom"; content: Record<Language, string>; options: Record<Language, QuizOption[]> };
type ReferenceQuestion = { number: string; prompt: string; options?: string[] };
type ReferenceSection = { id: string; title: string; items: ReferenceQuestion[] };
const languages: Language[] = ["mk", "sq", "tr"];
const translations: Record<Language, Copy> = { mk, sq: sq as Copy, tr: tr as Copy };
const navKeys: View[] = ["overview", "pupils", "rounds", "groups", "activities", "comparison"];

function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => String(values[key] ?? ""));
}

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, React.ReactNode> = {
    spark: <><path d="M12 3.5 14.2 9.8 20.5 12l-6.3 2.2L12 20.5l-2.2-6.3L3.5 12l6.3-2.2L12 3.5Z" /><path d="m19 3 .7 2.3L22 6l-2.3.7L19 9l-.7-2.3L16 6l2.3-.7L19 3Z" /></>,
    overview: <><rect x="3" y="3.5" width="8" height="7" rx="1.7" /><rect x="13" y="3.5" width="8" height="7" rx="1.7" /><rect x="3" y="12.5" width="8" height="8" rx="1.7" /><rect x="13" y="12.5" width="8" height="8" rx="1.7" /></>,
    pupils: <><circle cx="9" cy="8" r="3" /><path d="M3.5 20v-1.3a5.5 5.5 0 0 1 11 0V20" /><path d="M16 5.3a3 3 0 0 1 0 5.5M17.2 14a5.2 5.2 0 0 1 3.3 4.8V20" /></>,
    rounds: <><circle cx="12" cy="12" r="8.8" /><path d="M12 7v5l3.2 2" /><path d="M5.5 3.8 3.8 5.5M18.5 3.8l1.7 1.7" /></>,
    groups: <><circle cx="8" cy="8" r="3" /><circle cx="17" cy="9" r="2.2" /><path d="M2.8 20v-1.4a5.2 5.2 0 0 1 10.4 0V20M14 15.7a4.3 4.3 0 0 1 7.2 3.2v1" /></>,
    activities: <><path d="M5 4.5h14a2 2 0 0 1 2 2v12a1 1 0 0 1-1.4.9L12 16l-7.6 3.4A1 1 0 0 1 3 18.5v-12a2 2 0 0 1 2-2Z" /><path d="M8 8h8M8 11.5h6" /></>,
    comparison: <><path d="M4 19.5V11M10 19.5V5M16 19.5v-7M22 19.5H2" /></>,
    print: <><path d="M7 8V3.5h10V8M6 17H4.5A1.5 1.5 0 0 1 3 15.5v-6A1.5 1.5 0 0 1 4.5 8h15A1.5 1.5 0 0 1 21 9.5v6a1.5 1.5 0 0 1-1.5 1.5H18" /><path d="M6.5 14h11v6.5h-11z" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    heart: <><path d="M20.5 8.8c0 5.1-8.5 10-8.5 10S3.5 14 3.5 8.8A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 8.5 1.6Z" /></>,
    calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" /></>,
    check: <><path d="m5 12.5 4.2 4.2L19 7" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></>,
    shield: <><path d="M12 21s8-3.8 8-10V5l-8-3-8 3v6c0 6.2 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  };
  return <svg {...common}>{paths[name] ?? paths.spark}</svg>;
}

function PageHeading({ title, subtitle, aside }: { title: string; subtitle: string; aside?: React.ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{aside}</div>;
}

function LoginScreen({ copy, language, onLanguage, onLogin, onSignUp, onClearError, error, demoAllowed, signUpAvailable, busy }: { copy: Copy; language: Language; onLanguage: (language: Language) => void; onLogin: (email: string, password: string) => void; onSignUp: (email: string, password: string) => Promise<"confirmation-required" | "signed-in" | "error">; onClearError: () => void; error: string; demoAllowed: boolean; signUpAvailable: boolean; busy: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [notice, setNotice] = useState("");
  const [validationError, setValidationError] = useState("");
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState("");
  const changeMode = (nextMode: "sign-in" | "sign-up") => {
    setMode(nextMode);
    setNotice("");
    setValidationError("");
    onClearError();
  };
  const openDemo = async () => {
    setDemoBusy(true);
    setDemoError("");
    try {
      const response = await fetch("/api/auth/demo", { method: "POST" });
      if (!response.ok) throw new Error();
      window.location.reload();
    } catch {
      setDemoError(copy.auth.authError);
    } finally {
      setDemoBusy(false);
    }
  };
  return <main className="login-wrap"><section className="login-card">
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><div className="brand" style={{ padding: 0 }}><span className="brand-mark"><Icon name="spark" size={22} /></span><span className="brand-name">{copy.brand}</span></div><select aria-label={copy.quiz.language} className="select" style={{ width: 116 }} value={language} onChange={(event) => onLanguage(event.target.value as Language)}>{(["mk", "sq", "tr"] as Language[]).map((key) => <option key={key} value={key}>{translations[key].meta.languageName}</option>)}</select></div>
    <h1>{mode === "sign-up" ? copy.auth.createAccount : copy.auth.title}</h1><p>{copy.auth.subtitle}</p>
    <form className="login-fields" onSubmit={(event) => {
      event.preventDefault();
      setNotice("");
      setValidationError("");
      if (mode === "sign-in") { onLogin(email, password); return; }
      if (password.length < 8) { setValidationError(copy.auth.passwordTooShort); return; }
      if (password !== confirmPassword) { setValidationError(copy.auth.passwordMismatch); return; }
      void onSignUp(email, password).then((result) => {
        if (result === "confirmation-required") {
          setMode("sign-in");
          setPassword("");
          setConfirmPassword("");
          setNotice(copy.auth.checkEmail);
        }
      });
    }}>
      <div><label className="field-label" htmlFor="email">{copy.auth.email}</label><input className="input" id="email" type="email" autoComplete={mode === "sign-up" ? "email" : "username"} value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
      <div><label className="field-label" htmlFor="password">{copy.auth.password}</label><input className="input" id="password" type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} minLength={mode === "sign-up" ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
      {mode === "sign-up" && <div><label className="field-label" htmlFor="confirm-password">{copy.auth.confirmPassword}</label><input className="input" id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></div>}
      {notice && <p className="login-notice" role="status">{notice}</p>}
      {(error || validationError) && <p className="login-error" role="alert">{error || validationError}</p>}
      <button className="button" type="submit" disabled={busy}>{busy ? copy.common.loading : mode === "sign-up" ? copy.auth.signUp : copy.auth.signIn}</button>
    </form>
    {signUpAvailable && <p className="auth-mode-toggle">{mode === "sign-in" ? copy.auth.noAccount : copy.auth.haveAccount}<button type="button" onClick={() => changeMode(mode === "sign-in" ? "sign-up" : "sign-in")} disabled={busy}>{mode === "sign-in" ? copy.auth.signUp : copy.auth.signIn}</button></p>}
    {demoAllowed && <><div className="login-split">{copy.auth.demoHint}</div><button className="button secondary" style={{ width: "100%" }} onClick={openDemo} disabled={demoBusy || busy}>{demoBusy ? copy.common.loading : copy.auth.demoButton}</button>{demoError && <p className="login-error" style={{ marginTop: 10 }}>{demoError}</p>}</>}
    <p style={{ margin: "20px 0 0", textAlign: "center" }}><Link href="/pupil">{copy.auth.pupilLink}</Link></p>
  </section></main>;
}

export default function IskraApp() {
  const language = useLanguage();
  const [data, setData] = useState<BrowserData | null>(null);
  const [view, setView] = useState<View>("overview");
  const [loading, setLoading] = useState(true);
  const [loginVisible, setLoginVisible] = useState(false);
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);
  const [demoAllowed, setDemoAllowed] = useState(false);
  const [signUpAvailable, setSignUpAvailable] = useState(false);
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<"codes" | "questions" | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [codes, setCodes] = useState<CodesView | null>(null);
  const copy = translations[language];

  const refresh = useCallback(async () => {
    const response = await fetch("/api/dashboard", { cache: "no-store" });
    if (!response.ok) throw new Error("dashboard");
    const result = await response.json() as BrowserData;
    setData(result);
    return result;
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const confirmationFailed = new URLSearchParams(window.location.search).get("auth") === "confirmation-error";
        if (confirmationFailed) {
          setAuthError(copy.auth.confirmationError);
          window.history.replaceState({}, "", window.location.pathname);
        }
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        const session = await response.json() as { role: string | null; demoAllowed?: boolean; signUpAvailable?: boolean };
        setDemoAllowed(Boolean(session.demoAllowed));
        setSignUpAvailable(Boolean(session.signUpAvailable));
        if (session.role === "pupil") { window.location.replace("/pupil"); return; }
        if (session.role === "pedagogue") await refresh();
        else if (confirmationFailed || session.signUpAvailable) setLoginVisible(true);
        else if (session.demoAllowed) {
          const demoResponse = await fetch("/api/auth/demo", { method: "POST" });
          if (demoResponse.ok) await refresh();
          else setLoginVisible(true);
        } else setLoginVisible(true);
      } catch {
        setLoginVisible(true);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [copy.auth.confirmationError, refresh]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const action = useCallback(async (url: string, method = "POST", body?: unknown, success?: string) => {
    const response = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error ?? "action_failed");
    }
    await refresh();
    if (success) setToast(success);
  }, [refresh]);

  const handleLogin = async (email: string, password: string) => {
    setBusy(true);
    setAuthError("");
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        setAuthError(result.error === "email_not_confirmed" ? copy.auth.emailNotConfirmed : copy.auth.authError);
      } else {
        setLoginVisible(false);
        try { await refresh(); } catch { setAuthError(copy.auth.authError); setLoginVisible(true); }
      }
    } catch {
      setAuthError(copy.auth.authError);
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (email: string, password: string): Promise<"confirmation-required" | "signed-in" | "error"> => {
    setBusy(true);
    setAuthError("");
    try {
      const response = await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      if (!response.ok) {
        setAuthError(copy.auth.signUpError);
        return "error";
      }
      const result = await response.json() as { signedIn?: boolean };
      if (!result.signedIn) return "confirmation-required";
      setLoginVisible(false);
      try {
        await refresh();
        return "signed-in";
      } catch {
        setAuthError(copy.auth.authError);
        setLoginVisible(true);
        return "error";
      }
    } catch {
      setAuthError(copy.auth.signUpError);
      return "error";
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try { await fetch("/api/auth/logout", { method: "POST" }); } catch {}
    setData(null);
    setLoginVisible(true);
  };

  const printCodes = async () => {
    if (!data?.class.simulated && !window.confirm(copy.pupils.codesRotatePrompt)) return;
    try {
      const response = await fetch("/api/pupils/codes", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error();
      setCodes(await response.json() as CodesView);
      setModal("codes");
    } catch { setToast(copy.common.error); }
  };

  if (loading) return <main className="login-wrap"><div className="brand"><span className="brand-mark"><Icon name="spark" size={22} /></span><span className="brand-name">{copy.brand}</span><span>{copy.common.loading}</span></div></main>;
  if (!data || loginVisible) return <LoginScreen copy={copy} language={language} onLanguage={setLanguage} onLogin={handleLogin} onSignUp={handleSignUp} onClearError={() => setAuthError("")} error={authError} busy={busy} demoAllowed={demoAllowed} signUpAvailable={signUpAvailable} />;

  const navigation = navKeys.map((key) => ({ key, label: copy.nav[key], icon: key }));
  const primaryMobileNavigation = navigation.filter((item) => ["overview", "pupils", "rounds"].includes(item.key));
  const overflowMobileNavigation = navigation.filter((item) => !["overview", "pupils", "rounds"].includes(item.key));
  return <div className="app-frame">
    <aside className="sidebar no-print">
      <div className="brand"><span className="brand-mark"><Icon name="spark" size={22} /></span><span className="brand-name">{copy.brand}</span></div>
      <nav className="nav-list" aria-label={copy.brand}>{navigation.map((item) => <button key={item.key} className={`nav-link ${view === item.key ? "active" : ""}`} onClick={() => setView(item.key)}><Icon name={item.icon} /><span>{item.label}</span></button>)}</nav>
      <div className="sidebar-note"><Icon name="shield" size={16} /> {copy.overview.signalDescription}</div>
    </aside>
    <div className="main-column">
      <header className="topbar no-print">
        <div className="topbar-left"><div><div className="topbar-label">{copy.header.classLabel}</div><div className="topbar-value">{data.class.name}</div></div>{data.class.simulated && <span className="badge warm">{copy.common.simulated}</span>}</div>
        <div className="topbar-actions"><div className="topbar-round"><div className="topbar-label">{copy.header.roundLabel}</div><div className="topbar-value">{currentRound(data) ? fill(copy.overview.roundSummary, { number: currentRound(data)!.number }) : copy.common.noData}</div></div><select className="select" style={{ width: 102, minHeight: 38, padding: "0 8px", fontSize: 11 }} aria-label={copy.quiz.language} value={language} onChange={(event) => setLanguage(event.target.value as Language)}>{(["mk", "sq", "tr"] as Language[]).map((key) => <option key={key} value={key}>{translations[key].meta.languageName}</option>)}</select><button className="button secondary switch-label" onClick={printCodes}><Icon name="print" size={15} />{copy.header.printCodes}</button><Link className="button secondary switch-label" href="/pupil">{copy.header.switchToPupil}</Link><button className="icon-button" aria-label={copy.header.signOut} onClick={logout}><Icon name="arrow" size={16} /></button></div>
      </header>
      {language !== "mk" && <div className="review-strip"><span className="review-label">{copy.meta.review}</span></div>}
      <main className="content-wrap">
        {view === "overview" && <Overview data={data} copy={copy} language={language} onNavigate={setView} onFollowUp={(signal) => void action(`/api/signals/${signal.id}`, "PATCH", undefined, copy.signals.followUpSaved).catch(() => setToast(copy.common.error))} />}
        {view === "pupils" && <PupilsView data={data} copy={copy} onAction={action} onToast={setToast} onPrintCodes={printCodes} />}
        {view === "rounds" && <RoundsView data={data} copy={copy} language={language} onAction={action} onOpenEditor={() => setModal("questions")} onToast={setToast} />}
        {view === "groups" && <GroupsView data={data} copy={copy} onAction={action} onToast={setToast} />}
        {view === "activities" && <ActivitiesView data={data} copy={copy} onAction={action} onToast={setToast} />}
        {view === "comparison" && <ComparisonView data={data} copy={copy} />}
      </main>
    </div>
    <nav className="mobile-nav no-print" aria-label={copy.brand}>{primaryMobileNavigation.map((item) => <button key={item.key} className={view === item.key ? "active" : ""} onClick={() => { setView(item.key); setMobileNavOpen(false); }}><Icon name={item.icon} size={17} /><span>{item.label}</span></button>)}<button className={overflowMobileNavigation.some((item) => item.key === view) ? "active" : ""} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(!mobileNavOpen)}><Icon name="more" size={17} /><span>{copy.common.more}</span></button>{mobileNavOpen && <div className="mobile-nav-menu">{overflowMobileNavigation.map((item) => <button key={item.key} className={view === item.key ? "active" : ""} onClick={() => { setView(item.key); setMobileNavOpen(false); }}><Icon name={item.icon} size={17} /><span>{item.label}</span></button>)}</div>}</nav>
    {modal === "codes" && codes && <CodesModal codes={codes} copy={copy} onClose={() => setModal(null)} onToast={setToast} />}
    {modal === "questions" && <QuestionEditor data={data} copy={copy} language={language} onClose={() => setModal(null)} onAction={action} />}
    {toast && <div role="status" className="toast no-print">{toast}</div>}
  </div>;
}

function currentRound(data: BrowserData) {
  return [...data.rounds].reverse().find((round) => round.status === "open") ?? [...data.rounds].sort((first, second) => second.number - first.number)[0];
}

function pupilSignals(data: BrowserData, roundId?: string) {
  const result = new Map<string, Signal>();
  for (const signal of data.signals.filter((item) => !roundId || item.roundId === roundId)) result.set(signal.pupilId, signal);
  return result;
}

function roundParticipants(data: BrowserData, roundId: string): Pupil[] {
  const submittedPupilIds = new Set(data.peerChoices.filter((choice) => choice.roundId === roundId).map((choice) => choice.pupilId));
  return data.pupils.filter((pupil) => pupil.consentGiven && submittedPupilIds.has(pupil.id)) as Pupil[];
}

function pupilsWithoutMutualInRound(data: BrowserData, roundId: string): string[] {
  return pupilsWithoutMutualChoice(roundParticipants(data, roundId), data.peerChoices, roundId);
}

function Overview({ data, copy, language, onNavigate, onFollowUp }: { data: BrowserData; copy: Copy; language: Language; onNavigate: (view: View) => void; onFollowUp: (signal: Signal) => void }) {
  const round = currentRound(data);
  const activeSignals = data.signals.filter((signal) => signal.roundId === round?.id);
  const toFollow = activeSignals.filter((signal) => !signal.followedUpAt);
  const noMutual = round ? new Set(pupilsWithoutMutualInRound(data, round.id)) : new Set<string>();
  const counts = Object.fromEntries(Object.keys(copy.strengths).map((key) => [key, 0])) as Record<Strength, number>;
  for (const pupil of data.pupils.filter((candidate) => candidate.consentGiven)) for (const strength of calculateStrengths(data.answers, pupil.id, round?.id ?? "")) counts[strength] += 1;
  const maxCount = Math.max(1, ...Object.values(counts));
  const topPupils = data.pupils.filter((pupil) => pupil.consentGiven);
  const signalMap = pupilSignals(data, round?.id);
  const completedActivities = data.classActivities.filter((activity) => activity.status === "done").length;
  const answeredPupils = round ? new Set(data.answers.filter((answer) => answer.roundId === round.id).map((answer) => answer.pupilId)).size : 0;
  const hasOpenRound = data.rounds.some((candidate) => candidate.status === "open");
  const groupsAccepted = data.groups.length > 0 && data.groups.every((group) => group.accepted);
  const setupSteps = [
    { label: copy.overview.setupPupils, done: data.pupils.length > 0 },
    { label: copy.overview.setupRound, done: hasOpenRound },
    { label: copy.overview.setupAnswers, done: answeredPupils > 0 },
    { label: copy.overview.setupFollowUp, done: groupsAccepted || completedActivities > 0 || toFollow.length === 0 && answeredPupils > 0 },
  ];
  const completedSetupSteps = setupSteps.filter((step) => step.done).length;
  const nextStep = !data.pupils.length
    ? { label: copy.overview.setupAddPupils, view: "pupils" as View }
    : toFollow.length > 0
      ? { label: copy.overview.setupReviewSignals, view: null }
      : !hasOpenRound
        ? { label: copy.overview.setupOpenRound, view: "rounds" as View }
        : !answeredPupils
          ? { label: copy.overview.setupShareCodes, view: "pupils" as View }
          : noMutual.size > 0 && !groupsAccepted
            ? { label: copy.overview.setupReviewGroups, view: "groups" as View }
            : { label: copy.overview.setupPlanActivity, view: "activities" as View };
  const locale = language === "mk" ? "mk-MK" : language === "sq" ? "sq-AL" : "tr-TR";
  const formatDate = (date: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));
  return <>
    <PageHeading title={copy.overview.greeting} subtitle={copy.overview.subheading} aside={<span className="badge"><Icon name="calendar" size={13} />{round ? fill(copy.overview.roundSummary, { number: round.number }) : copy.common.noData}</span>} />
    <section className="card next-step-card" aria-labelledby="next-step-title">
      <div className="next-step-copy"><p className="eyebrow">{copy.overview.setupProgressTitle} · {completedSetupSteps}/{setupSteps.length}</p><h2 id="next-step-title">{copy.overview.nextStepTitle}</h2><p>{copy.overview.nextStepHelp}</p><div className="setup-steps">{setupSteps.map((step, index) => <div className={`setup-step ${step.done ? "done" : ""}`} key={step.label}><span className="setup-step-icon">{step.done ? <Icon name="check" size={13} /> : index + 1}</span><span>{step.label}</span></div>)}</div></div>
      <button className="button" onClick={() => nextStep.view ? onNavigate(nextStep.view) : document.getElementById("follow-up-actions")?.scrollIntoView({ behavior: "smooth" })}>{nextStep.label}<Icon name="arrow" size={15} /></button>
    </section>
    <div className="stat-grid">
      <StatCard label={copy.overview.pupils} value={data.pupils.length} foot={data.class.simulated ? copy.common.simulated : undefined} />
      <StatCard label={copy.overview.withSignal} value={activeSignals.length} foot={round?.label ?? ""} />
      <StatCard label={copy.overview.followUpsDue} value={toFollow.length} foot={toFollow.length ? copy.signals.deadline : copy.overview.allFollowedUp} />
      <StatCard label={copy.overview.activitiesDone} value={completedActivities} foot={copy.common.done} />
    </div>
    <div className="two-column">
      <section className="card dashboard-panel">
        <div className="card-header"><div><h2>{copy.overview.strengthSpread}</h2><p>{copy.overview.studentListHelp}</p></div><button className="button secondary small" onClick={() => onNavigate("pupils")}>{copy.overview.seeAll}<Icon name="arrow" size={13} /></button></div>
        <div className="strength-list">{(Object.keys(copy.strengths) as Strength[]).map((strength) => <div className="strength-row" key={strength}><span>{copy.strengths[strength]}</span><div className="strength-track"><div className="strength-fill" style={{ width: `${Math.max(4, counts[strength] / maxCount * 100)}%` }} /></div><span className="strength-count">{counts[strength]}</span></div>)}</div>
      </section>
      <section className="card dashboard-panel" id="follow-up-actions">
        <div className="card-header"><div><h2>{copy.overview.signalTitle}</h2><p>{copy.overview.signalDescription}</p></div><span className="badge warm">{toFollow.length}</span></div>
        {toFollow.length === 0 ? <div className="empty-state">{copy.overview.allFollowedUp}</div> : <div className="signal-list">{[...toFollow].sort((a, b) => a.deadline.localeCompare(b.deadline)).map((signal) => {
          const pupil = data.pupils.find((candidate) => candidate.id === signal.pupilId);
          return <div className="signal-row" key={signal.id}><div><div className="pupil-name">{pupil?.firstName}</div><div className="signal-meta">{copy.signals[signal.type]} · {fill(copy.signals.dueIn, { date: formatDate(signal.deadline) })}</div></div><div className="signal-actions"><button className="button secondary small" onClick={() => onNavigate("activities")}><Icon name="activities" size={13} />{copy.signals.planActivity}</button><button className="button secondary small" onClick={() => onFollowUp(signal)}><Icon name="check" size={13} />{copy.signals.followUp}</button></div></div>;
        })}</div>}
      </section>
    </div>
    <div className="two-column overview-support-grid">
    <section className="card dashboard-panel">
      <div className="card-header"><div><h2>{copy.overview.noMutual}</h2><p>{copy.overview.noMutualHelp}</p></div><span className="badge warm">{noMutual.size}</span></div>
      {noMutual.size ? <><div className="strength-chips">{data.pupils.filter((pupil) => noMutual.has(pupil.id)).map((pupil) => <span className="strength-chip" key={pupil.id}>{pupil.firstName}</span>)}</div><div className="follow-up-links"><button className="button secondary small" onClick={() => onNavigate("groups")}>{copy.overview.setupReviewGroups}<Icon name="arrow" size={13} /></button><button className="button secondary small" onClick={() => onNavigate("activities")}>{copy.signals.planActivity}<Icon name="arrow" size={13} /></button></div></> : <div className="empty-state compact-empty">{copy.overview.noMutualClear}</div>}
    </section>
    <section className="card dashboard-panel">
      <div className="card-header"><div><h2>{copy.overview.studentList}</h2><p>{copy.overview.studentListHelp}</p></div></div>
      <div className="table-wrap"><table className="pupil-table"><thead><tr><th>{copy.pupils.tableName}</th><th>{copy.pupils.tableStrengths}</th><th>{copy.pupils.tableSignal}</th></tr></thead><tbody>{topPupils.map((pupil) => {
        const strengths = calculateStrengths(data.answers, pupil.id, round?.id ?? "");
        const signal = signalMap.get(pupil.id);
        return <tr key={pupil.id}><td><strong>{pupil.firstName}</strong>{noMutual.has(pupil.id) && <div className="signal-meta">{copy.groups.noMutual}</div>}</td><td><div className="strength-chips">{strengths.map((strength) => <span className="strength-chip" key={strength}>{copy.strengths[strength]}</span>)}</div></td><td>{signal ? <span className={`signal-chip ${signal.type}`}>{copy.signals[signal.type]}</span> : <span className="signal-meta">{copy.signals.signalNone}</span>}</td></tr>;
      })}</tbody></table></div>
    </section>
    </div>
  </>;
}

function StatCard({ label, value, foot }: { label: string; value: number; foot?: string }) {
  return <div className="stat-card"><div className="stat-label">{label}</div><div className="stat-value">{value}</div>{foot && <div className="stat-foot">{foot}</div>}</div>;
}

function PupilsView({ data, copy, onAction, onToast, onPrintCodes }: { data: BrowserData; copy: Copy; onAction: (url: string, method?: string, body?: unknown, success?: string) => Promise<void>; onToast: (message: string) => void; onPrintCodes: () => void }) {
  const [firstName, setFirstName] = useState("");
  const [consent, setConsent] = useState(false);
  const [search, setSearch] = useState("");
  const round = currentRound(data);
  const signals = pupilSignals(data, round?.id);
  const noMutual = round ? new Set(pupilsWithoutMutualInRound(data, round.id)) : new Set<string>();
  const addPupil = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const response = await fetch("/api/pupils", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ firstName, consentGiven: consent }) });
      if (!response.ok) throw new Error();
      const result = await response.json() as { code: string };
      setFirstName("");
      setConsent(false);
      await onAction("/api/dashboard", "GET");
      onToast(consent ? `${copy.pupils.saved} ${copy.pupils.personalCode}: ${result.code}` : copy.pupils.consentNeeded);
    } catch { onToast(copy.common.error); }
  };
  const toggleConsent = async (pupil: BrowserData["pupils"][number]) => {
    try { await onAction(`/api/pupils/${pupil.id}`, "PATCH", { consentGiven: !pupil.consentGiven }, !pupil.consentGiven ? copy.pupils.consentOn : copy.pupils.consentOff); }
    catch { onToast(copy.common.error); }
  };
  const deletePupil = async (pupil: BrowserData["pupils"][number]) => {
    if (!window.confirm(fill(copy.pupils.deletePrompt, { name: pupil.firstName }))) return;
    try { await onAction(`/api/pupils/${pupil.id}`, "DELETE", undefined, copy.common.done); }
    catch { onToast(copy.common.error); }
  };
  const filtered = data.pupils.filter((pupil) => pupil.firstName.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  return <>
    <PageHeading title={copy.pupils.title} subtitle={copy.pupils.subtitle} />
    <section className="card access-card"><div><div className="card-header"><div><h2>{copy.pupils.accessTitle}</h2><p>{copy.pupils.accessHelp}</p></div></div><p className="access-instructions">{copy.pupils.accessInstructions}</p><Link className="button secondary small" href="/pupil"><Icon name="arrow" size={13} />{copy.pupils.openPupilPage}</Link></div><button className="button" onClick={onPrintCodes} disabled={!data.pupils.some((pupil) => pupil.consentGiven)}><Icon name="print" size={15} />{copy.header.printCodes}</button></section>
    <section className="card consent-card" style={{ marginBottom: 16 }}><div className="card-header"><div><h2>{copy.pupils.addTitle}</h2><p>{copy.pupils.consentNeeded}</p></div></div><div className="note-banner consent-note"><Icon name="shield" size={16} /><span>{copy.pupils.consentDetails}</span></div><form className="form-row" onSubmit={addPupil}><div><label className="field-label" htmlFor="pupil-first-name">{copy.pupils.firstName}</label><input id="pupil-first-name" className="input" maxLength={50} value={firstName} onChange={(event) => setFirstName(event.target.value)} required /></div><div><label className="checkbox-row"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />{copy.pupils.consent}</label><button className="button" type="submit">{copy.pupils.add}</button></div></form></section>
    <section className="card"><div className="card-header"><div><h2>{copy.overview.studentList}</h2><p>{copy.overview.studentListHelp}</p></div><input className="input search-bar" aria-label={copy.pupils.search} placeholder={copy.pupils.search} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {filtered.length === 0 ? <div className="empty-state">{copy.pupils.empty}</div> : <div className="table-wrap"><table className="pupil-table"><thead><tr><th>{copy.pupils.tableName}</th><th>{copy.pupils.tableStrengths}</th><th>{copy.pupils.tableSignal}</th><th>{copy.pupils.tableConsent}</th><th>{copy.pupils.tableActions}</th></tr></thead><tbody>{filtered.map((pupil) => <tr key={pupil.id}><td><strong>{pupil.firstName}</strong></td><td><div className="strength-chips">{calculateStrengths(data.answers, pupil.id, round?.id ?? "").map((strength) => <span className="strength-chip" key={strength}>{copy.strengths[strength]}</span>)}</div></td><td>{signals.has(pupil.id) ? <span className={`signal-chip ${signals.get(pupil.id)!.type}`}>{copy.signals[signals.get(pupil.id)!.type]}</span> : noMutual.has(pupil.id) ? <span className="signal-chip">{copy.groups.noMutual}</span> : <span className="signal-meta">{copy.signals.signalNone}</span>}</td><td><div className="consent-cell"><span className={`status-dot ${pupil.consentGiven ? "" : "pending"}`} />{pupil.consentGiven ? copy.pupils.consentOn : copy.pupils.consentOff}</div></td><td><div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}><button className="button secondary small" onClick={() => void toggleConsent(pupil)}>{pupil.consentGiven ? copy.pupils.disableConsent : copy.pupils.enableConsent}</button><button className="button danger small" onClick={() => void deletePupil(pupil)}>{copy.pupils.delete}</button></div></td></tr>)}</tbody></table></div>}
    </section>
  </>;
}

function RoundsView({ data, copy, language, onAction, onOpenEditor, onToast }: { data: BrowserData; copy: Copy; language: Language; onAction: (url: string, method?: string, body?: unknown, success?: string) => Promise<void>; onOpenEditor: () => void; onToast: (message: string) => void }) {
  const [questionSearch, setQuestionSearch] = useState("");
  const activeRound = currentRound(data);
  const questionsLocked = Boolean(activeRound && data.answers.some((answer) => answer.roundId === activeRound.id));
  const normalizedQuestionSearch = questionSearch.trim().toLocaleLowerCase();
  const visibleQuestionSections = (questionBank.sections as unknown as ReferenceSection[]).map((section) => ({
    ...section,
    items: section.items.filter((item) => `${item.prompt} ${item.options?.join(" ") ?? ""} ${section.title}`.toLocaleLowerCase().includes(normalizedQuestionSearch)),
  })).filter((section) => section.items.length > 0);
  const visibleQuestionCount = visibleQuestionSections.reduce((total, section) => total + section.items.length, 0);
  const startRound = async () => {
    try { await onAction("/api/rounds", "POST", undefined, copy.rounds.start); onOpenEditor(); }
    catch { onToast(copy.common.error); }
  };
  const deleteClass = async () => {
    if (!window.confirm(copy.rounds.deleteClassPrompt)) return;
    try { await onAction("/api/rounds", "DELETE", undefined, copy.common.done); }
    catch { onToast(copy.common.error); }
  };
  return <>
    <PageHeading title={copy.rounds.title} subtitle={copy.rounds.subtitle} aside={<button className="button" onClick={() => void startRound()}><Icon name="calendar" size={15} />{copy.rounds.start}</button>} />
    {data.rounds.length ? <div className="round-grid">{[...data.rounds].sort((first, second) => second.number - first.number).map((round) => <article className="round-card" key={round.id}><span className="round-number">{fill(copy.overview.roundSummary, { number: round.number })}</span><h3>{fill(copy.overview.roundSummary, { number: round.number })}</h3><p>{new Intl.DateTimeFormat(language === "mk" ? "mk-MK" : language === "sq" ? "sq-AL" : "tr-TR", { dateStyle: "medium" }).format(new Date(`${round.date}T12:00:00`))} · {round.status === "open" ? copy.rounds.open : copy.rounds.closed}</p><div className="round-actions">{round.status === "open" && <button className="button secondary small" disabled={questionsLocked} onClick={onOpenEditor}>{copy.rounds.editQuestions}</button>}</div></article>)}</div> : <div className="card empty-state">{copy.rounds.empty}</div>}
    <section className="card" style={{ marginTop: 16 }}><div className="card-header"><div><h2>{copy.rounds.questions}</h2><p>{questionsLocked ? copy.rounds.questionsLocked : copy.rounds.questionsHint} {copy.rounds.editNotice}</p></div><button className="button secondary" disabled={questionsLocked} onClick={onOpenEditor}>{copy.rounds.editQuestions}</button></div><div className="note-banner"><Icon name="info" size={16} /><span>{questionsLocked ? copy.rounds.questionsLocked : copy.rounds.questionsHint}</span></div></section>
    <details className="card question-bank-panel" aria-labelledby="question-bank-title">
      <summary className="question-bank-panel-summary">
        <span className="question-bank-panel-heading">
          <span><h2 id="question-bank-title">{copy.questionBankUI.title}</h2><p>{copy.questionBankUI.description}</p></span>
          <span className="badge">{fill(copy.questionBankUI.questionCount, { count: visibleQuestionCount })}</span>
        </span>
      </summary>
      <div className="question-bank-content">
        <div className="question-bank-sticky">
          <label className="visually-hidden" htmlFor="question-bank-search">{copy.questionBankUI.search}</label>
          <input id="question-bank-search" className="input" type="search" placeholder={copy.questionBankUI.search} value={questionSearch} onChange={(event) => setQuestionSearch(event.target.value)} />
          <p className="question-bank-language">{copy.questionBankUI.sourceLanguage}</p>
          <div className="note-banner question-bank-note"><Icon name="info" size={15} /><span>{copy.questionBankUI.referenceNote}</span></div>
        </div>
        {visibleQuestionSections.length === 0 ? <div className="empty-state question-bank-empty">{copy.questionBankUI.empty}</div> : <div className="question-bank-sections">{visibleQuestionSections.map((section) => <details className="question-bank-section" key={section.id}><summary><span>{section.title}</span><span className="badge">{fill(copy.questionBankUI.questionCount, { count: section.items.length })}</span></summary><div className="question-bank-items">{section.items.map((item) => <article className="question-bank-item" key={`${section.id}-${item.number}`}><p><span className="question-bank-number">{item.number}.</span> {item.prompt}</p>{item.options && <><p className="question-bank-options-label">{copy.questionBankUI.options}</p><ul>{item.options.map((option, index) => <li key={index}>{option.replace(/^\[\s*[АБВ]\s*\]\s*/, "")}</li>)}</ul></>}</article>)}</div></details>)}</div>}
      </div>
    </details>
    <section className="card" style={{ marginTop: 16, borderColor: "rgba(166,92,60,.3)" }}><div className="card-header"><div><h2>{copy.rounds.deleteClass}</h2><p>{copy.rounds.deleteClassPrompt}</p></div><button className="button danger" onClick={() => void deleteClass()}>{copy.pupils.delete}</button></div></section>
  </>;
}

function GroupsView({ data, copy, onAction, onToast }: { data: BrowserData; copy: Copy; onAction: (url: string, method?: string, body?: unknown, success?: string) => Promise<void>; onToast: (message: string) => void }) {
  const [groups, setGroups] = useState(data.groups);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overGroup, setOverGroup] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncedGroups, setSyncedGroups] = useState(data.groups);
  if (syncedGroups !== data.groups) {
    setSyncedGroups(data.groups);
    setGroups(data.groups);
  }
  const generate = async () => {
    try { await onAction("/api/groups", "POST"); onToast(copy.groups.saved); }
    catch (error) { onToast(error instanceof Error && error.message === "group_size_unavailable" ? copy.groupSizeUnavailable : copy.common.error); }
  };
  const accept = async () => {
    try { await onAction("/api/groups", "PUT", undefined, copy.groups.accepted); }
    catch { onToast(copy.common.error); }
  };
  const saveGroups = async (nextGroups: typeof groups) => {
    setGroups(nextGroups);
    setSaving(true);
    try { await onAction("/api/groups", "PATCH", { groups: nextGroups.map(({ id, pupilIds }) => ({ id, pupilIds })) }, copy.groups.saved); }
    catch { onToast(copy.common.error); await onAction("/api/dashboard", "GET").catch(() => undefined); }
    finally { setSaving(false); }
  };
  const dropPupil = (targetGroupId: string) => {
    if (!draggingId || draggingId === targetGroupId) return;
    const sourceIndex = groups.findIndex((group) => group.pupilIds.includes(draggingId));
    const targetIndex = groups.findIndex((group) => group.id === targetGroupId);
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;
    if (groups[sourceIndex].pupilIds.length <= 3 || groups[targetIndex].pupilIds.length >= 4) {
      onToast(copy.common.error);
      return;
    }
    const nextGroups = groups.map((group, index) => index === sourceIndex ? { ...group, pupilIds: group.pupilIds.filter((id) => id !== draggingId) } : index === targetIndex ? { ...group, pupilIds: [...group.pupilIds, draggingId] } : group);
    void saveGroups(nextGroups);
    setDraggingId(null);
    setOverGroup(null);
  };
  const currentRoundId = currentRound(data)?.id;
  const noMutual = new Set(currentRoundId ? pupilsWithoutMutualInRound(data, currentRoundId) : []);
  const pupilById = new Map(data.pupils.map((pupil) => [pupil.id, pupil]));
  const accepted = groups.length > 0 && groups.every((group) => group.accepted);
  return <>
    <PageHeading title={copy.groups.title} subtitle={copy.groups.subtitle} aside={<div style={{ display: "flex", gap: 8 }}><button className="button secondary" onClick={() => void generate()}>{groups.length ? copy.groups.regenerate : copy.groups.generate}</button>{groups.length > 0 && <button className="button" disabled={accepted || saving} onClick={() => void accept()}>{accepted ? copy.groups.accepted : copy.groups.accept}</button>}</div>} />
    {groups.length === 0 ? <section className="card empty-state">{copy.groups.empty}<div style={{ marginTop: 16 }}><button className="button" onClick={() => void generate()}>{copy.groups.generate}</button></div></section> : <>
      <div className="note-banner" style={{ marginTop: 0, marginBottom: 16 }}><Icon name="info" size={16} /><span>{copy.groups.moveHint}</span></div>
      <div className="group-grid">{groups.map((group, groupIndex) => <section key={group.id} className={`group-card ${overGroup === group.id ? "drag-over" : ""}`} onDragOver={(event) => { event.preventDefault(); setOverGroup(group.id); }} onDragLeave={() => setOverGroup(null)} onDrop={(event) => { event.preventDefault(); dropPupil(group.id); }}><h3>{fill(copy.groups.group, { number: groupIndex + 1 })} <span className="signal-meta">{fill(copy.groups.members, { count: group.pupilIds.length })}</span></h3>{group.pupilIds.map((pupilId) => {
        const pupil = pupilById.get(pupilId);
        if (!pupil) return null;
        const reasons = group.reasons[pupilId] ?? [];
        return <div className="group-member" key={pupilId} draggable={!accepted} onDragStart={() => { if (!accepted) setDraggingId(pupilId); }} onDragEnd={() => { setDraggingId(null); setOverGroup(null); }}><strong>{pupil.firstName}</strong>{noMutual.has(pupilId) && <span className="signal-meta">{copy.groups.noMutual}</span>}{reasons.length > 0 && <small>{copy.groups.privateReason}: {reasons.map((reason) => copy.groups.reasons[reason as keyof typeof copy.groups.reasons] ?? "").filter(Boolean).join(" · ")}</small>}</div>;
      })}</section>)}</div>
    </>}
  </>;
}

function activityRecommendations(data: BrowserData) {
  const round = currentRound(data);
  if (!round) return [] as string[];
  const needs = new Set<string>();
  if (pupilsWithoutMutualInRound(data, round.id).length > 0) needs.add("connection");
  if (data.signals.some((signal) => signal.roundId === round.id)) needs.add("belonging");
  if (needs.size === 0) needs.add("cooperation");
  return data.activities.filter((activity) => activity.focus.some((focus) => needs.has(focus))).slice(0, 3).map((activity) => activity.id);
}

function ActivitiesView({ data, copy, onAction, onToast }: { data: BrowserData; copy: Copy; onAction: (url: string, method?: string, body?: unknown, success?: string) => Promise<void>; onToast: (message: string) => void }) {
  const recommended = activityRecommendations(data);
  const round = currentRound(data);
  const activityUI = translations[languageFromCopy(copy)].activityUI;
  const statusFor = (activityId: string) => data.classActivities.find((item) => item.activityId === activityId && item.roundId === round?.id)?.status ?? "suggested";
  const updateStatus = async (activityId: string, status: "approved" | "done") => {
    try { await onAction(`/api/activities/${activityId}`, "PATCH", { status }); } catch { onToast(copy.common.error); }
  };
  return <>
    <PageHeading title={activityUI.title} subtitle={activityUI.subtitle} />
    <section style={{ marginBottom: 24 }}><div className="card-header"><div><h2 className="section-title">{activityUI.suggestions}</h2><p>{activityUI.suggestionReason}</p></div></div><div className="activity-grid">{data.activities.map((activity, index) => {
      const localeActivity = copy.activities[index] as { title: string; goal: string; groupSize: string; steps: string[] };
      const status = statusFor(activity.id);
      const isRecommended = recommended.includes(activity.id);
      return <article className="activity-card" key={activity.id}><div className="recommendation">{isRecommended ? activityUI.suggestionReason : ""}</div><h3>{localeActivity.title}</h3><p>{localeActivity.goal}</p><div className="activity-meta"><span className="badge">{activity.durationMinutes} {copy.common.minutes}</span><span className="badge">{localeActivity.groupSize}</span>{status !== "suggested" && <span className="badge warm">{status === "done" ? activityUI.done : activityUI.approved}</span>}</div><strong style={{ fontSize: 11 }}>{activityUI.steps}</strong><ol className="activity-steps">{localeActivity.steps.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}</ol><div className="activity-actions">{status === "suggested" && <button className="button secondary small" onClick={() => void updateStatus(activity.id, "approved")}>{activityUI.approve}</button>}{status === "approved" && <button className="button small" onClick={() => void updateStatus(activity.id, "done")}>{activityUI.markDone}</button>}</div></article>;
    })}</div></section>
  </>;
}

function languageFromCopy(copy: Copy): Language {
  if (copy.meta.languageName === mk.meta.languageName) return "mk";
  if (copy.meta.languageName === sq.meta.languageName) return "sq";
  return "tr";
}

function ComparisonView({ data, copy }: { data: BrowserData; copy: Copy }) {
  const firstRound = data.rounds.find((round) => round.number === 1);
  const secondRound = data.rounds.find((round) => round.number === 2);
  if (!firstRound || !secondRound) return <><PageHeading title={copy.comparison.title} subtitle={copy.comparison.subtitle} /><section className="card empty-state">{copy.comparison.empty}</section></>;
  const roundMetrics = (roundId: string) => {
    const belongs = data.answers.filter((answer) => answer.roundId === roundId && answer.questionId.startsWith("belonging") && answer.answerKey !== "prefer_not");
    const alwaysShare = belongs.length ? belongs.filter((answer) => answer.answerKey === "always").length / belongs.length : 0;
    const noMutual = pupilsWithoutMutualInRound(data, roundId).length;
    const activitiesDone = data.classActivities.filter((activity) => activity.roundId === roundId && activity.status === "done").length;
    const signals = data.signals.filter((signal) => signal.roundId === roundId);
    const followups = signals.filter((signal) => signal.followedUpAt && signal.followedUpAt.slice(0, 10) <= signal.deadline).length;
    return { alwaysShare, noMutual, activitiesDone, followups, followupTotal: signals.length };
  };
  const first = roundMetrics(firstRound.id);
  const second = roundMetrics(secondRound.id);
  const rows = [
    { key: "always", label: copy.comparison.always, one: first.alwaysShare, two: second.alwaysShare, oneText: `${Math.round(first.alwaysShare * 100)}%`, twoText: `${Math.round(second.alwaysShare * 100)}%`, max: 1 },
    { key: "noMutual", label: copy.comparison.noMutual, one: first.noMutual, two: second.noMutual, oneText: `${first.noMutual} ${copy.comparison.people}`, twoText: `${second.noMutual} ${copy.comparison.people}`, max: Math.max(1, first.noMutual, second.noMutual) },
    { key: "activitiesDone", label: copy.comparison.activitiesDone, one: first.activitiesDone, two: second.activitiesDone, oneText: String(first.activitiesDone), twoText: String(second.activitiesDone), max: Math.max(1, first.activitiesDone, second.activitiesDone) },
    { key: "followupsOnTime", label: copy.comparison.followupsOnTime, one: first.followupTotal ? first.followups / first.followupTotal : 0, two: second.followupTotal ? second.followups / second.followupTotal : 0, oneText: `${first.followups}/${first.followupTotal}`, twoText: `${second.followups}/${second.followupTotal}`, max: 1 },
  ];
  return <>
    <PageHeading title={copy.comparison.title} subtitle={copy.comparison.subtitle} />
    <section className="card"><div className="table-wrap"><table className="comparison-table"><thead><tr><th></th><th>{copy.comparison.round1}</th><th>{copy.comparison.round2}</th><th></th></tr></thead><tbody>{rows.map((row) => <tr key={row.key}><td><strong>{row.label}</strong>{row.key === "always" && <div className="signal-meta">{copy.comparison.share}</div>}</td><td><div className="compare-value">{row.oneText}</div><div className="compare-meter"><span style={{ width: `${Math.max(row.one > 0 ? 3 : 0, row.one / row.max * 100)}%` }} /></div></td><td><div className="compare-value">{row.twoText}</div><div className="compare-meter"><span style={{ width: `${Math.max(row.two > 0 ? 3 : 0, row.two / row.max * 100)}%` }} /></div></td><td className="signal-meta">{row.oneText} → {row.twoText}</td></tr>)}</tbody></table></div><div className="note-banner"><Icon name="info" size={16} /><span>{copy.comparison.changeNote}</span></div></section>
  </>;
}

function CodesModal({ codes, copy, onClose, onToast }: { codes: CodesView; copy: Copy; onClose: () => void; onToast: (message: string) => void }) {
  const copyAll = async () => {
    const text = [`${copy.pupils.codeClass}: ${codes.classCode}`, ...codes.pupils.map((pupil) => `${pupil.firstName}: ${pupil.code}${pupil.consentGiven ? "" : ` — ${copy.pupils.consentOff}`}`)].join("\n");
    try { await navigator.clipboard.writeText(text); onToast(copy.pupils.copy); } catch { onToast(copy.common.error); }
  };
  return <><div className="modal-backdrop no-print" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="codes-title"><div className="modal-heading"><div><h2 id="codes-title">{copy.pupils.codesTitle}</h2><p>{copy.pupils.codesInfo}</p></div><button className="icon-button" aria-label={copy.common.close} onClick={onClose}><Icon name="close" /></button></div><div className="note-banner" style={{ marginTop: 0, marginBottom: 14 }}><Icon name="shield" size={15} /><span>{copy.pupils.codeClass}: <strong className="code-value">{codes.classCode}</strong></span></div><div className="code-grid">{codes.pupils.map((pupil, index) => <div className="code-row" key={`${pupil.firstName}-${index}`}><span>{pupil.firstName}{!pupil.consentGiven && <span className="signal-meta"> · {copy.pupils.consentOff}</span>}</span><span className="code-value">{pupil.code}</span></div>)}</div><div className="modal-footer"><button className="button secondary" onClick={() => void copyAll()}>{copy.pupils.copy}</button><button className="button" onClick={() => window.print()}><Icon name="print" size={14} />{copy.pupils.print}</button></div></section></div><section className="print-content" style={{ display: "none" }}><h1>{copy.pupils.codesTitle}</h1><p>{copy.pupils.codeClass}: <strong>{codes.classCode}</strong></p><p>{copy.pupils.codesInfo}</p>{codes.pupils.map((pupil, index) => <div className="code-row" key={`${pupil.firstName}-print-${index}`}><strong>{pupil.firstName}</strong><span>{copy.pupils.personalCode}: <span className="code-value">{pupil.code}</span></span>{!pupil.consentGiven && <span>{copy.pupils.consentOff}</span>}</div>)}</section></>;
}

function QuestionEditor({ data, copy, language, onClose, onAction }: { data: BrowserData; copy: Copy; language: Language; onClose: () => void; onAction: (url: string, method?: string, body?: unknown, success?: string) => Promise<void> }) {
  const coreIds = new Set(copy.quizQuestions.filter((question) => question.kind !== "choice").map((question) => question.id));
  const [questions, setQuestions] = useState<EditableQuizQuestion[]>(() => data.questions.filter((question) => question.kind !== "choice").sort((first, second) => first.position - second.position).map((question) => ({
    id: question.id,
    kind: question.kind as EditableQuizQuestion["kind"],
    content: Object.fromEntries(languages.map((key) => [key, question.content?.[key] ?? ""])) as Record<Language, string>,
    options: Object.fromEntries(languages.map((key) => [key, question.options?.[key]?.map((option) => ({ ...option })) ?? []])) as Record<Language, QuizOption[]>,
  })));
  const [editingLanguage, setEditingLanguage] = useState<Language>(language);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const maxAnswerableQuestions = 28;
  const canAddQuestion = questions.length < maxAnswerableQuestions;

  const updateQuestion = (questionId: string, update: (question: EditableQuizQuestion) => EditableQuizQuestion) => {
    setQuestions((current) => current.map((question) => question.id === questionId ? update(question) : question));
  };

  const updatePrompt = (questionId: string, prompt: string) => updateQuestion(questionId, (question) => ({ ...question, content: { ...question.content, [editingLanguage]: prompt } }));

  const addPreset = (presetId: string) => {
    if (!canAddQuestion) { setError(copy.questionBuilder.maxQuestions); return; }
    if (questions.some((question) => question.id === presetId)) return;
    const content = Object.fromEntries(languages.map((key) => [key, translations[key].questionBank.find((question) => question.id === presetId)!.prompt])) as Record<Language, string>;
    const options = Object.fromEntries(languages.map((key) => [key, translations[key].quizQuestions.find((question) => question.id === "belonging1")!.answers.map((answer) => ({ ...answer }))])) as Record<Language, QuizOption[]>;
    setQuestions((current) => [...current, { id: presetId, kind: "belonging", content, options }]);
    setError("");
  };

  const addCustomQuestion = () => {
    if (!canAddQuestion) { setError(copy.questionBuilder.maxQuestions); return; }
    const questionId = `custom-${window.crypto.randomUUID()}`;
    const optionIds = [window.crypto.randomUUID(), window.crypto.randomUUID()].map((id) => `answer-${id}`);
    const options = Object.fromEntries(languages.map((key) => [key, optionIds.map((id) => ({ id, label: "" }))])) as Record<Language, QuizOption[]>;
    setQuestions((current) => [...current, { id: questionId, kind: "custom", content: { mk: "", sq: "", tr: "" }, options }]);
    setEditingLanguage(language);
    setError("");
  };

  const addAnswer = (questionId: string) => {
    const answerId = `answer-${window.crypto.randomUUID()}`;
    updateQuestion(questionId, (question) => ({ ...question, options: Object.fromEntries(languages.map((key) => [key, [...question.options[key], { id: answerId, label: "" }]])) as Record<Language, QuizOption[]> }));
  };

  const updateAnswer = (questionId: string, answerId: string, label: string) => updateQuestion(questionId, (question) => ({
    ...question,
    options: { ...question.options, [editingLanguage]: question.options[editingLanguage].map((answer) => answer.id === answerId ? { ...answer, label } : answer) },
  }));

  const removeAnswer = (questionId: string, answerId: string) => updateQuestion(questionId, (question) => ({
    ...question,
    options: Object.fromEntries(languages.map((key) => [key, question.options[key].filter((answer) => answer.id !== answerId)])) as Record<Language, QuizOption[]>,
  }));

  const save = async () => {
    if (questions.length > maxAnswerableQuestions) { setError(copy.questionBuilder.maxQuestions); return; }
    for (const question of questions) {
      if (languages.some((key) => !question.content[key].trim())) { setError(copy.questionBuilder.translationsRequired); return; }
      if (question.kind === "custom") {
        const optionsByLanguage = languages.map((key) => question.options[key]);
        if (optionsByLanguage.some((options) => options.length < 2)) { setError(copy.questionBuilder.minAnswers); return; }
        if (optionsByLanguage.some((options) => options.length > 6)) { setError(copy.questionBuilder.maxAnswers); return; }
        if (optionsByLanguage.some((options) => options.some((option) => !option.label.trim()))) { setError(copy.questionBuilder.translationsRequired); return; }
      }
    }
    setSaving(true);
    setError("");
    try {
      await onAction("/api/rounds/questions", "PATCH", { questions: questions.map((question) => ({ id: question.id, kind: question.kind, content: question.content, ...(question.kind === "custom" ? { options: question.options } : {}) })) }, copy.rounds.editSaved);
      onClose();
    } catch (caught) { setError(caught instanceof Error && caught.message === "questions_locked" ? copy.rounds.questionsLocked : copy.common.error); }
    finally { setSaving(false); }
  };
  const availablePresets = copy.questionBank.filter((preset) => !questions.some((question) => question.id === preset.id));
  return <div className="modal-backdrop no-print" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal question-editor-modal" role="dialog" aria-modal="true" aria-labelledby="question-editor-title"><div className="modal-heading"><div><h2 id="question-editor-title">{copy.questionBuilder.title}</h2><p>{copy.questionBuilder.description}</p></div><button className="icon-button" aria-label={copy.common.close} onClick={onClose}><Icon name="close" /></button></div>
    <div className="question-editor-toolbar"><div className="question-language-tabs" role="group" aria-label={copy.quiz.language}>{languages.map((key) => <button type="button" key={key} className={`button small ${editingLanguage === key ? "" : "secondary"}`} onClick={() => setEditingLanguage(key)}>{translations[key].meta.languageName}</button>)}</div><p className="question-editor-note">{copy.questionBuilder.safeNote}</p></div>
    <div className="question-editor-list">{questions.map((question, index) => {
      const isCore = coreIds.has(question.id);
      const answerOptions = question.options[editingLanguage] ?? [];
      return <article className="question-editor-item" key={question.id}><div className="question-editor-heading"><strong>{index + 1}. {copy.questionBuilder.prompt}</strong>{!isCore && <button type="button" className="button danger small" onClick={() => setQuestions((current) => current.filter((item) => item.id !== question.id))}>{copy.questionBuilder.removeQuestion}</button>}</div>
        <textarea id={`question-editor-${question.id}`} className="textarea" maxLength={240} aria-label={`${copy.questionBuilder.prompt} ${index + 1}`} value={question.content[editingLanguage]} readOnly={question.id.startsWith("belonging5") || question.id.startsWith("belonging6")} onChange={(event) => updatePrompt(question.id, event.target.value)} />
        <div className="question-answer-list"><div className="field-label">{copy.questionBuilder.answers}</div>{question.kind === "custom" ? answerOptions.map((answer, answerIndex) => <div className="question-answer-row" key={answer.id}><label className="sr-only" htmlFor={`answer-${question.id}-${answer.id}`}>{copy.questionBuilder.answers} {answerIndex + 1}</label><input id={`answer-${question.id}-${answer.id}`} className="input" maxLength={120} value={answer.label} onChange={(event) => updateAnswer(question.id, answer.id, event.target.value)} />{answerOptions.length > 2 && <button type="button" className="button danger small" onClick={() => removeAnswer(question.id, answer.id)}>{copy.questionBuilder.removeAnswer}</button>}</div>) : <div className="question-answer-preview">{answerOptions.map((answer) => <span className="badge" key={answer.id}>{answer.label}</span>)}</div>}
          {question.kind === "custom" && answerOptions.length < 6 && <button type="button" className="button secondary small" onClick={() => addAnswer(question.id)}>{copy.questionBuilder.addAnswer}</button>}
        </div>
      </article>;
    })}</div>
    <section className="prepared-question-section"><div><h3>{copy.questionBuilder.preparedTitle}</h3><p>{copy.questionBuilder.preparedDescription}</p></div>{availablePresets.map((preset) => <div className="prepared-question-row" key={preset.id}><span>{preset.prompt}</span><button type="button" className="button secondary small" disabled={!canAddQuestion} onClick={() => addPreset(preset.id)}>{copy.questionBuilder.addPrepared}</button></div>)}{availablePresets.length === 0 && <p className="signal-meta">{copy.questionBuilder.allPreparedAdded}</p>}</section>
    <button type="button" className="button secondary question-add-custom" disabled={!canAddQuestion} onClick={addCustomQuestion}>{copy.questionBuilder.addCustom}</button>
    {questions.length >= maxAnswerableQuestions && <p className="signal-meta">{copy.questionBuilder.maxQuestions}</p>}
    {error && <p className="login-error" style={{ marginTop: 12 }} role="alert">{error}</p>}<div className="modal-footer"><button className="button secondary" onClick={onClose}>{copy.common.cancel}</button><button className="button" disabled={saving} onClick={() => void save()}>{saving ? copy.common.loading : copy.common.save}</button></div></section></div>;
}
