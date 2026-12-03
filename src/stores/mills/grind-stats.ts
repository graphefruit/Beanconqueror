import {
  IGrindScale,
  IMill,
  IMillEvent,
  MillEventKind,
} from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { grindScaleOf, parseGrind } from './grind-scale';

/**
 * The grind statistics of a grinder and its events, as pure functions of
 * stored brews. A brew is read, never changed.
 */

/** The events after which older settings are not comparable. */
export const SEPARATING_EVENTS: readonly MillEventKind[] = [
  'zero',
  'burrs',
  'scale',
];

const EVENT_KINDS: readonly MillEventKind[] = ['zero', 'burrs', 'scale'];

type MillOf<K extends keyof IMill> = Pick<DeepReadonly<IMill>, K>;

/**
 * The time of a stored brew in unix seconds. Some old brews carry
 * milliseconds; a brew without a time counts as the oldest.
 */
export function brewSeconds(brew: Record<string, unknown>): number {
  const config = field(brew, 'config', null) as {
    unix_timestamp?: unknown;
  } | null;
  const at = config?.unix_timestamp;
  if (typeof at !== 'number' || !Number.isFinite(at)) {
    return 0;
  }
  return at > 1e11 ? Math.floor(at / 1000) : at;
}

/**
 * The valid events of a grinder, oldest first. An entry of a newer app or a
 * broken sync without id, known kind or time is left out, not repaired.
 */
export function millEventsOf(mill: {
  readonly events?: unknown;
}): IMillEvent[] {
  if (!Array.isArray(mill.events)) {
    return [];
  }
  return (mill.events as unknown[])
    .filter(
      (event): event is IMillEvent =>
        isStoredObject(event) &&
        typeof event.id === 'string' &&
        EVENT_KINDS.includes(event.kind as MillEventKind) &&
        typeof event.at === 'number' &&
        Number.isFinite(event.at),
    )
    .sort((a, b) => a.at - b.at);
}

/** The latest event after which older settings are not comparable. */
export function lastSeparation(mill: {
  readonly events?: unknown;
}): IMillEvent | undefined {
  return millEventsOf(mill)
    .filter((event) => SEPARATING_EVENTS.includes(event.kind))
    .pop();
}

/** 00:00 local time of a day "2026-10-12", in unix seconds, as a hand-entered event starts. */
export function startOfDay(day: string): number | undefined {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!parts) {
    return undefined;
  }
  const [year, month, date] = parts.slice(1).map(Number);
  const start = new Date(year, month - 1, date);
  return start.getMonth() === month - 1 && start.getDate() === date
    ? start.getTime() / 1000
    : undefined;
}

/**
 * The scale a brew made at a time was set in: the old scale of the first
 * scale change after it, else the scale of the grinder now. Reads the events
 * once, for many brews.
 */
export function scaleReader(
  mill: MillOf<'grind_scale' | 'events'>,
): (at: number) => IGrindScale {
  const changes = millEventsOf(mill)
    .filter((event) => event.kind === 'scale')
    .map((event) => ({
      at: event.at,
      scale: grindScaleOf({ grind_scale: event.old_scale }),
    }));
  const now = grindScaleOf(mill);
  return (at) => changes.find((change) => change.at > at)?.scale ?? now;
}

/** A brew that ranks as one of the best of a grinder. */
export interface BestBrew {
  readonly uuid: string;
  readonly at: number;
  readonly trophy: boolean;
  readonly rating: number;
  /** The setting in the scale of its time; undefined when it does not fit. */
  readonly grind: number | undefined;
  readonly grindText: string;
}

/** What the brews of one bean and preparation in one period add up to. */
export interface GrindSummary {
  readonly brews: number;
  /** Brews whose grind size fits the scale of their time. */
  readonly fitting: number;
  readonly min: number | undefined;
  readonly max: number | undefined;
  /** The most used setting; of equally used ones the one used last. */
  readonly mostFrequent: number | undefined;
  readonly best: BestBrew | undefined;
}

export interface GrindStatRow {
  readonly bean: string;
  readonly preparation: string;
  /** Since the last separating event, or all brews without one. */
  readonly since: GrindSummary;
  /** Before it: shown only on "All", marked as not comparable. */
  readonly before: GrindSummary;
}

export interface MillGrindStats {
  /** The event "Since <date>" starts at; undefined without one. */
  readonly since: IMillEvent | undefined;
  /** Most brews since the event first, then most brews before it. */
  readonly rows: readonly GrindStatRow[];
  /** The three best brews since the event: trophy, then rating, then newest. */
  readonly bestBrews: readonly BestBrew[];
}

