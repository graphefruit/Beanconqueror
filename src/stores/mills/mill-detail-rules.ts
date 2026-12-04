import { IGrindScale, IMillBurr } from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';
import { BurrMill, burrsOf, BurrUse, scaleOf } from './burr-rules';
import { grindScaleOf } from './grind-scale';
import { GrindStatRow, MillGrindStats } from './grind-stats';

/**
 * What the grinder detail shows (K10 §5.2, §7), as pure functions of the
 * grinder and of what its brews add up to. Nothing is stored.
 */

type Burr = DeepReadonly<IMillBurr>;

/** A row of the section "Burrs". */
export interface DetailBurr {
  readonly uuid: string;
  readonly name: string;
  readonly installed: boolean;
  readonly archived: boolean;
  readonly scale: IGrindScale;
  readonly brews: number;
  /** Grind size of the newest brew, as stored; undefined without brews. */
  readonly lastGrind: string | undefined;
  readonly grams: number;
}

/** Active ones in stored order, then the archived ones. */
function inOrder(mill: BurrMill): Burr[] {
  const burrs = burrsOf(mill);
  return [
    ...burrs.filter((burr) => burr.archived !== true),
    ...burrs.filter((burr) => burr.archived === true),
  ];
}

/**
 * The rows of the section "Burrs": none for a grinder with fewer than two,
 * which looks as it always did.
 */
export function detailBurrs(
  mill: BurrMill,
  uses: ReadonlyMap<string, BurrUse>,
  installed: string | undefined,
): DetailBurr[] {
  if (burrsOf(mill).length < 2) {
    return [];
  }
  return inOrder(mill).map((burr) => {
    const use = uses.get(burr.config.uuid);
    return {
      uuid: burr.config.uuid,
      name: burr.name,
      installed: burr.config.uuid === installed,
      archived: burr.archived === true,
      scale: grindScaleOf(burr),
      brews: use?.brews ?? 0,
      lastGrind: use && use.lastGrind !== '' ? use.lastGrind : undefined,
      grams: use?.grams ?? 0,
    };
  });
}

/** A chip above the statistics: a preparation method and its brews. */
export interface PreparationChip {
  readonly preparation: string;
  readonly brews: number;
}

/** The preparations of the statistics, most brews first. */
export function preparationChips(
  rows: readonly GrindStatRow[],
): PreparationChip[] {
  const brews = new Map<string, number>();
  for (const row of rows) {
    brews.set(row.preparation, (brews.get(row.preparation) ?? 0) + row.brews);
  }
  // A stable sort keeps the order in which the rows named them.
  return [...brews]
    .map(([preparation, count]) => ({ preparation, brews: count }))
    .sort((a, b) => b.brews - a.brews);
}

/** The settings a section's bars are drawn between. */
export interface StatAxis {
  readonly min: number;
  readonly max: number;
}

/** The rows of one set of burrs under its own heading. */
export interface StatSection {
  readonly burr: string;
  /** Heading; undefined for a grinder with fewer than two burrs. */
  readonly name: string | undefined;
  readonly archived: boolean;
  readonly scale: IGrindScale;
  readonly rows: readonly GrindStatRow[];
  /** Undefined when no grind size of the rows fits the scale. */
  readonly axis: StatAxis | undefined;
}

function stepOf(scale: IGrindScale): number {
  return scale.kind === 'number' || scale.kind === 'micron'
    ? (scale.step ?? 1)
    : 1;
}

/** From the finest to the coarsest of `rows`, with a step of room each side. */
function axisOf(
  rows: readonly GrindStatRow[],
  scale: IGrindScale,
): StatAxis | undefined {
  let min: number | undefined;
  let max: number | undefined;
  for (const row of rows) {
    if (row.min !== undefined && row.max !== undefined) {
      min = min === undefined ? row.min : Math.min(min, row.min);
      max = max === undefined ? row.max : Math.max(max, row.max);
    }
  }
  if (min === undefined || max === undefined) {
    return undefined;
  }
  const step = stepOf(scale);
  return { min: min - step, max: max + step };
}

/**
 * The statistics of `preparation` ('' for all) in sections: one for a
 * grinder with fewer than two burrs, else one per burr, each in its own
 * scale, so values of different burrs are never set side by side. Archived
 * burrs only show with brews.
 */
export function statSections(
  stats: MillGrindStats,
  mill: BurrMill,
  preparation: string,
): StatSection[] {
  const rows = stats.rows.filter(
    (row) => preparation === '' || row.preparation === preparation,
  );
  const burrs = burrsOf(mill);
  if (burrs.length < 2) {
    const burr = burrs[0]?.config.uuid ?? mill.config.uuid;
    const scale = scaleOf(mill, burr);
    return [
      {
        burr,
        name: undefined,
        archived: false,
        scale,
        rows,
        axis: axisOf(rows, scale),
      },
    ];
  }
  return inOrder(mill)
    .map((burr): StatSection => {
      const own = rows.filter((row) => row.burr === burr.config.uuid);
      const scale = grindScaleOf(burr);
      return {
        burr: burr.config.uuid,
        name: burr.name,
        archived: burr.archived === true,
        scale,
        rows: own,
        axis: axisOf(own, scale),
      };
    })
    .filter((section) => !section.archived || section.rows.length > 0);
}

/** Where `value` lies on `axis`, from 0 to 100. */
export function axisPercent(value: number, axis: StatAxis): number {
  const span = axis.max - axis.min;
  if (span <= 0) {
    return 50;
  }
  return Math.min(100, Math.max(0, ((value - axis.min) / span) * 100));
}
