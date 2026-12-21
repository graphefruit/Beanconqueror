import { CellWidths, tooWide } from './card-values-rules';

/** Minimal shape of a card value needed to key its measured natural width. */
export interface MeasurableCardValue {
  readonly key: string;
  readonly label: string;
  readonly shown: string;
  readonly figure?: { readonly number: string; readonly unit: string };
  readonly star?: boolean;
  readonly wide?: boolean;
  readonly parts?: readonly {
    readonly shown: string;
    readonly figure?: { readonly number: string; readonly unit: string };
  }[];
  readonly joint?: string;
  readonly clamp?: boolean;
  readonly flavors?: readonly unknown[];
  readonly info?: { readonly text: string; readonly topic: string };
  readonly link?: boolean;
}

/** Cells to measure in a grid whose columns are `column` px wide. */
export interface FitMeasure {
  readonly column: number;
  /** What besides the value decides its natural width. */
  readonly scope: string;
}

export type FitPlan = { readonly cut: ReadonlySet<string> } | FitMeasure;

export interface GridFitHandler {
  readonly listed: () => boolean;
  readonly values: () => readonly MeasurableCardValue[];
  readonly onWidth: (width: number) => void;
  readonly apply: (cut: ReadonlySet<string>) => void;
}

/** Breakpoint from `card-values.component.scss` where the grid switches to 3 columns. */
const THREE_COLUMNS_FROM_PX = 520;
const MEASURED_MAX = 5000;
const MEASURED = new Map<string, number>();

const NONE: ReadonlySet<string> = new Set();

const gridHandlers = new WeakMap<HTMLElement, GridFitHandler>();
let sharedObserver: ResizeObserver | undefined;

/** Computes the width of one column from the grid's content width and column gap. */
export function columnWidthOf(gridWidth: number, columnGap: number): number {
  const columns = gridWidth >= THREE_COLUMNS_FROM_PX ? 3 : 2;
  return (gridWidth - (columns - 1) * columnGap) / columns;
}

/**
 * Fast cache key without `JSON.stringify`. Flavors lay themselves out in lines
 * and are always measured (`undefined`).
 */
export function measuredKey(
  scope: string,
  value: MeasurableCardValue,
): string | undefined {
  if (value.flavors) {
    return undefined;
  }
  let flags = 0;
  if (value.figure) flags |= 1;
  if (value.star) flags |= 2;
  if (value.link) flags |= 4;
  if (value.info) flags |= 8;
  if (value.parts) flags |= 16;
  const partsKey = value.parts
    ? `${value.joint ?? ''}|${value.parts.map((p) => p.shown).join('\x1f')}`
    : '';
  return `${scope}${value.label}\0${value.shown}\0${flags}\0${partsKey}`;
}

function remember(key: string | undefined, natural: number | undefined): void {
  if (key === undefined || natural === undefined) {
    return;
  }
  if (MEASURED.size >= MEASURED_MAX) {
    MEASURED.clear();
  }
  MEASURED.set(key, natural);
}

/** Reads the column gap and font sizes once for a grid or batch of grids. */
export function readGridMetrics(grid: HTMLElement): {
  gap: number;
  fontSize: string;
  rootFontSize: string;
} {
  const style = getComputedStyle(grid);
  const gap = parseFloat(style.columnGap) || 0;
  return {
    gap,
    fontSize: style.fontSize,
    rootFontSize: getComputedStyle(document.documentElement).fontSize,
  };
}

/** Plans which cells are cut from cached widths, or returns what to measure. */
export function planCardValues(
  values: readonly MeasurableCardValue[],
  gridWidth: number,
  metrics: { gap: number; fontSize: string; rootFontSize: string },
): FitPlan {
  if (gridWidth <= 0) {
    return { cut: NONE };
  }
  const columns = gridWidth >= THREE_COLUMNS_FROM_PX ? 3 : 2;
  const column = columnWidthOf(gridWidth, metrics.gap);
  const scope = `${columns}|${metrics.fontSize}|${metrics.rootFontSize}|`;
  const widths: CellWidths[] = [];
  for (const value of values) {
    const natural = MEASURED.get(measuredKey(scope, value) ?? '');
    if (natural === undefined) {
      return { column, scope };
    }
    widths.push({ key: value.key, natural });
  }
  return { cut: tooWide(widths, column) };
}

/** Measures all cells of `grid` while `.measuring` is applied and caches hits. */
export function measureCardValuesGrid(
  grid: HTMLElement,
  values: readonly MeasurableCardValue[],
  { column, scope }: FitMeasure,
): ReadonlySet<string> {
  const widths = [...grid.querySelectorAll<HTMLElement>('.bq-card-value')].map(
    (cell) => ({
      key: cell.getAttribute('data-key') ?? '',
      natural: Math.max(
        ...[...cell.children].map((part) => part.getBoundingClientRect().width),
      ),
    }),
  );
  if (document.fonts.status === 'loaded') {
    const natural = new Map(widths.map((cell) => [cell.key, cell.natural]));
    for (const value of values) {
      remember(measuredKey(scope, value), natural.get(value.key));
    }
  }
  return tooWide(widths, column);
}

/**
 * Watches `grid` with one shared ResizeObserver for all cards and batches any
 * cache-miss DOM measurements across all grids reported in the same frame.
 */
export function observeCardValuesGrid(
  grid: HTMLElement,
  handler: GridFitHandler,
): () => void {
  if (!sharedObserver) {
    sharedObserver = new ResizeObserver((entries) => {
      const pending: {
        grid: HTMLElement;
        handler: GridFitHandler;
        values: readonly MeasurableCardValue[];
        plan: FitMeasure;
      }[] = [];
      let metrics:
        { gap: number; fontSize: string; rootFontSize: string } | undefined;
      for (const entry of entries) {
        const target = entry.target as HTMLElement;
        const item = gridHandlers.get(target);
        if (!item) {
          continue;
        }
        const width = entry.contentRect.width;
        item.onWidth(width);
        if (item.listed()) {
          item.apply(NONE);
          continue;
        }
        if (width <= 0) {
          continue;
        }
        metrics ??= readGridMetrics(target);
        const values = item.values();
        const plan = planCardValues(values, width, metrics);
        if ('cut' in plan) {
          item.apply(plan.cut);
        } else {
          pending.push({ grid: target, handler: item, values, plan });
        }
      }
      if (pending.length === 0) {
        return;
      }
      for (const item of pending) {
        item.grid.classList.add('measuring');
      }
      const results = pending.map((item) =>
        measureCardValuesGrid(item.grid, item.values, item.plan),
      );
      for (let i = 0; i < pending.length; i++) {
        pending[i].grid.classList.remove('measuring');
        pending[i].handler.apply(results[i]);
      }
    });
  }
  gridHandlers.set(grid, handler);
  sharedObserver.observe(grid);
  return () => {
    gridHandlers.delete(grid);
    sharedObserver?.unobserve(grid);
  };
}

/** Clears cached cell widths (for tests). */
export function clearCardValuesWidthCache(): void {
  MEASURED.clear();
}
