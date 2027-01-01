import type {
  Question,
  QuestionAnswer,
} from '../../../components/ui/question-sheet/question-sheet.component';
import type { LeaveAnswer } from '../../../services/discardGuard/discard-guard';
import type { KeptEntry } from '../../../stores/brews/brew-entry-open-rules';
import {
  keptWhen,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import type { LeaveQuestion } from '../../../stores/brews/brew-leave-rules';
import { listText } from '../../../stores/core/list-text';

/** It can be saved as well, which closes the form by itself. */
export type BrewLeaveAnswer = LeaveAnswer | 'save';

export interface LeaveWords extends SourceWords {
  /** Undefined for a bean that was deleted. */
  readonly beanName: (uuid: string) => string | undefined;
  /** Its machine brews on, as nobody stops that with the form. */
  readonly machineRunsOn: boolean;
}

interface Texts {
  readonly title: string;
  readonly text: string;
  readonly stay: string;
}

const TEXTS: Readonly<Record<LeaveQuestion['about'], Texts>> = {
  draft: {
    title: 'BREW_LEAVE.DRAFT_TITLE',
    text: 'BREW_LEAVE.DRAFT_TEXT',
    stay: 'BREW_LEAVE.FILL_ON',
  },
  recording: {
    title: 'BREW_LEAVE.RECORDING_TITLE',
    text: 'BREW_LEAVE.RECORDING_TEXT',
    stay: 'BREW_LEAVE.GO_ON',
  },
  newRecording: {
    title: 'BREW_LEAVE.RECORDING_TITLE',
    text: 'BREW_LEAVE.RECORDING_ANEW_TEXT',
    stay: 'BREW_LEAVE.GO_ON',
  },
  shot: {
    title: 'BREW_LEAVE.SHOT_TITLE',
    text: 'BREW_LEAVE.SHOT_TEXT',
    stay: 'BREW_LEAVE.BACK',
  },
  changes: {
    title: 'BREW_LEAVE.CHANGES_TITLE',
    text: 'BREW_LEAVE.CHANGES_TEXT',
    stay: 'BREW_LEAVE.EDIT_ON',
  },
};

/** A question on leaving a brew, with the answers that it has. */
export function questionOf(
  question: LeaveQuestion,
  words: LeaveWords,
): Question<BrewLeaveAnswer> {
  const { t } = words;
  const { title, text, stay } = TEXTS[question.about];
  return {
    title: t(title),
    text:
      question.about === 'draft' && question.replaces
        ? replacesText(question.replaces, words)
        : textOf(question, t(text), words),
    answers: answersTo(question, t(stay), t),
  };
}

function textOf(
  { about }: LeaveQuestion,
  text: string,
  { t, machineRunsOn }: LeaveWords,
): string {
  const isRecorded = about === 'recording' || about === 'newRecording';
  return isRecorded && machineRunsOn
    ? `${text} ${t('BREW_LEAVE.MACHINE_RUNS_ON')}`
    : text;
}

/** First what loses nothing and is best done in most cases. Then what gives the brew up. */
function answersTo(
  { about }: LeaveQuestion,
  stay: string,
  t: LeaveWords['t'],
): readonly QuestionAnswer<BrewLeaveAnswer>[] {
  const discard = {
    answer: 'discard',
    text: t('BREW_LEAVE.DISCARD'),
    isDanger: true,
  } as const;
  if (about === 'recording' || about === 'newRecording') {
    return [{ answer: 'stay', text: stay, isMain: true }, discard];
  }
  return [
    about === 'draft'
      ? { answer: 'keep', text: t('BREW_LEAVE.KEEP'), isMain: true }
      : { answer: 'save', text: t('SAVE'), isMain: true },
    discard,
    { answer: 'stay', text: stay },
  ];
}

function replacesText({ entry, at }: KeptEntry, words: LeaveWords): string {
  const { t, language, beanName } = words;
  const { bean, bean_parts } = entry.draft.values;
  const names = (bean_parts ?? [{ bean }])
    .map((part) => beanName(part.bean))
    .filter((name) => name);
  const when = keptWhen(at, words);
  return names.length > 0
    ? t('BREW_LEAVE.DRAFT_REPLACES_NAMED', {
        when,
        beans: listText(names, language),
      })
    : t('BREW_LEAVE.DRAFT_REPLACES', { when });
}
