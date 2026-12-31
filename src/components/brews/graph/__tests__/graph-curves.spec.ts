import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { curvesOf } from '../graph-curves';
import {
  customSeriesDef,
  fallbackCustomAxis,
  fixedSeriesDef,
  type FixedSeriesId,
  type SeriesId,
} from '../series-def';

const byItsKey = (key: string) => key;
const lineOf = (id: FixedSeriesId) =>
  fixedSeriesDef(id, 'live', DEFAULT_GRAPH_COLORS, byItsKey);

describe('curvesOf', () => {
  it('names each line with its colour in the mode and says whether it is shown', () => {
    const defs = [lineOf('weight'), lineOf('weightSecond')];
    const curves = (dark: boolean) =>
      curvesOf(defs, new Set<SeriesId>(['weightSecond']), dark);
    expect(curves(false)).toEqual([
      {
        key: 'weight',
        name: 'BREW_FLOW_WEIGHT',
        color: DEFAULT_GRAPH_COLORS.weight.active.light,
        visible: true,
        custom: false,
      },
      {
        key: 'weightSecond',
        name: 'BREW_FLOW_WEIGHT_SECOND',
        color: DEFAULT_GRAPH_COLORS.weightSecond.active.light,
        visible: false,
        custom: false,
      },
    ]);
    expect(curves(true).map(({ color }) => color)).toEqual([
      DEFAULT_GRAPH_COLORS.weight.active.dark,
      DEFAULT_GRAPH_COLORS.weightSecond.active.dark,
    ]);
  });

  it('tells a value of an imported shot from the line of the app with that name', () => {
    const imported = customSeriesDef(
      fallbackCustomAxis('waterDispensed', 'live', DEFAULT_GRAPH_COLORS),
      'live',
      DEFAULT_GRAPH_COLORS,
      byItsKey,
    );
    const water = curvesOf(
      [lineOf('waterDispensed'), imported],
      new Set(),
      false,
    );
    expect(water.map(({ key, name, custom }) => [key, name, custom])).toEqual([
      ['waterDispensed', 'BREW_FLOW_WATER_DISPENSED_VOLUME', false],
      ['custom:waterDispensed', 'BREW_FLOW_WATER_DISPENSED_VOLUME', true],
    ]);
  });
});
