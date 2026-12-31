import { describeChart } from '../../../services/a11y/chart-text-alternative';
import { numberText } from '../../../stores/core/number-text';
import type { ChartAnnotation } from './brew-chart-port';
import type { FlowSeriesBuffer } from './flow-series-buffer';
import { nearestSample } from './overlays/cursor-line';
import type { SeriesDef } from './series-def';
import { formatSeconds } from './uplot-renderer';

type Texts = (key: string, params?: Record<string, string>) => string;

/**
 * The text a screen reader gets for a brew graph, in the words of the other
 * charts (describeChart): per series its values at m:ss, or for a long one
 * the count, time span, highest and lowest value, then its marks. The host
 * puts it in the aria-label of its role=img container.
 */
export function describeFlowGraph(
  title: string,
  buffer: FlowSeriesBuffer,
  defs: readonly SeriesDef[],
  language: string,
  t: Texts,
  marks: readonly ChartAnnotation[] = [],
): string {
  const series = defs
    .filter((def) => buffer.has(def.id))
    .map((def) => {
      const { t: times, y } = buffer.view(def.id);
      return {
        label: def.unit ? `${def.label} (${def.unit})` : def.label,
        data: Array.from(times, (time, i) => ({
          x: formatSeconds(time),
          y: y[i],
        })),
      };
    });
  const values = describeChart(title, [], series, language, t);
  const marked = describeMarks(marks, language, t);
  return marked ? `${values}. ${marked}` : values;
}

/**
 * What the time slider of a graph says: the time and the value at it of each
 * live series in `defs`, as the cursor labels draw them on the canvas, which
 * a screen reader cannot read, e.g. "12.0 s, Weight: 30.1 g".
 */
export function describeCursor(
  time: number,
  buffer: FlowSeriesBuffer,
  defs: readonly SeriesDef[],
  language: string,
): string {
  const number = (value: number) =>
    numberText(value, language, { max: 1, min: 1 });
  const parts = [`${number(time)} s`];
  for (const def of defs) {
    if (def.kind !== 'live') {
      continue;
    }
    const { t, y } = buffer.view(def.id);
    const i = nearestSample(t, y, time);
    if (i >= 0) {
      const unit = def.unit ? ` ${def.unit}` : '';
      parts.push(`${def.label}: ${number(y[i])}${unit}`);
    }
  }
  return parts.join(', ');
}

/**
 * What a screen reader hears of the marks the canvas draws, e.g. "Marked:
 * First drip time at 0:07, Stop at weight 36 grams, dashed line.", or ''
 * without marks.
 */
export function describeMarks(
  marks: readonly ChartAnnotation[],
  language: string,
  t: Texts,
): string {
  if (marks.length === 0) {
    return '';
  }
  const parts = marks.map((mark) => {
    switch (mark.kind) {
      case 'range':
        return t('A11Y.GRAPH_MARK_RANGE', {
          name: mark.label,
          from: formatSeconds(mark.t ?? 0),
          to: mark.figure ?? formatSeconds(mark.t2 ?? 0),
        });
      case 'hline':
        return t('A11Y.GRAPH_MARK_STOP_AT_WEIGHT', {
          weight: numberText(mark.y ?? 0, language, { min: 1, max: 1 }),
        });
      default:
        return t('A11Y.GRAPH_MARK_AT', {
          name: mark.label,
          time: mark.figure ?? formatSeconds(mark.t ?? 0),
        });
    }
  });
  return t('A11Y.GRAPH_MARKS', { marks: parts.join(', ') });
}
