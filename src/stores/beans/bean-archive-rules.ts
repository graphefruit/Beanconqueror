import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { beanUuidsOfBrew, hasBeanParts } from '../brews/brew-bean-rules';
import { field, isStoredObject } from '../core/stored-entry-fields';

/** What archiving writes besides the archive mark. */
export interface ArchivedValues {
  readonly rating: number;
  readonly note: string;
}

/** What the archive sheet asks: the fields the bean form shows. */
export interface ArchiveAsks {
  readonly rating: boolean;
  readonly note: boolean;
}

/**
 * The fields of the bean form the sheet asks. Settings stored before a
 * field could be switched off ask it. With neither, the bean is archived at
 * once: the message after it offers Undo.
 */
export function archiveAsks(
  form: Partial<Pick<IBeanParameter, 'rating' | 'note'>> | undefined,
): ArchiveAsks {
  return { rating: form?.rating !== false, note: form?.note !== false };
}

/**
 * The rating of every brew of the bean, 0 for an unrated one, in one pass
 * over the stored brews; a brew of several beans counts for each.
 */
export function brewRatingsOfBean(
  storedBrews: readonly unknown[],
  uuid: string,
): number[] {
  return storedBrews
    .filter(isStoredObject)
    .filter((brew) =>
      hasBeanParts(brew)
        ? beanUuidsOfBrew(brew).includes(uuid)
        : field(brew, 'bean', '') === uuid,
    )
    .map((brew) => Number(field(brew, 'rating', 0)) || 0);
}

/**
 * What Undo of archiving writes: the bean back in stock, its rating and
 * note as before where they still hold what archiving wrote; a value
 * changed since stays.
 */
export function unarchivedValues(
  stored: ArchivedValues,
  before: ArchivedValues,
  after: ArchivedValues,
): ArchivedValues {
  return {
    rating: stored.rating === after.rating ? before.rating : stored.rating,
    note: stored.note === after.note ? before.note : stored.note,
  };
}
