import { IGrindScale } from '../../interfaces/mill/iMill';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { burrIdOfBrew, BurrMill } from './burr-rules';
import { grindScaleOf, parseGrind } from './grind-scale';
import { brewSeconds, LastGrind, laterGrind } from './last-grind';

/**
 * The grind statistics of a grinder, as pure functions of stored brews. A
 * brew is read, never changed.
 */

/** A brew that ranks as one of the best of a grinder. */
export interface BestBrew {
  readonly uuid: string;
  /** Uuids of its bean and preparation; '' when none. */
  readonly bean: string;
  readonly preparation: string;
  readonly at: number;
  readonly trophy: boolean;
  readonly rating: number;
  /** The setting in the scale of the grinder; undefined when it does not fit. */
  readonly grind: number | undefined;
  readonly grindText: string;
}

/** What the brews of one bean, preparation and burrs add up to. */
export interface GrindStatRow {
  readonly bean: string;
  readonly preparation: string;
  /** Uuid of the burrs; that of the grinder for its base burrs. */
  readonly burr: string;
  readonly brews: number;
  /** Brews whose grind size fits the scale of the burrs. */
  readonly fitting: number;
  readonly min: number | undefined;
  readonly max: number | undefined;
  /** The most used setting; of equally used ones the one used last. */
  readonly mostFrequent: number | undefined;
  /** The grind size entered last, `grind` where it fits the scale. */
  readonly last: (LastGrind & { readonly grind?: number }) | undefined;
  /** Unix seconds of the newest brew, also of one without a grind size. */
  readonly lastAt: number;
  readonly best: BestBrew | undefined;
}

export interface MillGrindStats {
  /** The one brewed last first, then most brews. */
  readonly rows: readonly GrindStatRow[];
  /** The three best brews: trophy, then rating, then newest. */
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
  private last: LastGrind | undefined;
  private readonly uses = new Map<number, { count: number; last: number }>();

  public add(brew: BestBrew, stored: Record<string, unknown>): void {
    this.last = laterGrind(this.last, stored, brew.at);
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

  public summary(
    bean: string,
    preparation: string,
    burr: string,
    scale: IGrindScale,
  ): GrindStatRow {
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
    const { brews, fitting, min, max, last, best } = this;
    return {
      bean,
      preparation,
      burr,
      brews,
      fitting,
      min,
      max,
      mostFrequent,
      last: last && { ...last, grind: parseGrind(last.text, scale) },
      lastAt: this.latest,
      best,
    };
  }
}

function asBest(brew: Record<string, unknown>, scale: IGrindScale): BestBrew {
  const at = brewSeconds(brew);
  const raw = field(brew, 'grind_size', '');
  const rating = field(brew, 'rating', 0);
  const config = field(brew, 'config', null) as { uuid?: unknown } | null;
  return {
    uuid: typeof config?.uuid === 'string' ? config.uuid : '',
    bean: textOf(field(brew, 'bean', '')),
    preparation: textOf(field(brew, 'method_of_preparation', '')),
    at,
    trophy: field(brew, 'best_brew', false) === true,
    rating: typeof rating === 'number' && Number.isFinite(rating) ? rating : 0,
    grind: parseGrind(raw, scale),
    grindText:
      typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '',
  };
}

/**
 * Grind size per bean, preparation and burrs of the brews of `mill`. Takes
 * the stored brews (others are skipped), reads each grind size in the scale
 * of the grinder, never sums up across burrs and changes nothing.
 */
export function millGrindStats(
  storedBrews: readonly unknown[],
  mill: BurrMill,
): MillGrindStats {
  const rows = new Map<
    string,
    { bean: string; preparation: string; burr: string; sum: Summing }
  >();
  const best: BestBrew[] = [];
  const scale = grindScaleOf(mill);
  for (const brew of storedBrews) {
    if (!isStoredObject(brew) || field(brew, 'mill', '') !== mill.config.uuid) {
      continue;
    }
    const burr = burrIdOfBrew(mill, {
      mill_burr: field(brew, 'mill_burr', ''),
    });
    const entry = asBest(brew, scale);
    const { bean, preparation } = entry;
    const key = `${bean}\u0000${preparation}\u0000${burr}`;
    let row = rows.get(key);
    if (!row) {
      row = { bean, preparation, burr, sum: new Summing() };
      rows.set(key, row);
    }
    row.sum.add(entry, brew);
    if (entry.trophy || entry.rating > 0) {
      best.push(entry);
    }
  }
  return {
    rows: [...rows.values()]
      .sort((a, b) => b.sum.latest - a.sum.latest || b.sum.brews - a.sum.brews)
      .map((row) =>
        row.sum.summary(row.bean, row.preparation, row.burr, scale),
      ),
    bestBrews: best
      .sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0))
      .slice(0, 3),
  };
}
