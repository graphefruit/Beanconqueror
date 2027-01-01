import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import { CellWidths, tooWide } from './card-values-rules';

/** Minimal shape of a card value needed to key its measured natural width. */
export interface MeasurableCardValue {
  readonly key: string;
  readonly label: string;
  readonly shown: string;
  readonly figure?: ValueFigure;
  readonly star?: boolean;
  readonly roast?: number;
  readonly wide?: boolean;
  readonly parts?: readonly {
    readonly shown: string;
    readonly figure?: ValueFigure;
  }[];
  readonly joint?: string;
  readonly clamp?: boolean;
  readonly flavors?: readonly unknown[];
  readonly info?: { readonly text: string; readonly topic: string };
  readonly link?: boolean;
  /** Forms of the grid the cell is left out of. */
  readonly hiddenIn?: readonly string[];
}

/** The forms of the grid by its width, as in `card-values.component.scss`. */
export type GridForm = 'two' | 'narrow' | 'three';

/** Cells to measure in a grid whose columns are `column` px wide. */
export interface FitMeasure {
  readonly column: number;
  readonly form: GridForm;
  /** What besides the value decides its natural width. */
  readonly scope: string;
}

export interface GridMetrics {
  readonly gap: number;
  readonly fontSize: string;
  readonly fontWeight: string;
  readonly rootFontSize: string;
}

export type FitPlan = { readonly cut: ReadonlySet<string> } | FitMeasure;

export interface GridFitHandler {
  readonly listed: () => boolean;
  readonly values: () => readonly MeasurableCardValue[];
  readonly onWidth: (width: number) => void;
  readonly apply: (cut: ReadonlySet<string>) => void;
}

/** Breakpoints from `card-values.component.scss`: 3 columns, narrow below 15em. */
const THREE_COLUMNS_FROM_PX = 520;
const NARROW_BELOW_EM = 15;
const MEASURED_MAX = 5000;
const MEASURED = new Map<string, number>();

const NONE: ReadonlySet<string> = new Set();

/**
 * The grid the observer reported last: a card that has just been inserted
 * into a list has its width, so it is planned before its first frame.
 */
let lastGrid: { width: number; metrics: GridMetrics } | undefined;

function formOf(gridWidth: number, fontSize: string): GridForm {
  if (gridWidth >= THREE_COLUMNS_FROM_PX) {
    return 'three';
  }
  return gridWidth < NARROW_BELOW_EM * parseFloat(fontSize) ? 'narrow' : 'two';
}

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
  if (value.roast) flags |= 32;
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

/** Reads the column gap and font sizes of a grid. */
export function readGridMetrics(
  grid: HTMLElement,
  rootFontSize = getComputedStyle(document.documentElement).fontSize,
): GridMetrics {
  const style = getComputedStyle(grid);
  return {
    gap: parseFloat(style.columnGap) || 0,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    rootFontSize,
  };
}

/** Plans which cells are cut from cached widths, or returns what to measure. */
export function planCardValues(
  values: readonly MeasurableCardValue[],
  gridWidth: number,
  metrics: GridMetrics,
): FitPlan {
  if (gridWidth <= 0) {
    return { cut: NONE };
  }
  const form = formOf(gridWidth, metrics.fontSize);
  const column = columnWidthOf(gridWidth, metrics.gap);
  // Measured at max-content, so the form only decides which cells show.
  const scope = `${metrics.fontSize}|${metrics.fontWeight}|${metrics.rootFontSize}|`;
  const widths: CellWidths[] = [];
  for (const value of values) {
    if (value.hiddenIn?.includes(form)) {
      continue;
    }
    const natural = MEASURED.get(measuredKey(scope, value) ?? '');
    if (natural === undefined) {
      return { column, form, scope };
    }
    widths.push({ key: value.key, natural });
  }
  return { cut: tooWide(widths, column) };
}

/**
 * Plans a grid the observer has not reported yet from the last one it did,
 * without reading the layout; `undefined` when a cell still needs measuring.
 */
export function planFromLastGrid(
  values: readonly MeasurableCardValue[],
): ReadonlySet<string> | undefined {
  if (!lastGrid) {
    return undefined;
  }
  const plan = planCardValues(values, lastGrid.width, lastGrid.metrics);
  return 'cut' in plan ? plan.cut : undefined;
}

/** Measures all cells of `grid` while `.measuring` is applied and caches hits. */
export function measureCardValuesGrid(
  grid: HTMLElement,
  values: readonly MeasurableCardValue[],
  { column, form, scope }: FitMeasure,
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
      // A cell left out of this form is not drawn and measures 0.
      if (!value.hiddenIn?.includes(form)) {
        remember(measuredKey(scope, value), natural.get(value.key));
      }
    }
  }
  return tooWide(widths, column);
}

/**
 * One ResizeObserver for many elements of a kind: `onBatch` gets every
 * element reported in a frame with its content width and its item, so their
 * layout is read together. Created on first use.
 */
export function sharedResizeObserver<T>(
  onBatch: (
    reports: readonly { element: HTMLElement; width: number; item: T }[],
  ) => void,
): (element: HTMLElement, item: T) => () => void {
  const items = new WeakMap<Element, T>();
  let observer: ResizeObserver | undefined;
  return (element, item) => {
    observer ??= new ResizeObserver((entries) =>
      onBatch(
        entries.flatMap((entry) => {
          const found = items.get(entry.target);
          return found === undefined
            ? []
            : [
                {
                  element: entry.target as HTMLElement,
                  width: entry.contentRect.width,
                  item: found,
                },
              ];
        }),
      ),
    );
    items.set(element, item);
    observer.observe(element);
    return () => {
      items.delete(element);
      observer?.unobserve(element);
    };
  };
}

function fitReportedGrids(
  reports: readonly {
    element: HTMLElement;
    width: number;
    item: GridFitHandler;
  }[],
): void {
  const pending: {
    grid: HTMLElement;
    handler: GridFitHandler;
    values: readonly MeasurableCardValue[];
    plan: FitMeasure;
  }[] = [];
  let rootFontSize: string | undefined;
  for (const { element, width, item } of reports) {
    item.onWidth(width);
    if (item.listed()) {
      item.apply(NONE);
      continue;
    }
    if (width <= 0) {
      continue;
    }
    // Each grid's own font size: a card may set its form in `em`.
    rootFontSize ??= getComputedStyle(document.documentElement).fontSize;
    const metrics = readGridMetrics(element, rootFontSize);
    lastGrid = { width, metrics };
    const values = item.values();
    const plan = planCardValues(values, width, metrics);
    if ('cut' in plan) {
      item.apply(plan.cut);
    } else {
      pending.push({ grid: element, handler: item, values, plan });
    }
  }
  for (const item of pending) {
    item.grid.classList.add('measuring');
  }
  const results = pending.map((item) =>
    measureCardValuesGrid(item.grid, item.values, item.plan),
  );
  pending.forEach((item, i) => {
    item.grid.classList.remove('measuring');
    item.handler.apply(results[i]);
  });
}

/**
 * Watches `grid` with one shared ResizeObserver for all cards and batches any
 * cache-miss DOM measurements across all grids reported in the same frame.
 */
export const observeCardValuesGrid = sharedResizeObserver(fitReportedGrids);

/** Clears cached cell widths (for tests). */
export function clearCardValuesWidthCache(): void {
  MEASURED.clear();
  lastGrid = undefined;
}
