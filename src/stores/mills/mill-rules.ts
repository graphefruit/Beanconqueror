import { SEARCH_FROM } from '../../data/search';
import { IBrew } from '../../interfaces/brew/iBrew';
import { AppText } from '../../interfaces/i18n/appText';
import { IGrindScale, IMill } from '../../interfaces/mill/iMill';
import { hasPhotos } from '../beans/bean-rules';
import type { EquipmentUsage } from '../brews/brew-usage-rules';
import { ListSegment } from '../core/archive-list';
import { archiveLists, isArchived } from '../core/archive-rules';
import { nameMatches } from '../core/name-match';
import { decimalSign } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { parseGrind } from './grind-scale';

/** Rules about grinders for new code, as pure functions of store data. */

type MillFields = Pick<DeepReadonly<IMill>, 'name' | 'finished'>;

/**
 * The current and the archived grinders of the grinder page, each by name in
 * the order of the language.
 */
export function millLists<M extends MillFields>(
  mills: readonly M[],
): Record<ListSegment, M[]> {
  return archiveLists(mills, isArchived);
}

/** Whether the bean feed of a grinder can be set; only a stored yes counts. */
export function hasAdjustableFeed(
  mill: Pick<DeepReadonly<IMill>, 'has_adjustable_feed'> | undefined,
): boolean {
  return mill?.has_adjustable_feed === true;
}

/** The grind setting of a brew, with speed and bean feed of the grinder when it has them. */
export function grindSetting(
  brew: Pick<IBrew, 'grind_size' | 'mill_speed' | 'mill_feed'>,
  t: AppText,
): string {
  const setting =
    brew.mill_speed > 0
      ? brew.grind_size + ' @ ' + brew.mill_speed
      : brew.grind_size;
  const feed =
    brew.mill_feed > 0 ? t('MILL_FEED_SHORT', { value: brew.mill_feed }) : '';
  return [setting, feed].filter((part) => part !== '').join(' · ');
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
 * the last used first, unused ones by name in the order of the language.
 * `usage` is keyed by grinder uuid.
 */
export function millChoices<
  M extends MillFields &
    Pick<DeepReadonly<IMill>, 'attachments'> & {
      readonly config: { readonly uuid: string };
    },
>(
  mills: readonly M[],
  usage: ReadonlyMap<string, Pick<EquipmentUsage, 'lastBrew'>>,
  t: AppText,
): Record<ListSegment, MillChoice<M>[]> {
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
      grindSetting: grindSetting(
        {
          grind_size: field(lastBrew, 'grind_size', '') as string,
          mill_speed: field(lastBrew, 'mill_speed', 0) as number,
          mill_feed: field(lastBrew, 'mill_feed', 0) as number,
        },
        t,
      ),
      photos,
    };
  });
  const byUse = choices.sort(byLastUse);
  return {
    open: byUse.filter((choice) => !isArchived(choice.mill)),
    archive: byUse.filter((choice) => isArchived(choice.mill)),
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

/** Grinders by their last use, those of these brews of a method before the others. */
export function millsInUse<
  M extends { readonly config: { readonly uuid: string } },
>(
  mills: readonly M[],
  usage: ReadonlyMap<string, Pick<EquipmentUsage, 'lastBrew'>>,
  brewsOfMethod: readonly unknown[],
): M[] {
  const withMethod = millsUsedWith(brewsOfMethod);
  const lastUse = ({ config: { uuid } }: M) => {
    const config = field(usage.get(uuid)?.lastBrew ?? {}, 'config', null) as {
      unix_timestamp?: number;
    } | null;
    return config?.unix_timestamp ?? 0;
  };
  const withIt = ({ config }: M) => withMethod.get(config.uuid) ?? 0;
  return [...mills].sort(
    (one, other) =>
      withIt(other) - withIt(one) || lastUse(other) - lastUse(one),
  );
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

/**
 * The grinder chooser: on top the grinders last used with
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
  choices: Readonly<Record<ListSegment, readonly C[]>>,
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
 * A grind size that does not fit the scale, as it is shown: a number with the decimal sign
 * of `language`, and words or the setting of another scale ("2.4.7") as they are.
 */
export function unfitGrindText(text: string, language: string): string {
  return /^\d+[.,]\d+$/.test(text)
    ? text.replace(/[.,]/, decimalSign(language))
    : text;
}

/**
 * Counts the grind sizes of `storedBrews` that fit `scale` and names the 3
 * most frequent that do not ("24 fein" 9×). "24.5" and "24,5" are the same
 * number and count as one. Empty grind sizes count as neither. Only reads: old
 * texts stay as they are.
 */
export function scaleFit(
  storedBrews: readonly unknown[],
  scale: IGrindScale,
): ScaleFit {
  let fitting = 0;
  let unfitting = 0;
  const misses = new Map<string, { text: string; count: number }>();
  for (const brew of storedBrews) {
    const fits = grindFits(brew, scale);
    if (fits === true) {
      fitting++;
    } else if (fits === false) {
      unfitting++;
      const text = grindText(brew);
      const key = unfitGrindText(text, 'en');
      const miss = misses.get(key);
      misses.set(key, {
        text: miss?.text ?? text,
        count: (miss?.count ?? 0) + 1,
      });
    }
  }
  const examples = [...misses.values()]
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
    .slice(0, 3);
  return { fitting, unfitting, examples };
}
