import type { BelongingAnswer, PeerChoice, PupilAnswer, Pupil, Round, Signal, SignalType, Strength } from "@/lib/types";

export function addSchoolDays(startDate: string, count: number): string {
  const date = new Date(`${startDate}T12:00:00.000Z`);
  let added = 0;
  while (added < count) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) added += 1;
  }
  return date.toISOString().slice(0, 10);
}

export function addCalendarDays(startDate: string, count: number): string {
  const date = new Date(`${startDate}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function mutualChoiceIds(pupils: Pupil[], choices: PeerChoice[], roundId: string): Set<string> {
  const roundChoices = choices.filter((choice) => choice.roundId === roundId);
  const picked = new Set(roundChoices.map((choice) => `${choice.pupilId}:${choice.selectedPupilId}`));
  const mutual = new Set<string>();
  for (const choice of roundChoices) {
    if (picked.has(`${choice.selectedPupilId}:${choice.pupilId}`)) {
      mutual.add(choice.pupilId);
      mutual.add(choice.selectedPupilId);
    }
  }
  return new Set(pupils.filter((pupil) => mutual.has(pupil.id)).map((pupil) => pupil.id));
}

export function pupilsWithoutMutualChoice(pupils: Pupil[], choices: PeerChoice[], roundId: string): string[] {
  const mutualIds = mutualChoiceIds(pupils, choices, roundId);
  return pupils.filter((pupil) => !mutualIds.has(pupil.id)).map((pupil) => pupil.id);
}

function hasBelongingAnswer(answers: PupilAnswer[], pupilId: string, roundId: string, value: BelongingAnswer): boolean {
  return answers.some((answer) => answer.pupilId === pupilId && answer.roundId === roundId && answer.answerKey === value);
}

export function classifySignal(input: {
  pupilId: string;
  round: Round;
  previousRound?: Round;
  answers: PupilAnswer[];
  choices: PeerChoice[];
  pupils: Pupil[];
  askedToTalk?: boolean;
  signalDate?: string;
}): Omit<Signal, "id" | "followedUpAt"> | null {
  const { pupilId, round, previousRound, answers, choices, pupils, askedToTalk, signalDate = round.date } = input;
  let type: SignalType | null = null;
  let deadlineDays = 0;

  if (askedToTalk) {
    type = "requested";
    deadlineDays = 2;
  } else {
    const rarelyNow = hasBelongingAnswer(answers, pupilId, round.id, "rarely");
    const rarelyPreviously = previousRound?.number === round.number - 1 ? hasBelongingAnswer(answers, pupilId, previousRound.id, "rarely") : false;
    const noMutualChoice = pupilsWithoutMutualChoice(pupils, choices, round.id).includes(pupilId);
    if ((rarelyNow && noMutualChoice) || (rarelyNow && rarelyPreviously)) {
      type = "talk";
      deadlineDays = 5;
    } else if (answers.some((answer) => answer.pupilId === pupilId && answer.roundId === round.id && (answer.answerKey === "sometimes" || answer.answerKey === "rarely"))) {
      type = "observe";
      deadlineDays = 7;
    }
  }

  if (!type) return null;
  const deadline = type === "observe" ? addCalendarDays(signalDate, 7) : addSchoolDays(signalDate, deadlineDays);
  return { pupilId, roundId: round.id, type, deadline };
}

export function calculateStrengths(answers: PupilAnswer[], pupilId: string, roundId: string): Strength[] {
  const counts = new Map<Strength, number>();
  for (const answer of answers) {
    if (answer.pupilId === pupilId && answer.roundId === roundId && answer.strength) {
      counts.set(answer.strength, (counts.get(answer.strength) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((first, second) => second[1] - first[1]).slice(0, 2).map(([strength]) => strength);
}

function makeGroupSizes(pupilCount: number): number[] {
  if (pupilCount < 3 || pupilCount === 5) return [];
  if (pupilCount <= 4) return [pupilCount];
  const groupCount = Math.ceil(pupilCount / 4);
  const smallGroupSize = Math.floor(pupilCount / groupCount);
  const largerGroupCount = pupilCount % groupCount;
  return Array.from({ length: groupCount }, (_, index) => smallGroupSize + (index < largerGroupCount ? 1 : 0));
}

export function suggestGroups(input: {
  pupils: Pupil[];
  strengths: Record<string, Strength[]>;
  choices: PeerChoice[];
  roundId: string;
}): { name: string; pupilIds: string[]; reasons: Record<string, string[]> }[] {
  const { pupils, strengths, choices, roundId } = input;
  const sizes = makeGroupSizes(pupils.length);
  if (sizes.length === 0) return [];
  const groups = sizes.map((_, index) => ({ name: `group-${index + 1}`, pupilIds: [] as string[], reasons: {} as Record<string, string[]> }));
  const capacities = [...sizes];
  const placed = new Set<string>();
  const peerByPupil = new Map<string, string[]>();
  for (const choice of choices.filter((candidate) => candidate.roundId === roundId)) {
    peerByPupil.set(choice.pupilId, [...(peerByPupil.get(choice.pupilId) ?? []), choice.selectedPupilId]);
  }
  const noMutual = new Set(pupilsWithoutMutualChoice(pupils, choices, roundId));
  const byId = new Map(pupils.map((pupil) => [pupil.id, pupil]));

  const put = (groupIndex: number, pupilId: string, reason?: string) => {
    groups[groupIndex].pupilIds.push(pupilId);
    capacities[groupIndex] -= 1;
    placed.add(pupilId);
    if (reason) groups[groupIndex].reasons[pupilId] = [...(groups[groupIndex].reasons[pupilId] ?? []), reason];
  };

  for (const pupilId of noMutual) {
    if (placed.has(pupilId)) continue;
    const preferredIds = (peerByPupil.get(pupilId) ?? []).filter((id) => byId.has(id));
    const preferredInGroup = groups.findIndex((group, index) => capacities[index] > 0 && group.pupilIds.some((id) => preferredIds.includes(id)));
    if (preferredInGroup >= 0) {
      put(preferredInGroup, pupilId, "chosen_peer");
      continue;
    }

    const preferredUnplaced = preferredIds.find((id) => !placed.has(id));
    if (preferredUnplaced) {
      const groupIndex = capacities.findIndex((capacity) => capacity >= 2);
      if (groupIndex >= 0) {
        put(groupIndex, preferredUnplaced, "chosen_by_pupil");
        put(groupIndex, pupilId, "chosen_peer");
        continue;
      }
    }

    const helperGroupIndex = groups.findIndex((group, index) => capacities[index] > 0 && group.pupilIds.some((id) => strengths[id]?.includes("helping")));
    if (helperGroupIndex >= 0) {
      put(helperGroupIndex, pupilId, "includes_helping");
      continue;
    }

    const helperUnplaced = pupils.find((candidate) => !placed.has(candidate.id) && candidate.id !== pupilId && strengths[candidate.id]?.includes("helping"));
    const groupIndex = capacities.findIndex((capacity) => capacity >= (helperUnplaced ? 2 : 1));
    if (groupIndex >= 0) {
      if (helperUnplaced) put(groupIndex, helperUnplaced.id, "helping");
      put(groupIndex, pupilId, helperUnplaced ? "includes_helping" : "balanced");
    }
  }

  const remaining = pupils.filter((pupil) => !placed.has(pupil.id)).sort((first, second) => (strengths[second.id]?.length ?? 0) - (strengths[first.id]?.length ?? 0));
  for (const pupil of remaining) {
    const pupilStrengths = strengths[pupil.id] ?? [];
    let bestIndex = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let index = 0; index < groups.length; index += 1) {
      if (capacities[index] <= 0) continue;
      const counts = new Map<Strength, number>();
      for (const memberId of groups[index].pupilIds) {
        for (const strength of strengths[memberId] ?? []) counts.set(strength, (counts.get(strength) ?? 0) + 1);
      }
      const score = pupilStrengths.reduce((sum, strength) => sum + (counts.get(strength) ?? 0) * 3, 0) + groups[index].pupilIds.length / 10;
      if (score < bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }
    if (bestIndex >= 0) put(bestIndex, pupil.id, "strengths_spread");
  }

  return groups.map((group) => ({ ...group, name: `Group ${group.name.split("-")[1]}` }));
}
