import type { Activity, IskraData, PeerChoice, PupilAnswer, Strength } from "@/lib/types";
import { addSchoolDays, classifySignal } from "@/lib/logic";
import activityCatalog from "@/activity-catalog.json";
import mk from "@/i18n/mk.json";
import sq from "@/i18n/sq.json";
import tr from "@/i18n/tr.json";

const names = ["Marko", "Ana", "Elena", "David", "Sara", "Filip", "Mila", "Stefan", "Lina", "Nikola", "Lea", "Andrej", "Teona", "Petar", "Jana", "Damjan", "Ema", "Bojan", "Nina", "Viktor", "Iva", "Matej", "Mia", "Aleks", "Dora"];
const situations = ["situation1", "situation2", "situation3", "situation4", "situation5", "situation6"];
const belonging = ["belonging1", "belonging2", "belonging3", "belonging4"];
const localeFiles = { mk, sq, tr };

function dateDaysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export const demoActivities: Activity[] = activityCatalog;

export function createDemoData(): IskraData {
  const pupils = names.map((firstName, index) => ({ id: `pupil-${index + 1}`, firstName, accessCodeHash: `demo-${index + 1}`, consentGiven: true }));
  const rounds = [
    { id: "round-1", number: 1, label: "Round 1", date: dateDaysAgo(49), status: "closed" as const },
    { id: "round-2", number: 2, label: "Round 2", date: dateDaysAgo(7), status: "open" as const },
  ];
  const questions = mk.quizQuestions.map((question, index) => ({
    id: question.id,
    kind: question.kind as "situation" | "belonging" | "choice",
    position: index + 1,
    promptKey: question.id,
    editable: question.kind !== "choice",
    content: Object.fromEntries((Object.keys(localeFiles) as (keyof typeof localeFiles)[]).map((language) => [language, localeFiles[language].quizQuestions[index].prompt])),
    options: Object.fromEntries((Object.keys(localeFiles) as (keyof typeof localeFiles)[]).map((language) => [language, localeFiles[language].quizQuestions[index].answers.map((answer) => ({ id: answer.id, label: answer.label, ...("strength" in answer && typeof answer.strength === "string" ? { strength: answer.strength as Strength } : {}) }))])),
  }));
  const answers: PupilAnswer[] = [];
  const peerChoices: PeerChoice[] = [];
  for (const round of rounds) {
    pupils.forEach((pupil, index) => {
      situations.forEach((_, questionIndex) => {
        const answerOption = mk.quizQuestions[questionIndex].answers[(index + questionIndex) % 4];
        answers.push({
          pupilId: pupil.id,
          roundId: round.id,
          questionId: situations[questionIndex],
          answerKey: `option${(index + questionIndex) % 4 + 1}`,
          strength: "strength" in answerOption ? (answerOption.strength as Strength) : undefined,
        });
      });
      belonging.forEach((_, questionIndex) => {
        const basis = (index + questionIndex * 2 + (round.number - 1)) % 9;
        let answerKey = basis < 6 ? "always" : basis < 8 ? "sometimes" : "rarely";
        if (index === 0) answerKey = round.number === 1 && questionIndex === 0 ? "rarely" : round.number === 2 && questionIndex === 0 ? "sometimes" : "always";
        answers.push({ pupilId: pupil.id, roundId: round.id, questionId: belonging[questionIndex], answerKey });
      });
      const firstChoice = index === 0 ? (round.number === 1 ? 3 : 1) : (index + 1) % pupils.length;
      const secondChoice = index === 0 ? (round.number === 1 ? 5 : 4) : (index + 5) % pupils.length;
      peerChoices.push({ pupilId: pupil.id, roundId: round.id, selectedPupilId: pupils[firstChoice].id, choiceOrder: 1 });
      peerChoices.push({ pupilId: pupil.id, roundId: round.id, selectedPupilId: pupils[secondChoice].id, choiceOrder: 2 });
    });
    if (round.number === 2) {
      const anaFirstChoice = peerChoices.find((choice) => choice.pupilId === pupils[1].id && choice.roundId === round.id && choice.choiceOrder === 1);
      if (anaFirstChoice) anaFirstChoice.selectedPupilId = pupils[0].id;
    }
  }
  const helpRequests = [{ id: "help-1", pupilId: "pupil-18", roundId: "round-2", createdAt: `${rounds[1].date}T09:00:00.000Z` }];
  const signals = rounds.flatMap((round) => pupils.flatMap((pupil, index) => {
    const previousRound = rounds.find((candidate) => candidate.number === round.number - 1);
    const signal = classifySignal({ pupilId: pupil.id, round, previousRound, answers, choices: peerChoices, pupils, askedToTalk: helpRequests.some((request) => request.pupilId === pupil.id && request.roundId === round.id) });
    if (!signal) return [];
    const followedUpAt = round.number === 1 ? addSchoolDays(round.date, signal.type === "observe" ? 4 : 3) : index % 3 === 0 ? addSchoolDays(round.date, signal.type === "requested" ? 1 : 3) : undefined;
    return [{ ...signal, id: `signal-${round.number}-${index + 1}`, followedUpAt }];
  }));
  return {
    class: { id: "class-demo", name: "6-A", grade: "6", code: "ISKRA6", simulated: true },
    pupils,
    rounds,
    questions,
    answers,
    peerChoices,
    helpRequests,
    signals,
    groups: [],
    activities: demoActivities,
    classActivities: [
      { id: "class-activity-1", activityId: "activity-2", roundId: "round-1", status: "done" },
      { id: "class-activity-2", activityId: "activity-6", roundId: "round-2", status: "suggested" },
    ],
  };
}

export function getDemoCode(index: number): string {
  return `ISK-${String(index + 1).padStart(3, "0")}`;
}
