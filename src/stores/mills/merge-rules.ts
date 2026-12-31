import { IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { DeepReadonly, jsonCopy } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import {
  activeBurrs,
  baseBurr,
  burrIdOfBrew,
  burrsOf,
  keepingInstalled,
} from './burr-rules';
import { grindScaleOf } from './grind-scale';
import { storedGrinder, withoutGrinder } from './grinder-link-rules';
import { hasAdjustableFeed, scaleFit } from './mill-rules';

/**
 * Merging grinders that are one grinder with other burrs, and splitting
 * burrs off again, as pure functions. Nothing is guessed from names: the user
 * picks the grinders. A merged grinder is archived, never deleted, and keeps
 * its uuid as the uuid of its burrs at the grinder it went to; that is how
 * it is recognised afterwards, nothing else is stored.
 */

type Mill = DeepReadonly<IMill>;
type StoredBrew = Record<string, unknown>;

/** A grinder that becomes burrs of another, and the name of those burrs. */
export interface MergeSource {
  readonly mill: Mill;
  /** Name of the burrs; only used when the grinder has no burrs of its own. */
  readonly name: string;
}

/**
 * What merging writes: the target with `released`, the brews, then the
 * archived sources.
 */
export interface MergeChanges {
  readonly target: IMill;
  readonly brews: StoredBrew[];
  readonly sources: IMill[];
  /**
   * The sources that had a Bluetooth device, as they are but without it:
   * saved with the target, so no device is ever at two grinders.
   */
  readonly released: IMill[];
}

/** What splitting burrs off writes. */
export interface SplitChanges {
  /** The grinder the burrs went to, its burrs archived. */
  readonly target: IMill;
  /** The archived grinder brought back, or a new one; uuid of the burrs. */
  readonly mill: IMill;
  readonly isNew: boolean;
  readonly brews: StoredBrew[];
}

function plain<T>(value: DeepReadonly<T>): T {
  return structuredClone(value) as T;
}

function uuidOf(brew: StoredBrew): unknown {
  return field(brew, 'mill', '');
}

function withMill(
  brew: StoredBrew,
  mill: string,
  burr: string | undefined,
): StoredBrew {
  const moved: StoredBrew = { ...brew, mill };
  if (burr === undefined) {
    delete moved.mill_burr;
  } else {
    moved.mill_burr = burr;
  }
  return moved;
}

/**
 * The burrs `source` brings: all of its own, or one set of burrs with its
 * uuid, time and note. Its scale goes: the target's counts for all burrs.
 */
function burrsFrom(source: MergeSource): IMillBurr[] {
  const uuid = source.mill.config.uuid;
  const own = plain<IMillBurr[]>(burrsOf(source.mill));
  if (own.some((burr) => burr.config.uuid === uuid)) {
    return own;
  }
  const note = source.mill.note?.trim();
  return [
    { ...baseBurr(source.mill, source.name), ...(note ? { note } : {}) },
    ...own,
  ];
}

/** The Bluetooth device of the first of `mills` that has one, as stored. */
function firstGrinder(
  mills: readonly Mill[],
): Pick<IMill, 'connectedMillDevice'> {
  const holder = mills.find(storedGrinder);
  return holder
    ? { connectedMillDevice: jsonCopy(holder.connectedMillDevice) }
    : {};
}

/** A copy of `mill` without its device; one that cannot be read stays. */
function release(mill: Mill): IMill {
  return storedGrinder(mill) ? withoutGrinder(mill) : plain<IMill>(mill);
}

/**
 * `sources` become burrs of `target`. The target gets its base burrs named
 * `baseName` when it has none. Brews of a source move to the target with the
 * burrs they had: their own burrs, else the burrs with the source's uuid.
 * The burrs installed in the target stay in: those of the sources lose when
 * they were installed. The target keeps its Bluetooth device, else it gets
 * that of the first source that has one; no source keeps one. `now` is in
 * unix seconds.
 */
export function mergeChanges(
  target: Mill,
  sources: readonly MergeSource[],
  baseName: string,
  storedBrews: readonly unknown[],
  now: number,
): MergeChanges {
  const targetUuid = target.config.uuid;
  const burrs = plain<IMillBurr[]>(burrsOf(target));
  if (burrs.length === 0) {
    burrs.push(baseBurr(target, baseName));
  }
  const before = { config: target.config, burrs: [...burrs] };
  for (const source of sources) {
    for (const burr of burrsFrom(source)) {
      // Burrs of the target that went to a source keep their place here.
      if (burr.config.uuid === targetUuid) {
        continue;
      }
      delete burr.installed_at;
      const at = burrs.findIndex((one) => one.config.uuid === burr.config.uuid);
      if (at >= 0) {
        burrs[at] = burr;
      } else {
        burrs.push(burr);
      }
    }
  }
  const bySource = new Map(
    sources.map((source) => [source.mill.config.uuid, source.mill]),
  );
  const brews: StoredBrew[] = [];
  for (const brew of storedBrews) {
    const source = isStoredObject(brew)
      ? bySource.get(uuidOf(brew) as string)
      : undefined;
    if (source && isStoredObject(brew)) {
      const burr = burrIdOfBrew(source, {
        mill_burr: field(brew, 'mill_burr', ''),
      });
      brews.push(withMill(brew, targetUuid, burr));
    }
  }
  return {
    target: {
      ...plain<IMill>(target),
      burrs: keepingInstalled(before, burrs, now),
      ...firstGrinder([target, ...bySource.values()]),
    },
    brews,
    sources: sources.map((source) => ({
      ...release(source.mill),
      finished: true,
    })),
    released: sources
      .filter((source) => storedGrinder(source.mill))
      .map((source) => release(source.mill)),
  };
}

/**
 * How many grind sizes of the brews of `source` will not fit the scale of
 * `target` after merging, which then counts for them; they stay text. None
 * for a target with free text.
 */
export function unfittingAfterMerge(
  storedBrews: readonly unknown[],
  target: Pick<Mill, 'grind_scale'>,
  source: Pick<Mill, 'config'>,
): number {
  const scale = grindScaleOf(target);
  if (scale.kind === 'text') {
    return 0;
  }
  const brews = storedBrews.filter(
    (brew) => isStoredObject(brew) && uuidOf(brew) === source.config.uuid,
  );
  return scaleFit(brews, scale).unfitting;
}

/**
 * The grinder `uuid` was merged into: one that has active burrs with its
 * uuid, a current one first.
 */
export function mergedInto<M extends Mill>(
  mills: readonly M[],
  uuid: string,
): M | undefined {
  const holders = mills.filter(
    (mill) =>
      mill.config.uuid !== uuid &&
      activeBurrs(mill).some((burr) => burr.config.uuid === uuid),
  );
  return holders.find((mill) => mill.finished !== true) ?? holders[0];
}

/**
 * The burrs splitting `burrUuid` off `target` takes along: those burrs, and
 * when a grinder with that uuid is stored, all burrs that came from it.
 */
function splitBurrs(
  target: Mill,
  burrUuid: string,
  mills: readonly Mill[],
): Set<string> {
  const source = mills.find((mill) => mill.config.uuid === burrUuid);
  const own = new Set(
    [
      burrUuid,
      ...(source ? burrsOf(source) : []).map((burr) => burr.config.uuid),
    ].filter((uuid) => uuid !== target.config.uuid),
  );
  return new Set(
    burrsOf(target)
      .map((burr) => burr.config.uuid)
      .filter((uuid) => own.has(uuid)),
  );
}

/**
 * The burrs of `target` that can be split off: active, not its base burrs,
 * and some other active burrs stay, so new brews always get burrs.
 */
export function splitCandidates(
  target: Mill,
  mills: readonly Mill[],
): DeepReadonly<IMillBurr>[] {
  const active = activeBurrs(target);
  return active.filter((burr) => {
    if (burr.config.uuid === target.config.uuid) {
      return false;
    }
    const taken = splitBurrs(target, burr.config.uuid, mills);
    return active.some((other) => !taken.has(other.config.uuid));
  });
}

/**
 * Where burrs are split off when the user asks at `mill`, and which may go:
 * at a merged grinder only its own burrs, at the grinder it went to; at any
 * other grinder, archived or not, its burrs (`splitCandidates`). Merged
 * grinders are listed nowhere, so an archived target must still offer it.
 */
export function splitSource<M extends Mill>(
  mill: M,
  mills: readonly M[],
): {
  readonly into: M | undefined;
  readonly candidates: readonly DeepReadonly<IMillBurr>[];
} {
  const holder =
    mill.finished === true ? mergedInto(mills, mill.config.uuid) : undefined;
  const into = holder ?? mill;
  const candidates = splitCandidates(into, mills).filter(
    (burr) => !holder || burr.config.uuid === mill.config.uuid,
  );
  return { into, candidates };
}

/** The empty grinder `blank` as burrs `burr` of `target`, with their uuid. */
function millOfBurr(
  target: Mill,
  burr: DeepReadonly<IMillBurr>,
  blank: IMill,
): IMill {
  return {
    ...blank,
    name: burr.name,
    note: burr.note ?? '',
    has_adjustable_speed: target.has_adjustable_speed,
    has_timer: target.has_timer,
    ...(target.grind_scale ? { grind_scale: plain(target.grind_scale) } : {}),
    ...(target.speed_range ? { speed_range: plain(target.speed_range) } : {}),
    ...(hasAdjustableFeed(target) ? { has_adjustable_feed: true } : {}),
    config: {
      ...blank.config,
      uuid: burr.config.uuid,
      unix_timestamp: burr.config.unix_timestamp,
    },
  };
}

/**
 * Splits burrs `burrUuid` off `target`, the way back of merging. Their brews
 * go to the archived grinder with that uuid, which is brought back, or to a
 * new grinder with that uuid made from the burrs, with the scale, speed and
 * bean feed of `target` (`blank` is an empty grinder). The burrs stay at
 * `target`, archived.
 */
export function splitChanges(
  target: Mill,
  burrUuid: string,
  mills: readonly Mill[],
  storedBrews: readonly unknown[],
  blank: () => IMill,
): SplitChanges | undefined {
  const burr = burrsOf(target).find((one) => one.config.uuid === burrUuid);
  if (!burr || burrUuid === target.config.uuid) {
    return undefined;
  }
  const taken = splitBurrs(target, burrUuid, mills);
  const stored = mills.find((mill) => mill.config.uuid === burrUuid);
  const mill: IMill = stored
    ? { ...plain<IMill>(stored), finished: false }
    : millOfBurr(target, burr, blank());
  const brews: StoredBrew[] = [];
  for (const brew of storedBrews) {
    if (!isStoredObject(brew) || uuidOf(brew) !== target.config.uuid) {
      continue;
    }
    const id = burrIdOfBrew(target, {
      mill_burr: field(brew, 'mill_burr', ''),
    });
    if (taken.has(id)) {
      brews.push(withMill(brew, burrUuid, id === burrUuid ? undefined : id));
    }
  }
  return {
    target: {
      ...plain<IMill>(target),
      burrs: plain<IMillBurr[]>(burrsOf(target)).map((one) =>
        taken.has(one.config.uuid) ? { ...one, archived: true } : one,
      ),
    },
    mill,
    isNew: !stored,
    brews,
  };
}

/** The brew filter's grinders with the merged ones replaced by the target. */
export function mergedFilter(
  mills: readonly string[],
  sources: ReadonlySet<string>,
  target: string,
): string[] {
  if (!mills.some((uuid) => sources.has(uuid))) {
    return [...mills];
  }
  return [...new Set(mills.map((uuid) => (sources.has(uuid) ? target : uuid)))];
}

/**
 * An import names a grinder that is archived because it was merged: its
 * brews go to the grinder it was merged into, with its burrs. Only when
 * exactly one such grinder has the name; `same` compares names.
 */
export function mergedMillByName(
  mills: readonly Mill[],
  name: string,
  same: (a: string, b: string) => boolean,
): { readonly mill: string; readonly burr: string } | undefined {
  const found = mills.flatMap((mill) => {
    if (mill.finished !== true || !same(mill.name ?? '', name)) {
      return [];
    }
    const into = mergedInto(mills, mill.config.uuid);
    return into && into.finished !== true
      ? [{ mill: into.config.uuid, burr: mill.config.uuid }]
      : [];
  });
  return found.length === 1 ? found[0] : undefined;
}

/**
 * The grinders without those merged into another (archived, their uuid
 * active burrs there, also for merges of older versions). They stay stored
 * as the way back, but are listed nowhere; splitting the burrs off at the
 * grinder they went to brings them back.
 */
export function withoutMerged<M extends Mill>(mills: readonly M[]): M[] {
  const held = new Set(
    mills.flatMap((mill) =>
      activeBurrs(mill)
        .map((burr) => burr.config.uuid)
        .filter((uuid) => uuid !== mill.config.uuid),
    ),
  );
  return mills.filter(
    (mill) => mill.finished !== true || !held.has(mill.config.uuid),
  );
}
