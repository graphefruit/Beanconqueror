import { Preparation } from '../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { PREPARATION_SEGMENT } from '../../enums/preparations/preparationSegment';
import { PREPARATION_SORT_AFTER } from '../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../enums/preparations/preparationSortOrder';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IPreparationPageSort } from '../../interfaces/preparation/iPreparationPageSort';
import { hasPhotos } from '../beans/bean-rules';
import { EquipmentUsage } from '../brews/brew-usage.store';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';

/** Rules about preparation methods for new code, as pure functions of store data. */

type PreparationFields<K extends keyof IPreparation> = Pick<
  DeepReadonly<IPreparation>,
  K
>;

type ListFields = PreparationFields<'name' | 'note' | 'type' | 'finished'>;

/** Whether a sort is chosen: both its field and its order. */
export function isSortActive(sort: Readonly<IPreparationPageSort>): boolean {
  return (
    sort.sort_order !== PREPARATION_SORT_ORDER.UNKNOWN &&
    sort.sort_after !== PREPARATION_SORT_AFTER.UNKNOWN
  );
}

/** How many methods are current and how many archived. */
export function preparationCounts(
  preparations: readonly PreparationFields<'finished'>[],
): Record<PREPARATION_SEGMENT, number> {
  let archive = 0;
  for (const preparation of preparations) {
    if (preparation.finished) {
      archive++;
    }
  }
  return { open: preparations.length - archive, archive };
}

/**
 * The methods of a list: those of the segment, in stored order unless a sort
 * is chosen, then those that match one of the comma-separated search terms
 * in their name, note or type. The sort compares upper-case text by
 * character code, and descending is the reverse of ascending.
 */
export function preparationView<P extends ListFields>(
  segment: PREPARATION_SEGMENT,
  preparations: readonly P[],
  searchText: string,
  sort: Readonly<IPreparationPageSort>,
): P[] {
  let view = preparations.filter((preparation) =>
    segment === PREPARATION_SEGMENT.OPEN
      ? !preparation.finished
      : segment === PREPARATION_SEGMENT.ARCHIVE
        ? preparation.finished
        : true,
  );
  if (isSortActive(sort)) {
    const key = (preparation: P): string =>
      (sort.sort_after === PREPARATION_SORT_AFTER.TYPE
        ? preparation.type
        : preparation.name
      ).toUpperCase();
    if (
      sort.sort_after === PREPARATION_SORT_AFTER.NAME ||
      sort.sort_after === PREPARATION_SORT_AFTER.TYPE
    ) {
      view.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
      if (sort.sort_order === PREPARATION_SORT_ORDER.DESCENDING) {
        view.reverse();
      }
    }
  }
  // An empty term ("v60," or ", ") would match every method.
  const terms = searchText
    .toLowerCase()
    .split(',')
    .map((term) => term.trim())
    .filter((term) => term !== '');
  if (terms.length > 0) {
    view = view.filter((preparation) =>
      terms.some(
        (term) =>
          preparation.note?.toLowerCase().includes(term) ||
          preparation.name?.toLowerCase().includes(term) ||
          preparation.type?.toLowerCase().includes(term),
      ),
    );
  }
  return view;
}

/** Whether a machine or device is connected to the method. */
export function hasDeviceConnection(
  preparation: PreparationFields<'connectedPreparationDevice'>,
): boolean {
  return (
    preparation.connectedPreparationDevice?.type !== PreparationDeviceType.NONE
  );
}

/** Machines whose icon is a photo: drawn as a portafilter, like the other pictures. */
const PHOTO_ICONS: readonly string[] = [
  PREPARATION_TYPES.SANREMO_YOU,
  PREPARATION_TYPES.MOVE2,
  PREPARATION_TYPES.METICULOUS,
  PREPARATION_TYPES.XENIA,
  PREPARATION_TYPES.GAGGIUINO,
];

