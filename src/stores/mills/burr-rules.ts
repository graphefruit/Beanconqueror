import { IGrindScale, IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { grindScaleOf, TEXT_SCALE } from './grind-scale';
import { scaleFit } from './mill-rules';

/**
 * The burrs of a grinder as pure functions. The base burrs have the uuid of
 * the grinder; a brew without `mill_burr`, or with burrs the grinder does
 * not know, belongs to them. Brews are only read, never rewritten, and
 * stored burrs are only archived, never removed: another device may have
 * brews with them that are not here yet.
 */

type Burr = DeepReadonly<IMillBurr>;

export type BurrMill = Pick<
  DeepReadonly<IMill>,
  'grind_scale' | 'speed_range' | 'burrs'
> & {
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
  /** Grind size of the newest brew, as text. */
  readonly lastGrind: string;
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

function seconds(at: unknown): number {
  return typeof at === 'number' && Number.isFinite(at)
    ? at > 1e11
      ? Math.floor(at / 1000)
      : at
    : 0;
}

function copy<T>(value: T): T {
  return value === undefined ? value : structuredClone(value);
}

export function activeBurrs(mill: BurrMill): Burr[] {
  return burrsOf(mill).filter((burr) => burr.archived !== true);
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
 * The scale a brew with burrs `burrUuid` is read in: that of its burrs, of
 * the grinder only while it has none. Burrs never fall back to the grinder.
 */
export function scaleOf(mill: BurrMill, burrUuid: unknown): IGrindScale {
  const burrs = burrsOf(mill);
  if (burrs.length === 0) {
    return grindScaleOf(mill);
  }
  const burr = burrOfBrew(mill, { mill_burr: burrUuid });
  return grindScaleOf(burr ?? { grind_scale: undefined });
}

/**
 * The burrs a new brew gets: of the active ones, the one used, installed or
 * added last; of equal times not the base burrs. `uses` is keyed by burr
 * uuid, as `burrUses` gives it.
 */
export function installedBurr<M extends BurrMill>(
  mill: M,
  uses: ReadonlyMap<string, Pick<BurrUse, 'lastAt'>>,
): Burr | undefined {
  let best: Burr | undefined;
  let bestAt = -1;
  for (const burr of activeBurrs(mill)) {
    const at = Math.max(
      seconds(uses.get(burr.config.uuid)?.lastAt),
      seconds(burr.installed_at),
      seconds(burr.config.unix_timestamp),
    );
    const base = burr.config.uuid === mill.config.uuid;
    if (at > bestAt || (at === bestAt && !base)) {
      best = burr;
      bestAt = at;
    }
  }
  return best;
}

/**
 * The `mill_burr` a brew is saved with; undefined for the base burrs and for
 * grinders without burrs. A new brew keeps active burrs of its grinder, else
 * gets the installed ones. An edited brew keeps its burrs, whatever they
 * are, unless it moved to a grinder they are not of. `uses` is only asked
 * when the installed burrs are needed.
 */
export function burrForSave(
  mill: BurrMill | undefined,
  brew: BrewBurrFields,
  stored: BrewBurrFields | undefined,
  uses: () => ReadonlyMap<string, Pick<BurrUse, 'lastAt'>>,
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
  const chosen = keep ? own : installedBurr(mill, uses());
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
  const result = new Map<string, BurrUse>();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew) || field(brew, 'mill', '') !== mill.config.uuid) {
      continue;
    }
    const id = burrIdOfBrew(mill, { mill_burr: field(brew, 'mill_burr', '') });
    const config = field(brew, 'config', null) as {
      unix_timestamp?: unknown;
    } | null;
    const at = seconds(config?.unix_timestamp);
    const use = result.get(id);
    const newer = !use || at >= use.lastAt;
    result.set(id, {
      brews: (use?.brews ?? 0) + 1,
      lastAt: newer ? at : use.lastAt,
      lastGrind: newer ? grindText(brew) : use.lastGrind,
      grams: (use?.grams ?? 0) + gramsOf(brew),
    });
  }
  return result;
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
  /** Grind size of the newest brew with these burrs, '' without one. */
  readonly lastGrind: string;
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
  const installed = installedBurr(mill, uses)?.config.uuid;
  return rows.map((burr) => ({
    burr: burr.config.uuid,
    name: typeof burr.name === 'string' ? burr.name : '',
    lastGrind: uses.get(burr.config.uuid)?.lastGrind ?? '',
    installed: burr.config.uuid === installed,
    ...(burr.archived === true ? { archived: true as const } : {}),
  }));
}

