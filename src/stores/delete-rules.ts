import {
  beanPartsOfBrew,
  BrewBeanFields,
  BrewBeans,
  normalizeBeanParts,
} from './brews/brew-bean-rules';

/**
 * What is deleted along with an entry, as pure functions of the stored
 * entries: building a Brew for each of 30,000 entries would take longer than
 * the deletion.
 */

/** The entries whose deletion takes brews along. */
export type Owner = 'bean' | 'mill' | 'preparation' | 'greenBean';

export type StoredEntry = Record<string, unknown> & {
  config?: { uuid?: string };
};
type Entries = readonly (StoredEntry | null)[];

const BREW_FIELD = {
  bean: 'bean',
  mill: 'mill',
  preparation: 'method_of_preparation',
} as const;

export function uuidsWhere(
  _entries: Entries,
  _matches: (_entry: StoredEntry) => boolean,
): string[] {
  const uuids: string[] = [];
  for (const entry of _entries) {
    if (entry && _matches(entry) && entry.config?.uuid) {
      uuids.push(entry.config.uuid);
    }
  }
  return uuids;
}

export function beansRoastedFrom(
  _beans: Entries,
  _greenBean: string,
): string[] {
  return uuidsWhere(
    _beans,
    (_bean) =>
      (_bean.bean_roast_information as { bean_uuid?: unknown } | undefined)
        ?.bean_uuid === _greenBean,
  );
}

/** For a green bean, the brews of the beans roasted from it. */
export function brewsDeletedWith(
  _owner: Owner,
  _uuid: string,
  _stored: { beans: Entries; brews: Entries },
): string[] {
  const [field, owners] =
    _owner === 'greenBean'
      ? [BREW_FIELD.bean, beansRoastedFrom(_stored.beans, _uuid)]
      : [BREW_FIELD[_owner], [_uuid]];
  const ownedBy = new Set<unknown>(owners);
  return uuidsWhere(_stored.brews, (_brew) => ownedBy.has(_brew[field]));
}

export interface BrewsAfterDeletedBeans {
  /** Brews left without any bean. */
  deleteBrews: string[];
  /** Brews that keep another bean, with what they store from then on. */
  rewriteBrews: { uuid: string; beans: BrewBeans }[];
}

/**
 * What deleting beans does to the brews: a brew left without a bean goes
 * with them, as always. A brew with another bean stays with its dose; the
 * part of a deleted bean becomes one without a bean, and the next bean moves
 * to the front when the first one is deleted. For a green bean, pass the
 * beans roasted from it.
 */
export function brewsAfterDeletedBeans(
  _brews: Entries,
  _deletedBeans: readonly string[],
): BrewsAfterDeletedBeans {
  const deleted = new Set(_deletedBeans);
  const result: BrewsAfterDeletedBeans = { deleteBrews: [], rewriteBrews: [] };
  for (const brew of _brews) {
    const uuid = brew?.config?.uuid;
    if (!brew || !uuid) {
      continue;
    }
    const parts = beanPartsOfBrew(brew as BrewBeanFields);
    if (!parts.some((_part) => deleted.has(_part.bean))) {
      continue;
    }
    const left = parts.map((_part) =>
      deleted.has(_part.bean) ? { ..._part, bean: '' } : _part,
    );
    if (left.every((_part) => _part.bean === '')) {
      result.deleteBrews.push(uuid);
    } else {
      result.rewriteBrews.push({ uuid, beans: normalizeBeanParts(left) });
    }
  }
  return result;
}

/**
 * The translation key of the question before deleting, by the number of
 * brews deleted along: `_NONE`, `_ONE` or `_OTHER` appended to `_question`.
 */
export function deleteQuestion(_question: string, _brews: number): string {
  const form = _brews === 0 ? 'NONE' : _brews === 1 ? 'ONE' : 'OTHER';
  return `${_question}_${form}`;
}
