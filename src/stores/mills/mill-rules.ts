import { IBrew } from '../../interfaces/brew/iBrew';
import { IMill } from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';

/** Rules about grinders for new code, as pure functions of store data. */

type MillFields = Pick<DeepReadonly<IMill>, 'name' | 'finished'>;

export type MillSegment = 'open' | 'archive';

/**
 * The current and the archived grinders of the grinder page, each by name in
 * the order of the language. A grinder whose `finished` is neither true nor
 * false is in neither list.
 */
export function millLists<M extends MillFields>(
  mills: readonly M[],
): Record<MillSegment, M[]> {
  const byName = [...mills].sort((a, b) =>
    (a.name ?? '').localeCompare(b.name ?? ''),
  );
  return {
    open: byName.filter((mill) => mill.finished === false),
    archive: byName.filter((mill) => mill.finished === true),
  };
}

/** The grind setting of a brew, with the grinder speed when it has one. */
export function grindSetting(
  brew: Pick<IBrew, 'grind_size' | 'mill_speed'>,
): string {
  return brew.mill_speed > 0
    ? brew.grind_size + ' @ ' + brew.mill_speed
    : brew.grind_size;
}