/** A stored reference or text; anything else counts as none. */
function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Trophy first, then the higher rating, then the newer brew. */
function better(a: BestBrew, b: BestBrew): boolean {
  if (a.trophy !== b.trophy) {
    return a.trophy;
  }
  return a.rating !== b.rating ? a.rating > b.rating : a.at > b.at;
}

class Summing {
  public brews = 0;
  public fitting = 0;
  public min: number | undefined;
  public max: number | undefined;
  public best: BestBrew | undefined;
  public latest = 0;
  private readonly uses = new Map<number, { count: number; last: number }>();

  public add(brew: BestBrew): void {
    this.brews++;
    this.latest = Math.max(this.latest, brew.at);
    if (
      (brew.trophy || brew.rating > 0) &&
      (!this.best || better(brew, this.best))
    ) {
      this.best = brew;
    }
    const value = brew.grind;
    if (value === undefined) {
      return;
    }
    this.fitting++;
    this.min = this.min === undefined ? value : Math.min(this.min, value);
    this.max = this.max === undefined ? value : Math.max(this.max, value);
    const use = this.uses.get(value);
    this.uses.set(value, {
      count: (use?.count ?? 0) + 1,
      last: Math.max(use?.last ?? 0, brew.at),
    });
  }

  public summary(): GrindSummary {
    let mostFrequent: number | undefined;
    let top = { count: 0, last: -1 };
    for (const [value, use] of this.uses) {
      if (
        use.count > top.count ||
        (use.count === top.count && use.last > top.last)
      ) {
        mostFrequent = value;
        top = use;
      }
    }
    const { brews, fitting, min, max, best } = this;
    return { brews, fitting, min, max, mostFrequent, best };
  }
}

function asBest(
  brew: Record<string, unknown>,
  scaleAt: (at: number) => IGrindScale,
): BestBrew {
  const at = brewSeconds(brew);
  const raw = field(brew, 'grind_size', '');
  const rating = field(brew, 'rating', 0);
  const config = field(brew, 'config', null) as { uuid?: unknown } | null;
  return {
    uuid: typeof config?.uuid === 'string' ? config.uuid : '',
    at,
    trophy: field(brew, 'best_brew', false) === true,
    rating: typeof rating === 'number' && Number.isFinite(rating) ? rating : 0,
    grind: parseGrind(raw, scaleAt(at)),
    grindText:
      typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '',
  };
}

/**
 * Grind size per bean and preparation of the brews of `mill`, split at its
 * last separating event. Takes the stored brews (others are skipped), reads
 * each grind size in the scale of its time and changes nothing.
 */
export function millGrindStats(
  storedBrews: readonly unknown[],
  mill: MillOf<'grind_scale' | 'events'> & {
    readonly config: { readonly uuid: string };
  },
): MillGrindStats {
  const since = lastSeparation(mill);
  const from = since?.at ?? Number.NEGATIVE_INFINITY;
  const rows = new Map<
    string,
    { bean: string; preparation: string; since: Summing; before: Summing }
  >();
  const best: BestBrew[] = [];
  const scaleAt = scaleReader(mill);
  for (const brew of storedBrews) {
    if (!isStoredObject(brew) || field(brew, 'mill', '') !== mill.config.uuid) {
      continue;
    }
    const entry = asBest(brew, scaleAt);
    const bean = textOf(field(brew, 'bean', ''));
    const preparation = textOf(field(brew, 'method_of_preparation', ''));
    const key = `${bean}\u0000${preparation}`;
    let row = rows.get(key);
    if (!row) {
      row = { bean, preparation, since: new Summing(), before: new Summing() };
      rows.set(key, row);
    }
    if (entry.at >= from) {
      row.since.add(entry);
      if (entry.trophy || entry.rating > 0) {
        best.push(entry);
      }
    } else {
      row.before.add(entry);
    }
  }
  return {
    since,
    rows: [...rows.values()]
      .sort(
        (a, b) =>
          b.since.brews - a.since.brews ||
          b.before.brews - a.before.brews ||
          Math.max(b.since.latest, b.before.latest) -
            Math.max(a.since.latest, a.before.latest),
      )
      .map((row) => ({
        bean: row.bean,
        preparation: row.preparation,
        since: row.since.summary(),
        before: row.before.summary(),
      })),
    bestBrews: best
      .sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0))
      .slice(0, 3),
  };
}

/**
 * How a brew rating shows: up to a top of 5 as stars with the number, above
 * that as points of the top with a bar ("82/100").
 */
export function ratingDisplay(
  rating: number,
  max: number,
): { kind: 'stars' | 'points'; value: number; max: number } {
  return { kind: max <= 5 ? 'stars' : 'points', value: rating, max };
}