/** The picture of a type of method. */
export function preparationIcon(type: PREPARATION_TYPES): string {
  return new Preparation().getIcon(
    PHOTO_ICONS.includes(type) ? PREPARATION_TYPES.PORTAFILTER : type,
  );
}

/**
 * For each tool of the method, the number of brews made with it, from the
 * brews in their stored form.
 */
export function toolUses(
  preparation: PreparationFields<'config' | 'tools'>,
  storedBrews: readonly unknown[],
): ReadonlyMap<string, number> {
  const uses = new Map<string, number>(
    preparation.tools.map((tool) => [tool.config.uuid, 0]),
  );
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    if (field(brew, 'method_of_preparation', '') !== preparation.config.uuid) {
      continue;
    }
    const tools = field(brew, 'method_of_preparation_tools', []);
    if (!Array.isArray(tools)) {
      continue;
    }
    for (const uuid of new Set(tools as unknown[])) {
      const count = uses.get(uuid as string);
      if (count !== undefined) {
        uses.set(uuid as string, count + 1);
      }
    }
  }
  return uses;
}

/**
 * For each tool of the methods, the brews made with it, each method's from
 * `brewsOf` (its brews in their stored form).
 */
export function toolUsesAcross(
  methods: readonly PreparationFields<'config' | 'tools'>[],
  brewsOf: (uuid: string) => readonly unknown[],
): ReadonlyMap<string, number> {
  const uses = new Map<string, number>();
  for (const method of methods) {
    for (const [tool, count] of toolUses(method, brewsOf(method.config.uuid))) {
      uses.set(tool, (uses.get(tool) ?? 0) + count);
    }
  }
  return uses;
}

/** The types behind a feature switch, offered only while it is on. */
const SWITCHED_TYPES: readonly string[] = [
  PREPARATION_TYPES.SANREMO_YOU,
  PREPARATION_TYPES.MOVE2,
];

/**
 * Whether a method of this type can be added or chosen in the edit form:
 * always, unless it is behind a feature switch that is not on.
 */
export function isPreparationTypeOffered(
  type: string,
  features: Readonly<Record<string, boolean>>,
): boolean {
  return !SWITCHED_TYPES.includes(type) || features[type] === true;
}

/** The types the add dialog offers, in the order of the enum, with their icons. */
export function offeredPreparationTypes(
  features: Readonly<Record<string, boolean>>,
): { readonly type: PREPARATION_TYPES; readonly icon: string }[] {
  return Object.values(PREPARATION_TYPES)
    .filter((type) => isPreparationTypeOffered(type, features))
    .map((type) => ({ type, icon: preparationIcon(type) }));
}

/** A method in the preparation chooser with what it shows. */
export interface PreparationChoice<P> {
  readonly preparation: P;
  /** Time of the last brew, undefined when the method has no brews. */
  readonly lastUsed: number | undefined;
  readonly photos: boolean;
  readonly icon: string;
  readonly connected: boolean;
}

/**
 * The current and the archived methods of the preparation chooser, each in
 * the order the preparation page uses for that segment, without its search.
 * `byName` starts from the order by name in the language instead of the
 * stored one, as the brew filter, which chooses several methods, has always
 * sorted them before. `usage` is keyed by method uuid.
 */
export function preparationChoices<
  P extends ListFields &
    PreparationFields<'attachments' | 'connectedPreparationDevice'> & {
      readonly config: { readonly uuid: string };
    },
