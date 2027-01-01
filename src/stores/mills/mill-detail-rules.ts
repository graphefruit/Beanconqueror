import { IMillBurr } from '../../interfaces/mill/iMill';
import { segmentOf } from '../beans/bean-list-rules';
import { DeepReadonly } from '../core/read-only';
import { BurrMill, burrsOf, BurrUse } from './burr-rules';
import { GrindStatRow, MillGrindStats } from './grind-stats';

/**
 * What the grinder detail shows, as pure functions of the
 * grinder and of what its brews add up to. Nothing is stored.
 */

type Burr = DeepReadonly<IMillBurr>;

/** A row of the section "Burrs". */
export interface DetailBurr {
  readonly uuid: string;
  readonly name: string;
  readonly installed: boolean;
  readonly archived: boolean;
  readonly brews: number;
  /** The grind size entered last, as stored; undefined without one. */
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
      brews: use?.brews ?? 0,
      lastGrind: use && use.lastGrind !== '' ? use.lastGrind : undefined,
      grams: use?.grams ?? 0,
    };
  });
}

/** Whether the bean of a row is in stock, frozen, or archived or deleted. */
export type RowState = 'open' | 'frozen' | 'gone';

export function beanState(
  bean: Parameters<typeof segmentOf>[0] | undefined,
): RowState {
  const segment = bean ? segmentOf(bean) : 'archive';
  return segment === 'archive' ? 'gone' : segment;
}

type StateOf = (row: GrindStatRow) => RowState;

/** The rows of beans one can grind now or once they are thawed. */
export function visibleRows(
  rows: readonly GrindStatRow[],
  stateOf: StateOf,
): GrindStatRow[] {
  return rows.filter((row) => stateOf(row) !== 'gone');
}

/** A chip above the statistics: a preparation method and its rows. */
export interface PreparationChip {
  readonly preparation: string;
  readonly rows: number;
}

/** The preparations of `rows`, most rows first. */
export function preparationChips(
  rows: readonly GrindStatRow[],
): PreparationChip[] {
  const count = new Map<string, number>();
  for (const { preparation } of rows) {
    count.set(preparation, (count.get(preparation) ?? 0) + 1);
  }
  // A stable sort keeps the order in which the rows named them.
  return [...count]
    .map(([preparation, rowCount]) => ({ preparation, rows: rowCount }))
    .sort((a, b) => b.rows - a.rows);
}

/** Up to this many rows stand together; of more, one fewer before the rest. */
const SHOWN_ROWS = 6;

/** The rows that stand open, and those under "More", which are never just one. */
export function shortened(rows: readonly GrindStatRow[]): {
  readonly shown: readonly GrindStatRow[];
  readonly more: readonly GrindStatRow[];
} {
  const shown = rows.length > SHOWN_ROWS ? SHOWN_ROWS - 1 : rows.length;
  return { shown: rows.slice(0, shown), more: rows.slice(shown) };
}

/** The rows of one set of burrs under its own heading. */
export interface StatSection {
  readonly burr: string;
  /** Heading; undefined for a grinder with fewer than two burrs. */
  readonly name: string | undefined;
  readonly archived: boolean;
  readonly installed: boolean;
  /** Whether its rows are unfolded first: one section always is. */
  readonly startsOpen: boolean;
  /** Whether there are brews, also with beans that are not shown. */
  readonly hasBrews: boolean;
  /** Beans in stock, the ones brewed last. */
  readonly open: readonly GrindStatRow[];
  /** Further beans in stock. */
  readonly more: readonly GrindStatRow[];
  readonly frozen: readonly GrindStatRow[];
}

/**
 * The statistics of `preparation` (undefined for all, '' for brews without one) in sections: one for a
 * grinder with fewer than two burrs, else one per burr, so values of
 * different burrs are never set side by side. Rows of archived and deleted
 * beans are left out. The installed burrs come first. Archived burrs only show with rows, and so do all while
 * a preparation is chosen.
 */
export function statSections(
  stats: Pick<MillGrindStats, 'rows'>,
  mill: BurrMill,
  options: {
    readonly preparation: string | undefined;
    readonly stateOf: StateOf;
    /** Uuid of the installed burrs. */
    readonly installed: string | undefined;
  },
): StatSection[] {
  const { preparation, stateOf, installed } = options;
  const visible = visibleRows(stats.rows, stateOf).filter(
    (row) => preparation === undefined || row.preparation === preparation,
  );
  const parts = (own: (row: GrindStatRow) => boolean) => {
    const rows = visible.filter(own);
    const inStock = shortened(rows.filter((row) => stateOf(row) === 'open'));
    return {
      hasBrews: stats.rows.some(own),
      open: inStock.shown,
      more: inStock.more,
      frozen: rows.filter((row) => stateOf(row) === 'frozen'),
    };
  };
  const burrs = burrsOf(mill);
  if (burrs.length < 2) {
    return [
      {
        burr: burrs[0]?.config.uuid ?? mill.config.uuid,
        name: undefined,
        archived: false,
        installed: true,
        startsOpen: true,
        ...parts(() => true),
      },
    ];
  }
  const sections = inOrder(mill)
    .map((burr) => ({
      burr: burr.config.uuid,
      name: burr.name,
      archived: burr.archived === true,
      installed: burr.config.uuid === installed,
      ...parts((row) => row.burr === burr.config.uuid),
    }))
    .sort((a, b) => Number(b.installed) - Number(a.installed))
    .filter(
      (section) =>
        section.open.length + section.frozen.length > 0 ||
        (preparation === undefined && !section.archived),
    );
  const first = sections.find((section) => section.installed) ?? sections[0];
  return sections.map((section) => ({
    ...section,
    startsOpen: section === first,
  }));
}
