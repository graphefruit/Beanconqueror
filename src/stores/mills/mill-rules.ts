import { IBrew } from '../../interfaces/brew/iBrew';
import { IGrindScale, IMill } from '../../interfaces/mill/iMill';
import { hasPhotos } from '../beans/bean-rules';
import { EquipmentUsage } from '../brews/brew-usage.store';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { parseGrind } from './grind-scale';
import { nameMatches } from './mill-models';

/** Rules about grinders for new code, as pure functions of store data. */

type MillFields = Pick<DeepReadonly<IMill>, 'name' | 'finished'>;

export type MillSegment = 'open' | 'archive';

/**
 * The current and the archived grinders of the grinder page, each by name in
 * the order of the language. A grinder whose `finished` is neither true nor
 * false, e.g. from an old backup, is current: it never disappears.
 */
export function millLists<M extends MillFields>(
  mills: readonly M[],
): Record<MillSegment, M[]> {
  const byName = [...mills].sort((a, b) =>
    (a.name ?? '').localeCompare(b.name ?? ''),
  );
  return {
    open: byName.filter((mill) => mill.finished !== true),
    archive: byName.filter((mill) => mill.finished === true),
  };
}

/** The grinders whose name has a word starting with `query`. */
export function millMatches<M extends Pick<DeepReadonly<IMill>, 'name'>>(
  mills: readonly M[],
  query: string,
): readonly M[] {
  return query.trim() === ''
    ? mills
    : mills.filter((mill) => nameMatches(mill.name ?? '', query));
}

/** A row of the grinder page: a grinder, or the way to the archive. */
export type MillRow<M> =
  | { readonly kind: 'card'; readonly key: string; readonly mill: M }
  | {
      readonly kind: 'archiveHead' | 'archiveRow';
      readonly key: string;
      readonly count: number;
    };

/**
 * The rows of the grinder page (V5 T10) for the grinders found by `query`:
 * the current ones, ending with the row of the archive while there is one
 * and `archive` shows it; while searching, the archived hits under their
 * head instead, as the search finds every grinder (V5-11). The archive
 * alone: the page is titled by it.
 */
export function millRows<
  M extends Pick<DeepReadonly<IMill>, 'name'> & {
    readonly config: { readonly uuid: string };
  },
>(
  lists: Readonly<Record<MillSegment, readonly M[]>>,
  segment: MillSegment,
  query: string,
  archive: boolean,
): MillRow<M>[] {
  const cards = (mills: readonly M[]) =>
    mills.map((mill): MillRow<M> => ({
      kind: 'card',
      key: mill.config.uuid,
      mill,
    }));
  const head = (count: number): MillRow<M> => ({
    kind: 'archiveHead',
    key: 'archive-head',
    count,
  });
  const shown = millMatches(lists[segment], query);
  if (segment === 'archive') {
    return cards(shown);
  }
  if (!archive) {
    return cards(shown);
  }
  if (query.trim() !== '') {
    const hits = millMatches(lists.archive, query);
    return hits.length > 0
      ? [...cards(shown), head(hits.length), ...cards(hits)]
      : cards(shown);
  }
  const count = lists.archive.length;
  return count > 0
    ? [...cards(shown), { kind: 'archiveRow', key: 'archive-row', count }]
    : cards(shown);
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

/** The last used first, unused ones by name in the order of the language. */
function byLastUse(
  a: { readonly mill: { readonly name?: string }; readonly lastUsed?: number },
  b: { readonly mill: { readonly name?: string }; readonly lastUsed?: number },
): number {
  return (
    (b.lastUsed ?? -1) - (a.lastUsed ?? -1) ||
    (a.mill.name ?? '').localeCompare(b.mill.name ?? '')
  );
}

/**
 * The current and the archived grinders of the grinder chooser, each by use:
 * the last used first, unused ones by name in the order of the language
 * (V4 K10 frame 16). `usage` is keyed by grinder uuid.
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
  const choices = mills.map((mill): MillChoice<M> => {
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
  const byUse = choices.sort(byLastUse);
  return {
    open: byUse.filter((choice) => !choice.mill.finished),
    archive: byUse.filter((choice) => !!choice.mill.finished),
  };
}

/**
 * The grinders of `storedBrews`, e.g. those of a method, each with the time
 * of its last brew among them.
 */
export function millsUsedWith(
  storedBrews: readonly unknown[],
): Map<string, number> {
  const used = new Map<string, number>();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const mill = field(brew, 'mill', '');
    const config = field(brew, 'config', null) as {
      unix_timestamp?: number;
    } | null;
    const at = config?.unix_timestamp ?? 0;
    if (
      typeof mill === 'string' &&
      mill !== '' &&
      at >= (used.get(mill) ?? at)
    ) {
      used.set(mill, at);
    }
  }
  return used;
}

