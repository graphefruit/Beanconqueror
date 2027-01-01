import type { Sentence } from '../../../interfaces/i18n/sentence';
import type { DeviceWords } from '../../../stores/brews/device-text';
import type { MachineFacts, MachinePart } from '../machines/machine-face';
import type { ShownMachine } from './shown-machine';

/** What the sheet of a machine shows of it right now. */
export interface MachineSheetView {
  readonly title: string;
  /** What to look at while the machine cannot be reached. */
  readonly away?: Sentence;
  /** What is chosen, to read. */
  readonly parts: readonly MachinePart[];
  /** There where something can be chosen, in place of the parts. */
  readonly choice?: { readonly params: unknown; readonly at: MachineFacts };
}

/**
 * Something is chosen before the shot, at a machine that can be started. In the shot and
 * after it the choice is what the brew is made with. That of a stored brew can be put right.
 * Undefined where there is nothing to choose and nothing to say.
 */
export function machineSheetView(
  shown: ShownMachine,
  words: DeviceWords,
): MachineSheetView | undefined {
  const { name, face } = shown;
  if (!face) {
    return undefined;
  }
  const isAway = isAwayBeforeShot(shown);
  const choice = isAway ? undefined : choiceOf(shown);
  const parts = choice ? [] : partsOf(shown, words);
  return choice || isAway || parts.length > 0
    ? {
        title: name,
        ...(isAway && { away: awayText(face.awayCheck, words) }),
        parts,
        ...(choice && { choice }),
      }
    : undefined;
}

function isAwayBeforeShot({ stands, facts }: ShownMachine): boolean {
  return facts.phase === 'before' && stands?.warn === true;
}

function choiceOf({
  chosen,
  face,
  isAsStored,
  facts,
}: ShownMachine): MachineSheetView['choice'] {
  if (!chosen || !face.sheet) {
    return undefined;
  }
  if (isAsStored) {
    // Nothing is stopped any more, so that needs no scale.
    return { params: chosen.params, at: { ...facts, isWeighed: true } };
  }
  return facts.phase === 'before'
    ? { params: chosen.params, at: facts }
    : undefined;
}

function partsOf(
  { chosen, face, facts }: ShownMachine,
  words: DeviceWords,
): readonly MachinePart[] {
  return (chosen && face.parts?.(chosen.params, facts, words)) ?? [];
}

function awayText(
  check = 'BREW_MACHINE.AWAY_CHECK',
  { t }: DeviceWords,
): Sentence {
  return [{ strong: `${t('SANREMO_MACHINE_AWAY_TITLE')}.` }, ` ${t(check)}`];
}
