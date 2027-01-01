import type { AppText } from '../../../../interfaces/i18n/appText';
import { countKey } from '../../../../stores/core/count-key';
import { listText } from '../../../../stores/core/list-text';
import type { ChangeAsked } from '../../sheets/change-title-rules';
import type { ChangedRow, ChosenNames } from '../../sheets/change-view';

/** The card that says what was chosen last. */
export interface ChangedView {
  /** "Preparation changed". */
  readonly title: string;
  /** "before: Sanremo YOU · also changed: Grind setting, Dose and 2 more". */
  readonly more: string;
}

/** So many of the other values are named, the others counted. */
const NAMED = 2;

export function changedView(
  title: string,
  { now, before }: ChosenNames,
  rows: readonly ChangedRow[],
  {
    machines: { goes } = {},
    installed,
  }: Pick<ChangeAsked, 'machines' | 'installed'>,
  { t, language }: { readonly t: AppText; readonly language: string },
): ChangedView {
  const named = rows.slice(0, NAMED).map(({ name }) => name);
  const left = rows.length - named.length;
  const counted = countKey('BREW_CHANGE.MORE', left, language);
  const names =
    left > 0
      ? listText([named.join(', '), t(counted.key, counted.params)], language)
      : named.join(', ');
  return {
    title,
    more: [
      // A bean that was taken out has nothing before it but itself.
      before ? t('BREW_CHANGE.BEFORE', { name: before }) : now,
      ...(goes ? [t('BREW_CHANGE.LET_GO', { machine: goes })] : []),
      ...(installed ? [t('BREW_CHANGE.INSTALLED', { burr: installed })] : []),
      ...(names ? [t('BREW_CHANGE.ALSO', { names })] : []),
    ].join(' · '),
  };
}
