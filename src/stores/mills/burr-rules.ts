import { IGrindScale, IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { grindScaleOf } from './grind-scale';
import { brewSeconds, LastGrind, laterGrind } from './last-grind';
import { scaleFit } from './mill-rules';

/**
 * The burrs of a grinder as pure functions. The base burrs have the uuid of
 * the grinder; a brew without `mill_burr`, or with burrs the grinder does
 * not know, belongs to them. Scale and speed are the grinder's, whatever
 * burrs are in; burrs only keep statistics and suggestions apart. Brews are only read, never rewritten, and
 * stored burrs are only archived, never removed: another device may have
 * brews with them that are not here yet.
 */

type Burr = DeepReadonly<IMillBurr>;

export type BurrMill = Pick<DeepReadonly<IMill>, 'grind_scale' | 'burrs'> & {
  readonly config: { readonly uuid: string; readonly unix_timestamp: number };
};

/** The grinder and burrs fields of a brew, as stored or in a form. */
export interface BrewBurrFields {
  readonly mill?: unknown;
  readonly mill_burr?: unknown;
}

/** What the brews of one set of burrs add up to; nothing of it is stored. */
export interface BurrUse {
  readonly brews: number;
  /** Unix seconds of the newest brew. */
  readonly lastAt: number;
  /** The grind size entered last, as text; '' without one. */
  readonly lastGrind: string;
  /** Speed of the grinder in the same brew, where it has one. */
  readonly lastSpeed?: number;
  /** Bean feed of the grinder in the same brew, where it has one. */
  readonly lastFeed?: number;
  /** Ground coffee in grams, for seasoning new burrs. */
  readonly grams: number;
}

/** The burrs of a grinder, without damaged entries. */
export function burrsOf(mill: BurrMill): readonly Burr[] {
  return Array.isArray(mill.burrs)
    ? mill.burrs.filter(
        (burr): burr is Burr =>
          !!burr && typeof burr === 'object' && !!burr.config,
      )
    : [];
}

function find(mill: BurrMill, uuid: unknown): Burr | undefined {
  return typeof uuid === 'string' && uuid !== ''
    ? burrsOf(mill).find((burr) => burr.config.uuid === uuid)
    : undefined;
}

/** A time stored with burrs in unix seconds; 0 for none. */
export function burrSeconds(at: unknown): number {
  return typeof at === 'number' && Number.isFinite(at)
    ? at > 1e11
      ? Math.floor(at / 1000)
      : at
    : 0;
}

export function activeBurrs(mill: BurrMill): Burr[] {
  return burrsOf(mill).filter((burr) => burr.archived !== true);
}

/** The name of burrs, or words for none. */
export function burrText(
  { name }: { readonly name?: string },
  t: (key: string) => string,
): string {
  return name?.trim() || t('MILL_BURR_UNNAMED');
}

/** The brew form offers burrs from two active ones on, as for tools. */
export function showsBurrChoice(mill: BurrMill): boolean {
  return activeBurrs(mill).length >= 2;
}

/**
 * Whether burrs `uuid` may be archived or restored: never the last active
 * ones, or new brews would get none.
 */
export function archivable(mill: BurrMill, uuid: string): boolean {
  return find(mill, uuid)?.archived === true || activeBurrs(mill).length > 1;
}

/** The burrs of a brew; undefined only for a grinder without burrs. */
export function burrOfBrew<M extends BurrMill>(
  mill: M,
  brew: BrewBurrFields,
): Burr | undefined {
  return find(mill, brew.mill_burr) ?? find(mill, mill.config.uuid);
}

/** The uuid of the burrs of a brew; the grinder's for its base burrs. */
export function burrIdOfBrew(mill: BurrMill, brew: BrewBurrFields): string {
  return burrOfBrew(mill, brew)?.config.uuid ?? mill.config.uuid;
}

/**
 * The burrs that are in the grinder, which a new brew gets: of the active
 * ones, those the user installed last; before the first time the base burrs,
 * and once these are archived the ones added first. No brew changes them.
 */
export function installedBurr(mill: BurrMill): Burr | undefined {
  const active = activeBurrs(mill);
  const first = (at: (burr: Burr) => number) =>
    active.reduce<Burr | undefined>(
      (best, burr) => (best && at(best) <= at(burr) ? best : burr),
      undefined,
    );
  const last = first((burr) => -burrSeconds(burr.installed_at));
  return last && burrSeconds(last.installed_at) > 0
    ? last
    : (active.find((burr) => burr.config.uuid === mill.config.uuid) ??
        first((burr) => burrSeconds(burr.config.unix_timestamp)));
}

/**
 * `burrs` with those of `uuid` installed at `now` (unix seconds), but always
 * after all others: a clock that is wrong must not swallow it.
 */
export function withInstalled(
  burrs: readonly IMillBurr[],
  uuid: string,
  now: number,
): IMillBurr[] {
  const last = Math.max(
    0,
    ...burrs.map((burr) => burrSeconds(burr?.installed_at)),
  );
  return burrs.map((burr) =>
    burr?.config?.uuid === uuid
      ? { ...burr, installed_at: Math.max(now, last + 1) }
      : burr,
  );
}

/**
 * `burrs`, what the burrs of `before` become by adding, restoring or merging,
 * with the same ones installed: where others would count as installed now,
 * those of before are stored as installed.
 */
export function keepingInstalled(
  before: BurrMill,
  burrs: readonly IMillBurr[],
  now: number,
): IMillBurr[] {
  const uuid = installedBurr(before)?.config.uuid;
  const after = { config: before.config, burrs };
  return uuid !== undefined && installedBurr(after)?.config.uuid !== uuid
    ? withInstalled(burrs, uuid, now)
    : [...burrs];
}

/**
 * The burrs a repeated brew takes over from the one it repeats; none when they
 * are archived. Without burrs a brew gets the installed ones when it is saved.
 */
export function takenBurr(
  mill: BurrMill,
  brew: BrewBurrFields,
): string | undefined {
  const burr = burrOfBrew(mill, brew);
  return burr?.archived === true ? undefined : burr?.config.uuid;
}

/**
 * The `mill_burr` a brew is saved with; undefined for the base burrs and for
 * grinders without burrs. A new brew keeps active burrs of its grinder, else
 * gets the installed ones. An edited brew keeps its burrs, whatever they
 * are, unless it moved to a grinder they are not of.
 */
export function burrForSave(
  mill: BurrMill | undefined,
  brew: BrewBurrFields,
  stored: BrewBurrFields | undefined,
): string | undefined {
  const current =
    typeof brew.mill_burr === 'string' && brew.mill_burr !== ''
      ? brew.mill_burr
      : undefined;
  if (stored !== undefined && stored.mill === brew.mill) {
    return current;
  }
  if (!mill || burrsOf(mill).length === 0) {
    return undefined;
  }
  const own = find(mill, current);
  const keep = stored === undefined ? own && own.archived !== true : own;
  const chosen = keep ? own : installedBurr(mill);
  return chosen && chosen.config.uuid !== mill.config.uuid
    ? chosen.config.uuid
    : undefined;
}

/**
 * Brews, newest brew and ground grams per burrs of `mill`, keyed by burr
 * uuid (the grinder's for the base burrs). One pass over the stored brews.
 */
export function burrUses(
  storedBrews: readonly unknown[],
  mill: BurrMill,
): Map<string, BurrUse> {
  const sums = new Map<
    string,
    { brews: number; lastAt: number; grams: number; last?: LastGrind }
  >();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew) || field(brew, 'mill', '') !== mill.config.uuid) {
      continue;
    }
    const id = burrIdOfBrew(mill, { mill_burr: field(brew, 'mill_burr', '') });
    const at = brewSeconds(brew);
    const sum = sums.get(id) ?? { brews: 0, lastAt: 0, grams: 0 };
    sums.set(id, sum);
    sum.brews++;
    sum.lastAt = Math.max(sum.lastAt, at);
    sum.grams += gramsOf(brew);
    sum.last = laterGrind(sum.last, brew, at);
  }
  return new Map(
    [...sums].map(([id, { last, ...sum }]) => [
      id,
      {
        ...sum,
        lastGrind: last?.text ?? '',
        ...(last?.speed ? { lastSpeed: last.speed } : {}),
        ...(last?.feed ? { lastFeed: last.feed } : {}),
      },
    ]),
  );
}

