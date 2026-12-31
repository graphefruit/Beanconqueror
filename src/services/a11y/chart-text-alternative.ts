import { languageTag, numberText } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';

/** A series of a chart as its text alternative reads it. */
export interface ChartSeries {
  label?: string;
  data: readonly unknown[];
}

/** A series with this many values or fewer is read out value by value. */
export const MAX_LISTED_VALUES = 12;

type Texts = (key: string, params?: Record<string, string>) => string;

interface Point {
  label: string;
  value: number;
}

function labelText(label: unknown, language: string): string {
  if (Array.isArray(label)) {
    return label.map((part) => labelText(part, language)).join(' ');
  }
  if (label instanceof Date) {
    return label.toLocaleDateString(languageTag(language));
  }
  return typeof label === 'string' || typeof label === 'number'
    ? String(label).trim()
    : '';
}

function pointsOf(
  series: ChartSeries,
  labels: readonly unknown[],
  language: string,
): Point[] {
  const points: Point[] = [];
  series.data.forEach((entry, index) => {
    const xy =
      entry !== null && typeof entry === 'object'
        ? (entry as { x?: unknown; y?: unknown })
        : undefined;
    const value = Number(xy ? xy.y : entry);
    if (entry === null || entry === undefined || !Number.isFinite(value)) {
      return;
    }
    const x = labels[index] ?? xy?.x;
    points.push({
      // Time axes give milliseconds.
      label:
        typeof x === 'number' && x > 1e11
          ? labelText(new Date(x), language)
          : labelText(x, language),
      value,
    });
  });
  return points;
}

/**
 * The text a screen reader says for a chart: its title, then for each series
 * its values, or, for a long series, how many there are, over which range and
 * the highest and lowest value. It replaces the picture, which screen readers
 * cannot read.
 */
export function describeChart(
  title: string,
  labels: readonly unknown[],
  series: readonly ChartSeries[],
  language: string,
  t: Texts,
): string {
  const number = (value: number) => numberText(value, language, { max: 2 });
  const parts: string[] = [];
  for (const each of series) {
    const points = pointsOf(each, labels, language);
    if (points.length === 0) {
      continue;
    }
    let values: string;
    if (points.length <= MAX_LISTED_VALUES) {
      values = points
        .map(({ label, value }) =>
          label ? `${label} ${number(value)}` : number(value),
        )
        .join(', ');
    } else {
      const highest = points.reduce((a, b) => (b.value > a.value ? b : a));
      const lowest = points.reduce((a, b) => (b.value < a.value ? b : a));
      values = t(pluralKey('A11Y.CHART_RANGE', points.length, language), {
        count: String(points.length),
        first: points[0].label,
        last: points[points.length - 1].label,
        max: number(highest.value),
        maxLabel: highest.label,
        min: number(lowest.value),
        minLabel: lowest.label,
      });
    }
    const name = (each.label ?? '').trim();
    parts.push(name ? `${name}: ${values}` : values);
  }
  if (parts.length === 0) {
    parts.push(t('A11Y.CHART_NO_DATA'));
  }
  return `${title || t('A11Y.CHART')}. ${parts.join('. ')}`;
}
