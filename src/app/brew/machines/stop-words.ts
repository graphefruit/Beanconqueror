import {
  sentenceOf,
  type Sentence,
  type ValueFigure,
} from '../../../interfaces/i18n/sentence';
import type { DeviceWords } from '../../../stores/brews/device-text';
import { liveTargetText } from '../../../stores/brews/live-view-rules';
import type { MachineFacts, MachinePart } from './machine-face';

/** The weight at which the app stops a shot, in the words that all machines share; 0 g is off. */

type StopFacts = Pick<MachineFacts, 'phase' | 'isWeighed'>;

function gramsOf(grams: number, language: string): ValueFigure {
  const target = { by: 'machine', grams } as const;
  return {
    number: liveTargetText(target, { barista: false }, language),
    unit: 'g',
  };
}

/** "The app stops at 36 g", or `without`: what the shot does where nothing stops it there. */
export function stopLine(
  grams: number,
  { phase, isWeighed }: StopFacts,
  without: Sentence,
  { t, language }: DeviceWords,
): Sentence {
  const weight = { grams: gramsOf(grams, language) };
  if (phase === 'done') {
    return grams > 0
      ? sentenceOf(t, 'BREW_MACHINE.STOPPED_AT', weight)
      : t('BREW_MACHINE.NO_STOP');
  }
  return grams > 0 && isWeighed
    ? sentenceOf(t, 'BREW_MACHINE.STOPS_AT', weight)
    : without;
}

export function stopPart(
  grams: number,
  { phase, isWeighed }: StopFacts,
  { t, language }: DeviceWords,
): MachinePart {
  const name = t('PREPARATION_MACHINE_STOP_AT_WEIGHT');
  if (!isWeighed && phase !== 'done') {
    return { name, value: t('BREW_MACHINE.NEEDS_SCALE') };
  }
  return {
    name,
    value: grams > 0 ? [gramsOf(grams, language)] : t('BREW_MACHINE.NONE'),
  };
}

/** As the page of the machine calls what a new brew begins with. */
const SOURCES = {
  own: 'BREW_SOURCE.OWN',
  fixed: 'PREPARATION_MACHINE_STOP_START_FIXED',
  bean: 'PREPARATION_MACHINE_STOP_START_BEAN',
  last: 'PREPARATION_MACHINE_STOP_START_LAST',
} as const;

/**
 * Where the weight comes from, and what it holds for: "Per bean · P1". With the brew that is
 * repeated all of it came, which the head of the form says.
 */
export function stopSource(
  from: MachineFacts['stopFrom'],
  program: string,
  { t }: Pick<DeviceWords, 't'>,
): string {
  const source = from && from !== 'form' ? t(SOURCES[from]) : '';
  return [source, program].filter((text) => text !== '').join(' · ');
}
