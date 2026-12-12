export type Language = "mk" | "sq" | "tr";
export type Strength = "helping" | "cooperation" | "persistence" | "curiosity" | "creativity" | "organizing";
export type BelongingAnswer = "always" | "sometimes" | "rarely" | "prefer_not";
export type SignalType = "talk" | "observe" | "requested";
export type ActivityStatus = "suggested" | "approved" | "done";
export type QuizOption = { id: string; label: string; strength?: Strength };

export type Pupil = {
  id: string;
  firstName: string;
  accessCodeHash: string;
  consentGiven: boolean;
};

export type QuizQuestion = {
  id: string;
  kind: "situation" | "belonging" | "choice" | "custom";
  position: number;
  promptKey: string;
  editable: boolean;
  content?: Partial<Record<Language, string>>;
  options?: Partial<Record<Language, QuizOption[]>>;
};

export type PupilAnswer = {
  pupilId: string;
  roundId: string;
  questionId: string;
  answerKey: string;
  strength?: Strength;
};

export type PeerChoice = {
  pupilId: string;
  roundId: string;
  selectedPupilId: string;
  choiceOrder: 1 | 2;
};

export type Signal = {
  id: string;
  pupilId: string;
  roundId: string;
  type: SignalType;
  deadline: string;
  followedUpAt?: string;
};
export type HelpRequest = { id: string; pupilId: string; roundId: string; createdAt: string };

export type Round = { id: string; number: number; label: string; date: string; status: "open" | "closed" };

export type SuggestedGroup = {
  id: string;
  name: string;
  pupilIds: string[];
  accepted: boolean;
  reasons: Record<string, string[]>;
};

export type Activity = {
  id: string;
  focus: string[];
  titleKey: string;
  goalKey: string;
  durationMinutes: number;
  groupSizeKey: string;
  stepsKey: string;
};

export type ClassActivity = { id: string; activityId: string; roundId: string; status: ActivityStatus };

export type IskraData = {
  class: { id: string; name: string; grade: string; code: string; simulated: boolean };
  pupils: Pupil[];
  rounds: Round[];
  questions: QuizQuestion[];
  answers: PupilAnswer[];
  peerChoices: PeerChoice[];
  helpRequests: HelpRequest[];
  signals: Signal[];
  groups: SuggestedGroup[];
  activities: Activity[];
  classActivities: ClassActivity[];
};
