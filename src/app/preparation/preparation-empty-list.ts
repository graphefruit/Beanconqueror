import { AppText } from '../../interfaces/i18n/appText';
import { countKey } from '../../stores/core/count-key';
import { EmptyList } from '../../stores/preparations/preparation-list-rules';

/** What the list of the methods knows while it shows no row. */
interface EmptyFacts {
  readonly nothingToReset: boolean;
  readonly query: string;
  readonly isFiltered: boolean;
  /** Archived methods that the settings let be seen. */
  readonly inArchive: number;
  /** Those of them that the search and the filters of the current ones match. */
  readonly alsoArchived: number;
}

/**
 * No current method, with the way to the archive while there is one; nothing in the
 * archive; or nothing found, with a sentence about matching archived methods, where the
 * button takes back the search first and then the filters.
 */
export function emptyList(
  t: AppText,
  language: string,
  { nothingToReset, query, isFiltered, inArchive, alsoArchived }: EmptyFacts,
): EmptyList {
  if (nothingToReset) {
    return {
      text: t('PREPARATION_LIST_EMPTY'),
      note: '',
      button: 'add',
      action: t('ADD_PREPARATION'),
      second: inArchive > 0 ? t('GREEN_BEAN_LIST_SHOW_ARCHIVE') : '',
      live: false,
    };
  }
  if (!query && !isFiltered) {
    return {
      text: t('PREPARATION_LIST_NO_ARCHIVED'),
      note: '',
      button: undefined,
      action: '',
      second: '',
      live: false,
    };
  }
  const note = countKey(
    'PREPARATION_LIST_ARCHIVE_MATCHES',
    alsoArchived,
    language,
  );
  return {
    text: query
      ? t('PREPARATION_LIST_NO_HITS', { query })
      : t('PREPARATION_LIST_NONE_SHOWN'),
    note: alsoArchived > 0 ? t(note.key, note.params) : '',
    button: query ? 'search' : 'filters',
    action: t(query ? 'LIST_SEARCH_RESET' : 'LIST_FILTER_RESET_ALL'),
    second: '',
    live: true,
  };
}
