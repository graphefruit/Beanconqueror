import { sentenceOf, type Sentence } from '../../../interfaces/i18n/sentence';
import {
  whenSentence,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import { boxLabel } from '../../../stores/brews/brew-field-rules';
import type { GrindField } from '../../../stores/brews/brew-prefill-index';
import type { ChangeOrigin } from '../../../stores/brews/change-origin-rules';
import { listText } from '../../../stores/core/list-text';

/** What the names in the sentence of the sources go by. */
export interface MadeWith {
  /** The name of the method that the brew has now. */
  readonly method: string;
  /** Its grinder has several burrs, so what was ground with it goes by them. */
  readonly hasBurrs: boolean;
  /** The name of its bean where the sheet shows another one, which has gone. */
  readonly bean?: string;
}

/** As the page of the machine calls what a new brew begins with. */
const STARTS = {
  fixed: 'PREPARATION_MACHINE_STOP_START_FIXED',
  bean: 'PREPARATION_MACHINE_STOP_START_BEAN',
  last: 'PREPARATION_MACHINE_STOP_START_LAST',
} as const;

/** Where a value is from that came with the choice, or why there is none. */
export function originText(
  origin: ChangeOrigin,
  { method, hasBurrs, bean }: MadeWith,
  words: SourceWords,
): Sentence {
  const { t, language } = words;
  const namesOf = (fields: readonly GrindField[]) =>
    listText(
      fields.map((field) => t(boxLabel(field))),
      language,
    );
  switch (origin.by) {
    case 'brew': {
      const like = origin.isOffered
        ? 'BREW_CHANGE.OFFERED_LIKE'
        : 'BREW_SOURCE.FILLED_LIKE';
      return sentenceOf(t, like, { when: whenSentence(origin.at, words) });
    }
    case 'bean': {
      const last = bean ? 'LAST_WITH_NAMED_BEAN' : 'LAST_WITH_BEAN';
      return t(`BREW_CHANGE.${last}`, { names: namesOf(origin.fields), bean });
    }
    case 'mill': {
      const last = hasBurrs ? 'LAST_WITH_BURRS' : 'LAST_WITH_GRINDER';
      return t(`BREW_CHANGE.${last}`, { names: namesOf(origin.fields) });
    }
    case 'vessel':
      return t('BREW_CHANGE.LAST_VESSEL');
    case 'stop':
      return t('BREW_CHANGE.STOP_START', { start: t(STARTS[origin.from]) });
    case 'noBrew':
      return t('BREW_CHANGE.NO_BREW');
    case 'noGrind':
      return t(`BREW_CHANGE.${hasBurrs ? 'NO_GRIND_BURRS' : 'NO_GRIND'}`);
    case 'off':
      return t(`BREW_CHANGE.${origin.isElsewhere ? 'OFF_HERE' : 'OFF'}`, {
        method,
      });
    case 'notFilled':
      return t('BREW_CHANGE.NOT_FILLED', { names: namesOf(origin.fields) });
  }
}
