import type { AppText } from '../../../../interfaces/i18n/appText';
import type { DraftChange } from '../../../../stores/brews/brew-draft';
import { boxLabel } from '../../../../stores/brews/brew-field-rules';
import { listText } from '../../../../stores/core/list-text';

/** The line that says what the last choice has changed. */
export interface ChangedView {
  readonly text: string;
}

/** Undefined where nothing followed the choice. */
export function changedView(
  change: DraftChange | undefined,
  { t, language }: { readonly t: AppText; readonly language: string },
): ChangedView | undefined {
  const names = (change?.fields ?? []).map(({ field }) => t(boxLabel(field)));
  return names.length > 0 ? { text: listText(names, language) } : undefined;
}