/** The sections of the grinder chooser, each in the order of `millChoices`. */
export interface MillPickSections<C> {
  /** Last used with the method, the last first. */
  readonly recent: C[];
  /** All others. */
  readonly all: C[];
  /** The archived grinders, when several can be chosen and they are offered. */
  readonly archive: C[];
  /** From 9 grinders on, the chooser searches. */
  readonly searchable: boolean;
}

/** From this many grinders on, the chooser offers a search (V4 K10). */
const SEARCH_FROM = 9;

/**
 * The grinder chooser (V4 K10 frame 16): on top the grinders last used with
 * the method (`recent`, uuid to time), below all others by use, no tabs
 * (X29). A single choice offers an archived grinder only when it is chosen
 * already, at its place; several choices offer the archive as a section of
 * its own when `showArchive`. From 9 grinders on, `query` narrows every
 * section to the names with a word starting with it.
 */
export function millPickSections<
  C extends {
    readonly mill: Pick<DeepReadonly<IMill>, 'name'> & {
      readonly config: { readonly uuid: string };
    };
    readonly lastUsed: number | undefined;
  },
>(
  choices: Readonly<Record<MillSegment, readonly C[]>>,
  recent: ReadonlyMap<string, number>,
  options: {
    readonly multiple: boolean;
    readonly showArchive: boolean;
    readonly selected: readonly string[];
    readonly query: string;
  },
): MillPickSections<C> {
  const uuid = (choice: C) => choice.mill.config.uuid;
  const selected = new Set(options.selected);
  const archive = options.multiple
    ? options.showArchive
      ? [...choices.archive]
      : []
    : [];
  const kept = options.multiple
    ? []
    : choices.archive.filter((choice) => selected.has(uuid(choice)));
  const offered = [...choices.open, ...kept].sort(byLastUse);
  const searchable = offered.length + archive.length >= SEARCH_FROM;
  const query = searchable ? options.query : '';
  const found = (list: C[]) =>
    query.trim() === ''
      ? list
      : list.filter((choice) => nameMatches(choice.mill.name ?? '', query));
  return {
    recent: found(
      offered
        .filter((choice) => recent.has(uuid(choice)))
        .sort(
          (a, b) => (recent.get(uuid(b)) ?? 0) - (recent.get(uuid(a)) ?? 0),
        ),
    ),
    all: found(offered.filter((choice) => !recent.has(uuid(choice)))),
    archive: found(archive),
    searchable,
  };
}

/**
 * How the brew form shows speed or timer of a grinder: not at all when its
 * switch is off; folded under "More fields" when it is on but no brew of the
 * grinder has a value yet (the switch is on by default, so "on" is no
 * conscious choice); else open. Derived when read; nothing is stored.
 */
export type MillFieldState = 'hidden' | 'collapsed' | 'open';

export function millFieldStates(
  mill: Pick<DeepReadonly<IMill>, 'has_adjustable_speed' | 'has_timer'>,
  usage: { readonly speedUsed: boolean; readonly timerUsed: boolean },
): { speed: MillFieldState; timer: MillFieldState } {
  const state = (on: boolean, used: boolean): MillFieldState =>
    !on ? 'hidden' : used ? 'open' : 'collapsed';
  return {
    speed: state(mill.has_adjustable_speed, usage.speedUsed),
    timer: state(mill.has_timer, usage.timerUsed),
  };
}

/** The grind size of a stored brew as text, trimmed; '' without one. */
function grindText(brew: unknown): string {
  if (!isStoredObject(brew)) {
    return '';
  }
  const raw = field(brew, 'grind_size', '');
  return typeof raw === 'string'
    ? raw.trim()
    : typeof raw === 'number'
      ? String(raw)
      : '';
}

/**
 * Whether the grind size of a stored brew fits `scale`; undefined without
 * one, as an empty grind size is neither.
 */
export function grindFits(
  brew: unknown,
  scale: IGrindScale,
): boolean | undefined {
  return isStoredObject(brew) && grindText(brew) !== ''
    ? parseGrind(field(brew, 'grind_size', ''), scale) !== undefined
    : undefined;
}

/** How the stored grind sizes of a grinder fit a scale it may get. */
export interface ScaleFit {
  readonly fitting: number;
  readonly unfitting: number;
  /** The most frequent grind sizes that do not fit, most frequent first. */
  readonly examples: readonly { text: string; count: number }[];
}

/**
 * Counts the grind sizes of `storedBrews` that fit `scale` and names the 3
 * most frequent that do not ("24 fein" 9×). Empty grind sizes count as
 * neither. Only reads: old texts stay as they are.
 */
export function scaleFit(
  storedBrews: readonly unknown[],
  scale: IGrindScale,
): ScaleFit {
  let fitting = 0;
  let unfitting = 0;
  const misses = new Map<string, number>();
  for (const brew of storedBrews) {
    const fits = grindFits(brew, scale);
    if (fits === true) {
      fitting++;
    } else if (fits === false) {
      unfitting++;
      const text = grindText(brew);
      misses.set(text, (misses.get(text) ?? 0) + 1);
    }
  }
  const examples = [...misses]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
    .slice(0, 3);
  return { fitting, unfitting, examples };
}
