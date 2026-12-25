import type { TranslatedText } from '../../stores/delete-rules';
import { listText } from '../core/list-text';
import { GRIND_FIELDS } from './brew-draft-mill-rules';
import { isEmpty } from './brew-draft-rules';
import type { BrewEntry } from './brew-entry';
import { boxLabel } from './brew-field-rules';
import type { BrewMoment } from './changed-value-rules';
import { fieldView } from './field-view-rules';

/**
 * What the message says of a shot that was thrown away, as a pure function. Grind settings that
 * nobody has typed go with it where the grinder was put right after the shot: they would be wrong
 * for the next one, and nobody would see why they are gone.
 */
export function resetText(
  before: BrewMoment,
  { draft, stored }: BrewEntry,
): TranslatedText {
  const { facts, words } = before;
  const { t, language } = words;
  if (stored) {
    return { key: 'BREW_RESET.ANEW', params: {} };
  }
  const names = GRIND_FIELDS.filter(
    (field) =>
      facts.fields.includes(field) &&
      !isEmpty(field, facts.entry.draft.values) &&
      isEmpty(field, draft.values),
  ).map((field) => {
    const { text, unit } = fieldView(field, facts, words);
    return [t(boxLabel(field)), text, unit].filter((word) => !!word).join(' ');
  });
  if (names.length === 0) {
    return { key: 'BREW_RESET.DONE', params: {} };
  }
  const mill = facts.grindFor?.name;
  return {
    key: `BREW_RESET.${mill ? 'DONE_CLEARED_FOR' : 'DONE_CLEARED'}`,
    params: { names: listText(names, language), ...(mill && { mill }) },
  };
}