/**
 * The name of the burrs of a brew where a brew shows them, beside its grind
 * size: only for a grinder with two burrs or more, else ''.
 */
export function shownBurrName(
  mill: BurrMill | undefined,
  brew: BrewBurrFields,
): string {
  return mill && burrsOf(mill).length >= 2
    ? (burrOfBrew(mill, brew)?.name ?? '')
    : '';
}

/** A row "Grinder – Burrs" of the grinder chooser of the brew form. */
export interface BurrChoice {
  readonly burr: string;
  readonly name: string;
  /** The grind size entered last with these burrs, '' without one. */
  readonly lastGrind: string;
  /** Speed of the grinder in the brew of that grind size, where it has one. */
  readonly lastSpeed?: number;
  readonly brews: number;
  /** Whether a new brew gets these burrs without a choice. */
  readonly installed: boolean;
  /** Only on the archived burrs an edited brew keeps. */
  readonly archived?: true;
}

/**
 * The rows of `mill` in the grinder chooser of the brew form: one per active
 * burrs, plus the archived burrs `kept` of an edited brew, in stored order,
 * from two rows on; none below, where the burrs are set without asking.
 * `storedBrews` may hold brews of other grinders.
 */
export function burrChoices(
  mill: BurrMill,
  storedBrews: readonly unknown[],
  kept?: string,
): BurrChoice[] {
  const rows = burrsOf(mill).filter(
    (burr) => burr.archived !== true || burr.config.uuid === kept,
  );
  if (rows.length < 2) {
    return [];
  }
  const uses = burrUses(storedBrews, mill);
  const installed = installedBurr(mill)?.config.uuid;
  return rows.map((burr) => {
    const use = uses.get(burr.config.uuid);
    return {
      burr: burr.config.uuid,
      name: typeof burr.name === 'string' ? burr.name : '',
      lastGrind: use?.lastGrind ?? '',
      ...(use?.lastSpeed ? { lastSpeed: use.lastSpeed } : {}),
      brews: use?.brews ?? 0,
      installed: burr.config.uuid === installed,
      ...(burr.archived === true ? { archived: true as const } : {}),
    };
  });
}

