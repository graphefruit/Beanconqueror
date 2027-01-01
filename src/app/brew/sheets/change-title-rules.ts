import type { AppText } from '../../../interfaces/i18n/appText';
import type { ChosenKind } from '../../../stores/brews/chosen-kind-rules';

/** What a choice is called in the sheet and the line that tell of it, and what goes with it. */

/** What else decides about the words. */
export interface ChangeAsked {
  /** Nothing is changed yet: somebody is asked whether it is to be. */
  readonly isAsked: boolean;
  /** It only puts right what a shot was made with. */
  readonly isOver: boolean;
  /** Their names; '' for none. */
  readonly machines?: { readonly goes?: string; readonly comes?: string };
  /** The burrs that were installed with it; '' for none. */
  readonly installed?: string;
  /** What is chosen at them, "P1"; '' for nothing. */
  readonly programs?: { readonly before: string; readonly now: string };
}

const TITLES: Readonly<Record<ChosenKind, string>> = {
  bean: 'BEAN',
  beanGone: 'BEAN_GONE',
  method: 'METHOD',
  mill: 'GRINDER',
  burrs: 'BURRS',
  source: 'SOURCE',
};

/** "Change grinder" before, "Grinder changed" after that; of a shot it is corrected. */
export function titleKey(
  kind: ChosenKind,
  { isAsked, isOver }: ChangeAsked,
): string {
  const ask = isAsked ? 'ASK_' : '';
  const isCorrected = isOver && kind !== 'source' && kind !== 'beanGone';
  return `BREW_CHANGE.${ask}${TITLES[kind]}${isCorrected ? '_RIGHT' : ''}`;
}

/** What becomes of the machines, before it happens. */
export function machinesText(
  { isAsked, machines: { goes, comes } = {} }: ChangeAsked,
  t: AppText,
): readonly string[] {
  return isAsked
    ? [
        ...(goes ? [t('BREW_CHANGE.LETS_GO', { machine: goes })] : []),
        ...(comes ? [t('BREW_CHANGE.CONNECTS', { machine: comes })] : []),
      ]
    : [];
}
