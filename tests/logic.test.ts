import { describe, expect, it } from "vitest";
import { addCalendarDays, addSchoolDays, classifySignal, mutualChoiceIds, suggestGroups } from "@/lib/logic";
import type { PeerChoice, Pupil, PupilAnswer, Round, Strength } from "@/lib/types";

const pupils: Pupil[] = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id, firstName: id, accessCodeHash: "x", consentGiven: true }));
const round: Round = { id: "r2", number: 2, label: "Round 2", date: "2026-11-12", status: "open" };

describe("signal rules", () => {
  it("counts school days and skips weekends", () => {
    expect(addSchoolDays("2026-11-12", 2)).toBe("2026-11-16");
  });

  it("sets the observe deadline one calendar week later", () => {
    expect(addCalendarDays("2026-11-12", 7)).toBe("2026-11-19");
  });

  it("sets an asked-to-talk deadline before the other signal rules", () => {
    const signal = classifySignal({ pupilId: "a", round, answers: [{ pupilId: "a", roundId: "r2", questionId: "q", answerKey: "rarely" }], choices: [], pupils, askedToTalk: true });
    expect(signal?.type).toBe("requested");
    expect(signal?.deadline).toBe("2026-11-16");
  });

  it("suggests talk for rarely with no mutual choice", () => {
    const signal = classifySignal({ pupilId: "a", round, answers: [{ pupilId: "a", roundId: "r2", questionId: "q", answerKey: "rarely" }], choices: [], pupils });
    expect(signal?.type).toBe("talk");
    expect(signal?.deadline).toBe("2026-11-19");
  });

  it("suggests talk for rarely in two consecutive rounds even with a mutual choice", () => {
    const previousRound: Round = { id: "r1", number: 1, label: "Round 1", date: "2026-10-01", status: "closed" };
    const choices: PeerChoice[] = [
      { pupilId: "a", roundId: "r2", selectedPupilId: "b", choiceOrder: 1 },
      { pupilId: "b", roundId: "r2", selectedPupilId: "a", choiceOrder: 1 },
    ];
    const answers: PupilAnswer[] = [
      { pupilId: "a", roundId: "r1", questionId: "belonging1", answerKey: "rarely" },
      { pupilId: "a", roundId: "r2", questionId: "belonging1", answerKey: "rarely" },
    ];
    const signal = classifySignal({ pupilId: "a", round, previousRound, answers, choices, pupils });
    expect(signal?.type).toBe("talk");
  });

  it("does not count prefer-not-to-say answers", () => {
    const signal = classifySignal({ pupilId: "a", round, answers: [{ pupilId: "a", roundId: "r2", questionId: "q", answerKey: "prefer_not" }], choices: [], pupils });
    expect(signal).toBeNull();
  });

  it("suggests observe for sometimes even with a mutual choice", () => {
    const choices: PeerChoice[] = [
      { pupilId: "a", roundId: "r2", selectedPupilId: "b", choiceOrder: 1 },
      { pupilId: "b", roundId: "r2", selectedPupilId: "a", choiceOrder: 1 },
    ];
    const signal = classifySignal({ pupilId: "a", round, answers: [{ pupilId: "a", roundId: "r2", questionId: "q", answerKey: "sometimes" }], choices, pupils });
    expect(signal?.type).toBe("observe");
  });
});

describe("group suggestions", () => {
  it("recognizes mutual choices", () => {
    const choices: PeerChoice[] = [
      { pupilId: "a", roundId: "r2", selectedPupilId: "b", choiceOrder: 1 },
      { pupilId: "b", roundId: "r2", selectedPupilId: "a", choiceOrder: 1 },
    ];
    expect([...mutualChoiceIds(pupils, choices, "r2")].sort()).toEqual(["a", "b"]);
  });

  it("keeps groups within 3–4 when possible and pairs a no-mutual pupil with a chosen peer", () => {
    const choices: PeerChoice[] = [
      { pupilId: "a", roundId: "r2", selectedPupilId: "b", choiceOrder: 1 },
      { pupilId: "a", roundId: "r2", selectedPupilId: "c", choiceOrder: 2 },
      { pupilId: "d", roundId: "r2", selectedPupilId: "e", choiceOrder: 1 },
      { pupilId: "e", roundId: "r2", selectedPupilId: "d", choiceOrder: 1 },
    ];
    const strengths = Object.fromEntries(pupils.map((pupil, index) => [pupil.id, [(["helping", "curiosity", "creativity", "persistence", "cooperation", "organizing"] as Strength[])[index % 6]]])) as Record<string, Strength[]>;
    const groups = suggestGroups({ pupils, strengths, choices, roundId: "r2" });
    expect(groups.flatMap((group) => group.pupilIds).sort()).toEqual(pupils.map((pupil) => pupil.id).sort());
    expect(groups.every((group) => group.pupilIds.length >= 3 && group.pupilIds.length <= 4)).toBe(true);
    expect(groups.some((group) => group.pupilIds.includes("a") && group.pupilIds.includes("b"))).toBe(true);
  });

  it("covers a class of 25 without groups smaller than three or larger than four", () => {
    const classPupils: Pupil[] = Array.from({ length: 25 }, (_, index) => ({ id: `p${index}`, firstName: `Pupil ${index}`, accessCodeHash: "x", consentGiven: true }));
    const classChoices: PeerChoice[] = classPupils.flatMap((pupil, index) => [
      { pupilId: pupil.id, roundId: "r2", selectedPupilId: classPupils[(index + 1) % classPupils.length].id, choiceOrder: 1 as const },
      { pupilId: pupil.id, roundId: "r2", selectedPupilId: classPupils[(index + 2) % classPupils.length].id, choiceOrder: 2 as const },
    ]);
    const classStrengths = Object.fromEntries(classPupils.map((pupil, index) => [pupil.id, [(["helping", "cooperation", "persistence", "curiosity", "creativity", "organizing"] as Strength[])[index % 6]]])) as Record<string, Strength[]>;
    const groups = suggestGroups({ pupils: classPupils, strengths: classStrengths, choices: classChoices, roundId: "r2" });
    expect(groups.flatMap((group) => group.pupilIds).sort()).toEqual(classPupils.map((pupil) => pupil.id).sort());
    expect(groups.every((group) => group.pupilIds.length >= 3 && group.pupilIds.length <= 4)).toBe(true);
  });

  it("does not produce invalid groups when five pupils cannot be split into groups of 3–4", () => {
    const fivePupils = pupils.slice(0, 5);
    expect(suggestGroups({ pupils: fivePupils, strengths: {}, choices: [], roundId: "r2" })).toEqual([]);
  });
});
