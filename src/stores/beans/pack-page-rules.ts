import { IBean } from '../../interfaces/bean/iBean';
import { groupedBy } from '../core/grouped-by';
import { DeepReadonly } from '../core/read-only';
import { BeanActionEntry, packPageKeys } from './bean-action-rules';
import { isFrozen } from './bean-rules';
import type { BeanUsage } from './bean-usage.store';
import { orderedPacks, packState } from './pack-card-rules';
import { bagKey } from './pack-group-rules';

/** What the page of the bags of one coffee, or of the portions of one bag, shows where. */

type StoredBean = DeepReadonly<IBean>;

/** Which beans the page is of: a group of bags, or one bag in portions. */
export interface PackPlace {
  /** The group of the bags; undefined for a bag that is in none. */
  readonly group?: string;
  readonly beans: readonly StoredBean[];
}

/** A part of the page to go to. */
export type PackPart = 'frozen' | 'archive';

export interface PackSections {
  /**
   * In stock and not frozen, the one to brew with first. Once all bags are archived, these;
   * of a bag in no group the rest left open when it was split.
   */
  readonly packs: readonly StoredBean[];
  /** The frozen bags, each with its portions. */
  readonly frozen: readonly (readonly StoredBean[])[];
  /** The thawed portions of a bag in no group; in a group they are among its bags. */
  readonly thawed: readonly StoredBean[];
  /** Folded at the end; none where the settings hide the archive. */
  readonly archived: readonly StoredBean[];
  /** The beans the head stands for, the first of them leading. */
  readonly lead: readonly StoredBean[];
}

const isThawed = (bean: StoredBean) => !!bean.frozenDate && !!bean.unfrozenDate;

export function packSections(
  { group, beans }: PackPlace,
  usageOf: (uuid: string) => BeanUsage,
  showArchive: boolean,
): PackSections {
  const inStock = beans.filter((bean) => !bean.finished);
  const archived = orderedPacks(
    beans.filter((bean) => bean.finished),
    usageOf,
  );
  if (inStock.length === 0) {
    return {
      packs: archived,
      frozen: [],
      thawed: [],
      archived: [],
      lead: archived,
    };
  }
  const isPortion = (bean: StoredBean) => group === undefined && isThawed(bean);
  const open = orderedPacks(
    inStock.filter((bean) => !isFrozen(bean)),
    usageOf,
  );
  const packs = open.filter((bean) => !isPortion(bean));
  const thawed = open.filter(isPortion);
  const frozen = [...groupedBy(inStock.filter(isFrozen), bagKey).values()];
  const portions = frozen.length > 0 ? frozen.flat() : thawed;
  return {
    packs,
    frozen,
    thawed,
    archived: showArchive && group !== undefined ? archived : [],
    lead:
      group === undefined
        ? portions.length > 0
          ? portions
          : packs
        : open.length > 0
          ? open
          : frozen.flat(),
  };
}

/** The keys at the foot: buying again, and brewing with the first bag of a group while it holds any. */
export function packPageFoot(
  { group }: Pick<PackPlace, 'group'>,
  { lead: [first] }: PackSections,
  usageOf: (uuid: string) => BeanUsage,
): { readonly main: BeanActionEntry; readonly beside?: BeanActionEntry } {
  const canBrew =
    group !== undefined &&
    !first.finished &&
    !isFrozen(first) &&
    packState(first, usageOf) !== 'empty';
  return packPageKeys(canBrew);
}