/** "Grinder – Burrs", as the brew form names a grinder with several burrs. */
export function burrLabel(millName: string, burrName: string): string {
  return `${millName} – ${burrName}`;
}

function grindText(brew: Record<string, unknown>): string {
  const raw = field(brew, 'grind_size', '');
  return typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '';
}

function gramsOf(brew: Record<string, unknown>): number {
  const weight = field(brew, 'grind_weight', 0);
  return typeof weight === 'number' && Number.isFinite(weight) && weight > 0
    ? weight
    : 0;
}

/** The base burrs of `mill`: its uuid and time, a copy of its scale and speed. */
export function baseBurr(mill: BurrMill, name: string): IMillBurr {
  return {
    config: {
      uuid: mill.config.uuid,
      unix_timestamp: mill.config.unix_timestamp,
    },
    name,
    archived: false,
    grind_scale: copy(mill.grind_scale ?? TEXT_SCALE),
    ...(mill.speed_range ? { speed_range: copy(mill.speed_range) } : {}),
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
  return copy(burrsOf(mill)) as IMillBurr[];
}

/**
 * The burrs of `mill` with new ones that copy its scale and speed. The first
 * burrs of a grinder without brews are its base burrs; with brews, the
 * burrs so far become the base burrs named `baseName`.
 */
export function addedBurrs(
  mill: BurrMill,
  burr: NewBurr & { readonly hasBrews: boolean },
): IMillBurr[] {
  const burrs = asIs(mill);
  if (burrs.length === 0 && !burr.hasBrews) {
    return [{ ...baseBurr(mill, burr.name) }];
  }
  if (burrs.length === 0) {
    burrs.push(baseBurr(mill, burr.baseName));
  }
  const template = baseBurr(mill, burr.name);
  burrs.push({
    ...template,
    config: { uuid: burr.uuid, unix_timestamp: burr.now },
  });
  return burrs;
}

/**
 * "Rebuilt?" answered yes: the old brews keep the scale of the burrs they
 * were made with, new burrs get `scale`. A grinder without burrs gets its
 * base burrs with its scale; its own scale stays as it is.
 */
export function rebuiltBurrs(
  mill: BurrMill,
  burrUuid: string | undefined,
  scale: IGrindScale,
  burr: NewBurr,
): IMillBurr[] {
  const burrs = asIs(mill);
  if (burrs.length === 0) {
    burrs.push(baseBurr(mill, burr.baseName));
  }
  const from = burrOfBrew({ ...mill, burrs }, { mill_burr: burrUuid });
  const speed = from?.speed_range;
  burrs.push({
    config: { uuid: burr.uuid, unix_timestamp: burr.now },
    name: burr.name,
    archived: false,
    grind_scale: copy(scale),
    ...(speed ? { speed_range: copy(speed) } : {}),
  });
  return burrs;
}

/**
 * "Rebuilt?" answered no: the scale was wrong and is corrected for all
 * brews, of the grinder without burrs or of the chosen burrs.
 */
export function withScale(
  mill: BurrMill,
  burrUuid: string | undefined,
  scale: IGrindScale,
): Partial<Pick<IMill, 'grind_scale' | 'burrs'>> {
  const burrs = burrsOf(mill);
  if (burrs.length === 0) {
    return { grind_scale: copy(scale) };
  }
  const target = burrOfBrew(mill, { mill_burr: burrUuid });
  return {
    burrs: burrs.map((burr) =>
      burr === target ? { ...copy(burr), grind_scale: copy(scale) } : burr,
    ),
  };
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
 * Whether changing the scale of a grinder, or of its burrs `burrUuid`, asks
 * "Rebuilt?": only when the old scale had settings, differs from `scale`
 * and brews were made with it. From free text there is nothing to ask; the
 * old texts stay as they are.
 */
export function scaleChangeQuestion(
  storedBrews: readonly unknown[],
  mill: BurrMill,
  burrUuid: string | undefined,
  scale: IGrindScale,
): ScaleChangeQuestion {
  const old = scaleOf(mill, burrUuid);
  const id = burrIdOfBrew(mill, { mill_burr: burrUuid });
  const brews = storedBrews.filter(
    (brew) =>
      isStoredObject(brew) &&
      field(brew, 'mill', '') === mill.config.uuid &&
      burrIdOfBrew(mill, { mill_burr: field(brew, 'mill_burr', '') }) === id,
  );
  const same =
    JSON.stringify(old) ===
    JSON.stringify(grindScaleOf({ grind_scale: scale }));
  const ask = old.kind !== 'text' && !same && brews.length > 0;
  return {
    ask,
    brews: brews.length,
    unfitting: ask ? scaleFit(brews, scale).unfitting : 0,
  };
}