>(
  preparations: readonly P[],
  usage: ReadonlyMap<string, Pick<EquipmentUsage, 'lastBrew'>>,
  sorts: Readonly<Record<'OPEN' | 'ARCHIVED', Readonly<IPreparationPageSort>>>,
  byName: boolean,
): Record<PREPARATION_SEGMENT, PreparationChoice<P>[]> {
  const base = byName
    ? [...preparations].sort((a, b) => a.name.localeCompare(b.name))
    : preparations;
  const choice = (preparation: P): PreparationChoice<P> => {
    const lastBrew = usage.get(preparation.config.uuid)?.lastBrew;
    const config = lastBrew
      ? (field(lastBrew, 'config', null) as {
          unix_timestamp?: number;
        } | null)
      : undefined;
    return {
      preparation,
      lastUsed: lastBrew ? (config?.unix_timestamp ?? 0) : undefined,
      photos: hasPhotos(preparation),
      icon: preparationIcon(preparation.type),
      connected: hasDeviceConnection(preparation),
    };
  };
  return {
    open: preparationView(PREPARATION_SEGMENT.OPEN, base, '', sorts.OPEN).map(
      choice,
    ),
    archive: preparationView(
      PREPARATION_SEGMENT.ARCHIVE,
      base,
      '',
      sorts.ARCHIVED,
    ).map(choice),
  };
}

/** The tools of the tool chooser, of all the given methods, in stored order. */
export function toolChoices<T extends { readonly archived: boolean }>(
  preparations: readonly { readonly tools: readonly T[] }[],
): { all: T[]; open: T[]; archive: T[] } {
  const all = preparations.flatMap((preparation) => preparation.tools);
  return {
    all,
    open: all.filter((tool) => !tool.archived),
    archive: all.filter((tool) => tool.archived),
  };
}

/** The tools whose name contains the search text, ignoring case. */
export function toolsMatching<T extends { readonly name: string }>(
  tools: readonly T[],
  searchText: string,
): readonly T[] {
  const text = searchText.toLowerCase();
  return text === ''
    ? tools
    : tools.filter((tool) => tool.name?.toLowerCase().includes(text));
}

/**
 * The stored brews of the method that refer to the tool, as stored but
 * without it; nothing else of them changes. A brew is replaced by its uuid,
 * so brews that share one stay as they are: a copy of one would overwrite
 * the other.
 */
export function brewsWithoutTool(
  storedBrews: readonly unknown[],
  preparationUuid: string,
  toolUuid: string,
): Record<string, unknown>[] {
  const brews = storedBrews.filter(isStoredObject);
  const uuidOf = (brew: Record<string, unknown>): unknown =>
    (field(brew, 'config', null) as { uuid?: unknown } | null)?.uuid;
  const count = new Map<unknown, number>();
  for (const brew of brews) {
    count.set(uuidOf(brew), (count.get(uuidOf(brew)) ?? 0) + 1);
  }
  const changed: Record<string, unknown>[] = [];
  for (const brew of brews) {
    const uuid = uuidOf(brew);
    const tools = field(brew, 'method_of_preparation_tools', []);
    if (
      field(brew, 'method_of_preparation', '') === preparationUuid &&
      Array.isArray(tools) &&
      tools.includes(toolUuid) &&
      typeof uuid === 'string' &&
      uuid !== '' &&
      count.get(uuid) === 1
    ) {
      changed.push({
        ...brew,
        method_of_preparation_tools: tools.filter((tool) => tool !== toolUuid),
      });
    }
  }
  return changed;
}

/**
 * Copies of the methods that do not record the water yet, with the water
 * field switched on; the others need no write.
 */
export function withWaterRecorded(
  preparations: readonly DeepReadonly<IPreparation>[],
): IPreparation[] {
  return preparations
    .filter((preparation) => !preparation.manage_parameters.water)
    .map((preparation) => {
      const copy = JSON.parse(JSON.stringify(preparation)) as IPreparation;
      copy.manage_parameters.water = true;
      return copy;
    });
}

/**
 * The methods that hide the TDS parameter, each as a copy that shows it;
 * nothing else of them changes.
 */
export function preparationsShowingTds(
  preparations: readonly DeepReadonly<IPreparation>[],
): IPreparation[] {
  return preparations
    .filter((preparation) => preparation.manage_parameters.tds === false)
    .map((preparation) => {
      const copy = JSON.parse(JSON.stringify(preparation)) as IPreparation;
      copy.manage_parameters.tds = true;
      return copy;
    });
}
