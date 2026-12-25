import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import type { IGraphColors } from '../../../../interfaces/settings/iGraphColors';
import { matchedToLines } from '../reference-look';
import {
  customSeriesDef,
  fallbackCustomAxis,
  FIXED_SERIES_IDS,
  fixedSeriesDef,
  type FixedSeriesId,
  type SeriesDef,
  type SeriesKind,
} from '../series-def';

const byItsKey = (key: string) => key;

function settings(): IGraphColors {
  return structuredClone(DEFAULT_GRAPH_COLORS);
}

/** The reference of one line, matched to that of the brew where `isMeasured`. */
function matched(
  id: FixedSeriesId,
  colors: IGraphColors,
  isMeasured = true,
): SeriesDef {
  const line = (kind: SeriesKind) => fixedSeriesDef(id, kind, colors, byItsKey);
  const [def] = matchedToLines(
    [line('reference')],
    isMeasured ? [line('live')] : [],
    colors,
  );
  return def;
}

describe('matchedToLines', () => {
  it('draws each line of a reference in the colour of the line it belongs to', () => {
    for (const id of FIXED_SERIES_IDS) {
      const { active } = DEFAULT_GRAPH_COLORS[id];
      expect(matched(id, settings()).colour).withContext(id).toEqual(active);
      expect(matched(id, settings(), false).colour)
        .withContext(`${id}, which nobody measures in this brew`)
        .toEqual(active);
    }
  });

  it('goes with the colour that the user has given to that line', () => {
    const colors = settings();
    colors.pressure.active = { light: '#112233', dark: '#ddeeff' };
    expect(matched('pressure', colors).colour).toEqual(colors.pressure.active);
  });

  it('keeps a colour that the user has chosen for the reference, in each mode by itself', () => {
    const colors = settings();
    colors.weight.reference.dark = '#aabbcc';
    expect(matched('weight', colors).colour).toEqual({
      light: DEFAULT_GRAPH_COLORS.weight.active.light,
      dark: '#aabbcc',
    });
  });

  it('does not take a default for chosen that is written in other letters or is no colour', () => {
    const colors = settings();
    const { reference } = colors.pressure;
    reference.light = reference.light.toUpperCase();
    (reference as { dark: unknown }).dark = null;
    expect(matched('pressure', colors).colour).toEqual(colors.pressure.active);
  });

  it('draws what only imported shots have in the colour that the shot brings along', () => {
    const colors = settings();
    const [own, compared] = (['live', 'reference'] as const).map((kind) =>
      customSeriesDef(
        {
          ...fallbackCustomAxis('ph', kind, colors),
          colorLight: '#123456',
          colorDark: '#abcdef',
        },
        kind,
        colors,
        byItsKey,
      ),
    );
    const [def] = matchedToLines([compared], [own], colors);
    expect(def.colour).toEqual({ light: '#123456', dark: '#abcdef' });
  });

  it('gives lines that run together a dash of their own', () => {
    const dashes = (
      ['weight', 'flowPerSecond', 'pressure', 'temperature'] as const
    ).map((id) => matched(id, settings()).dash);
    expect(dashes).toEqual([
      [7, 4],
      [3, 3],
      [12, 4],
      [12, 3, 2, 3],
    ]);
    expect(matched('realtimeFlow', settings()).dash).toEqual([6, 4]);
  });

  it('changes nothing else of a line', () => {
    const { colour, dash, ...rest } = matched('weight', settings());
    expect(colour && dash).toBeTruthy();
    expect(rest).toEqual({
      id: 'weight',
      kind: 'reference',
      label: 'BREW_FLOW_WEIGHT',
      unit: 'g',
      axisId: 'weight',
    });
  });
});
