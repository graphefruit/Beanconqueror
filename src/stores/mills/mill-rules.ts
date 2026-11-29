import { IBrew } from '../../interfaces/brew/iBrew';
import { IMill } from '../../interfaces/mill/iMill';
import { hasPhotos } from '../beans/bean-rules';
import { EquipmentUsage } from '../brews/brew-usage.store';
import { DeepReadonly } from '../core/read-only';
import { field } from '../core/stored-entry-fields';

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

/** A grinder in the grinder chooser with what it shows of its last brew. */
export interface MillChoice<M> {
  readonly mill: M;
  /** Time of the last brew, undefined when the grinder has no brews. */
  readonly lastUsed: number | undefined;
  /** Grind setting of the last brew, '-' when the grinder has no brews. */
  readonly grindSetting: string;
  readonly photos: boolean;
}

/**
 * The current and the archived grinders of the grinder chooser, each by the
 * character codes of the upper-case name, as the chooser has always sorted
 * them (unlike the grinder page). `usage` is keyed by grinder uuid.
 */
export function millChoices<
  M extends MillFields &
    Pick<DeepReadonly<IMill>, 'attachments'> & {
      readonly config: { readonly uuid: string };
    },
>(
  mills: readonly M[],
  usage: ReadonlyMap<string, Pick<EquipmentUsage, 'lastBrew'>>,
): Record<MillSegment, MillChoice<M>[]> {
  const byName = [...mills].sort((a, b) => {
    const nameA = (a.name ?? '').toUpperCase();
    const nameB = (b.name ?? '').toUpperCase();
    return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
  });
  const choices = byName.map((mill): MillChoice<M> => {
    const lastBrew = usage.get(mill.config.uuid)?.lastBrew;
    const photos = hasPhotos(mill);
    if (!lastBrew) {
      return { mill, lastUsed: undefined, grindSetting: '-', photos };
    }
    const config = field(lastBrew, 'config', null) as {
      unix_timestamp?: number;
    } | null;
    return {
      mill,
      lastUsed: config?.unix_timestamp ?? 0,
      grindSetting: grindSetting({
        grind_size: field(lastBrew, 'grind_size', '') as string,
        mill_speed: field(lastBrew, 'mill_speed', 0) as number,
      }),
      photos,
    };
  });
  return {
    open: choices.filter((choice) => !choice.mill.finished),
    archive: choices.filter((choice) => !!choice.mill.finished),
  };
}