/** "Grinder – Burrs", as the brew form names a grinder with several burrs. */
export function burrLabel(millName: string, burrName: string): string {
  return `${millName} – ${burrName}`;
}

function gramsOf(brew: Record<string, unknown>): number {
  const weight = field(brew, 'grind_weight', 0);
  return typeof weight === 'number' && Number.isFinite(weight) && weight > 0
    ? weight
    : 0;
}

/** The base burrs of `mill`: its uuid and time. */
export function baseBurr(mill: BurrMill, name: string): IMillBurr {
  return {
    config: {
      uuid: mill.config.uuid,
      unix_timestamp: mill.config.unix_timestamp,
    },
    name,
    archived: false,
  };
}

export interface NewBurr {
  readonly uuid: string;
  readonly name: string;
  /** Unix seconds. */
  readonly now: number;
  /** Name of the burrs the grinder had so far, e.g. "Original". */
  readonly baseName: string;
}

function asIs(mill: BurrMill): IMillBurr[] {
  return structuredClone(burrsOf(mill)) as IMillBurr[];
}

/**
 * The burrs of `mill` with new ones. The first burrs of a grinder without
 * brews are its base burrs; with brews, the burrs so far become the base
 * burrs named `baseName`. The installed ones stay in unless the new ones were
 * `installed`.
 */
export function addedBurrs(
  mill: BurrMill,
  burr: NewBurr & {
    readonly hasBrews: boolean;
    readonly installed?: boolean;
  },
): IMillBurr[] {
  const burrs = asIs(mill);
  if (burrs.length === 0 && !burr.hasBrews) {
    return [{ ...baseBurr(mill, burr.name) }];
  }
  if (burrs.length === 0) {
    burrs.push(baseBurr(mill, burr.baseName));
  }
  burrs.push({
    config: { uuid: burr.uuid, unix_timestamp: burr.now },
    name: burr.name,
    archived: false,
  });
  return burr.installed
    ? withInstalled(burrs, burr.uuid, burr.now)
    : keepingInstalled(mill, burrs, burr.now);
}

/** The edited burrs with the stored ones a form left out, unchanged. */
export function keptBurrs<B extends { readonly config: { uuid: string } }>(
  stored: readonly B[] | undefined,
  edited: readonly B[] | undefined,
): B[] | undefined {
  if (!stored?.length) {
    return edited ? [...edited] : undefined;
  }
  const kept = new Set((edited ?? []).map((burr) => burr?.config?.uuid));
  return [
    ...(edited ?? []),
    ...stored.filter((burr) => !kept.has(burr?.config?.uuid)),
  ];
}

export interface ScaleChangeQuestion {
  readonly ask: boolean;
  /** Brews made with the old scale. */
  readonly brews: number;
  /** Their grind sizes that would not fit the new scale. */
  readonly unfitting: number;
}

/**
 * Whether changing the scale of a grinder asks "Rebuilt?": only when the old
 * scale had settings, differs from `scale` and brews were made with it, with
 * whatever burrs. From or to free text there is nothing to ask: the old
 * settings are text and stay as they are, and burrs have no scale of their own.
 */
export function scaleChangeQuestion(
  storedBrews: readonly unknown[],
  mill: BurrMill,
  scale: IGrindScale,
): ScaleChangeQuestion {
  const old = grindScaleOf(mill);
  const brews = storedBrews.filter(
    (brew) =>
      isStoredObject(brew) && field(brew, 'mill', '') === mill.config.uuid,
  );
  const next = grindScaleOf({ grind_scale: scale });
  const same = JSON.stringify(old) === JSON.stringify(next);
  const ask =
    old.kind !== 'text' && next.kind !== 'text' && !same && brews.length > 0;
  return {
    ask,
    brews: brews.length,
    unfitting: ask ? scaleFit(brews, scale).unfitting : 0,
  };
}
