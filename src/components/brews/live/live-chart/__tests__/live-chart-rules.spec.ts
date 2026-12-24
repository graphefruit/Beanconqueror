import en from '../../../../../assets/i18n/en.json';
import type {
  BrewState,
  WeightStop,
} from '../../../../../brew-session/brew-session';
import type {
  BrewDevices,
  MeasureSources,
  Suppliers,
} from '../../../../../brew-session/rules/measure-sources';
import { Settings } from '../../../../../classes/settings/settings';
import { DEFAULT_GRAPH_COLORS } from '../../../../../data/defaultGraphColors';
import { PreparationDeviceType } from '../../../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../../../enums/preparations/preparationStyleTypes';
import { chartSuppliers } from '../../../../../stores/brews/live-view-rules';
import { webhookTarget } from '../../../../../stores/settings/settings-rules';
import { NO_SUPPLIERS } from '../../../../../test-utils/no-suppliers';
import { sourcesWith } from '../../../../../test-utils/sources-with';
import { fileTranslator } from '../../../../../test-utils/translator';
import { brewMarks } from '../../../graph/brew-marks';
import { FlowSeriesBuffer } from '../../../graph/flow-series-buffer';
import { FIXED_SERIES_IDS, type SeriesId } from '../../../graph/series-def';
import {
  availableLines,
  chartSeries,
  choosableLines,
  curvesOf,
  hiddenLines,
  liveMarks,
  sameMarks,
  windowBesideSamples,
  type ChartSource,
  type SwitchedLines,
} from '../live-chart-rules';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
const text = fileTranslator(en);
const NOTHING_SWITCHED: SwitchedLines = new Map();
const WEIGHED = sourcesWith({ scale: true });

/** A buffer with one sample of each line. */
function bufferWith(...ids: SeriesId[]): FlowSeriesBuffer {
  const buffer = new FlowSeriesBuffer();
  ids.forEach((id) => buffer.append(id, 1, 1));
  return buffer;
}

/** Named by the keys of their texts, or as an imported shot names them. */
function seriesOf(source: Partial<ChartSource> = {}) {
  return chartSeries({
    live: new FlowSeriesBuffer(),
    reference: null,
    colors: DEFAULT_GRAPH_COLORS,
    text: (key) => key,
    ...source,
  });
}

describe('chartSeries', () => {
  const named = (source: Partial<ChartSource>) =>
    seriesOf(source).map(({ kind, id }) => `${kind} ${id}`);
  const every = FIXED_SERIES_IDS.map((id) => `live ${id}`);

  it('has every line that a device can send before one of them is there, so none has to be built in the brew', () => {
    expect(named({})).toEqual(every);
    expect(named({ live: bufferWith('weight', 'pressure') })).toEqual(every);
  });

  it('adds what an imported shot has measured besides', () => {
    expect(named({ live: bufferWith('pressure', 'custom:ph') })).toEqual([
      ...every,
      'live custom:ph',
    ]);
  });

  it('adds the lines of the reference, but those of its second scale, and one of its own only beside the same', () => {
    const reference = bufferWith(
      'weight',
      'weightSecond',
      'pressure',
      'custom:ph',
      'custom:tds',
    );
    expect(named({ reference })).toEqual([
      ...every,
      'reference weight',
      'reference pressure',
    ]);
    expect(named({ live: bufferWith('custom:ph'), reference })).toEqual([
      ...every,
      'live custom:ph',
      'reference weight',
      'reference pressure',
      'reference custom:ph',
    ]);
  });

  it('draws in the colours of the settings, a reference in its own', () => {
    const [own, compared] = seriesOf({ reference: bufferWith('weight') })
      .filter(({ id }) => id === 'weight')
      .map(({ colour }) => colour);
    expect(own).toEqual(DEFAULT_GRAPH_COLORS.weight.active);
    expect(compared).toEqual(DEFAULT_GRAPH_COLORS.weight.reference);
  });

  it('has the lines alone that a screen asks for', () => {
    expect(
      named({
        live: bufferWith('custom:ph'),
        reference: bufferWith('flowPerSecond', 'pressure'),
        only: ['weight', 'pressure'],
      }),
    ).toEqual(['live weight', 'live pressure', 'reference pressure']);
  });
});

describe('availableLines', () => {
  const available = (
    by: Partial<Suppliers>,
    recorded: readonly SeriesId[] = [],
    reference: FlowSeriesBuffer | null = null,
  ) => [
    ...availableLines(
      seriesOf({ reference }),
      { ...NO_SUPPLIERS, ...by },
      recorded,
    ),
  ];

  it('are those of the values that somebody sends', () => {
    expect(available({})).toEqual([]);
    expect(available({ weight: 'scale', pressure: 'machine' })).toEqual([
      'weight',
      'flowPerSecond',
      'realtimeFlow',
      'pressure',
    ]);
    expect(available({ water: 'machine' })).toEqual([
      'waterDispensed',
      'waterDispensedFlowSecond',
    ]);
  });

  it('stay once they are recorded, also when the device is gone', () => {
    expect(available({}, ['weight', 'realtimeFlow'])).toEqual([
      'weight',
      'realtimeFlow',
    ]);
  });

  it('are those of the reference as well, also of a value that nobody measures now', () => {
    expect(
      available({ weight: 'scale' }, [], bufferWith('weight', 'temperature')),
    ).toEqual(['weight', 'flowPerSecond', 'realtimeFlow', 'temperature']);
  });

  it('are the same from before the start to the end for a machine that tells its temperature only as its shot begins', () => {
    const devices = { machine: PreparationDeviceType.MOVE2, scale: true };
    const lines = (
      phase: BrewState['phase'],
      later: Partial<BrewDevices> = {},
      recorded: readonly SeriesId[] = [],
    ) => {
      const defs = seriesOf();
      const suppliers = chartSuppliers(phase, sourcesWith(devices, later));
      return choosableLines(
        defs,
        availableLines(defs, suppliers, recorded),
      ).map(({ id }) => id);
    };
    const ready = lines('before');
    expect(ready).toEqual([
      'weight',
      'flowPerSecond',
      'realtimeFlow',
      'pressure',
      'temperature',
    ]);
    expect(lines('running')).toEqual(ready);
    expect(lines('running', { scale: false }, ready))
      .withContext('its scale fails in the shot')
      .toEqual(ready);
    expect(lines('done', { scale: false, machineAway: true }, ready))
      .withContext('it is over and everything is switched off')
      .toEqual(ready);
  });
});

describe('choosableLines', () => {
  it('are the available ones of the brew itself: what most brews have, then its second scale and the water, then what was imported', () => {
    const defs = seriesOf({
      live: bufferWith('custom:ph', 'custom:tds'),
      reference: bufferWith('weight'),
    });
    const available = new Set<SeriesId>([
      'custom:tds',
      'custom:ph',
      'waterDispensed',
      'weightSecond',
      'temperature',
      'weight',
    ]);
    expect(
      choosableLines(defs, available).map(({ kind, id }) => `${kind} ${id}`),
    ).toEqual([
      'live weight',
      'live temperature',
      'live weightSecond',
      'live waterDispensed',
      'live custom:ph',
      'live custom:tds',
    ]);
  });
});

describe('hiddenLines', () => {
  const { graph } = new Settings();
  const hidden = (
    settings = graph.ESPRESSO,
    switched = NOTHING_SWITCHED,
    source: Partial<ChartSource> = {},
  ) => [...hiddenLines(seriesOf(source), settings, switched)];
  const WATER: SeriesId[] = ['waterDispensed', 'waterDispensedFlowSecond'];

  it('are at first those that the settings hide, and the water of a machine', () => {
    expect(hidden()).toEqual(WATER);
    expect(hidden(graph.FILTER)).toEqual(['realtimeFlow', ...WATER]);
  });

  it('are those that an imported shot asks to hide', () => {
    const live = bufferWith('custom:ph');
    live.setCustomAxis({
      key: 'ph',
      name: 'pH',
      unit: '',
      colorLight: '#000000',
      colorDark: '#ffffff',
      hiddenDefault: true,
    });
    expect(hidden(graph.ESPRESSO, NOTHING_SWITCHED, { live })).toEqual([
      ...WATER,
      'custom:ph',
    ]);
  });

  it('go by what the user has switched, whatever hides them at first', () => {
    expect(
      hidden(
        graph.FILTER,
        new Map<SeriesId, boolean>([
          ['weight', false],
          ['realtimeFlow', true],
          ['waterDispensed', true],
        ]),
      ),
    ).toEqual(['weight', 'waterDispensedFlowSecond']);
  });
});

describe('curvesOf', () => {
  it('names each line with its colour in the mode and says whether it is shown', () => {
    const [weight, flow] = seriesOf();
    const curves = (dark: boolean) =>
      curvesOf([weight, flow], new Set<SeriesId>(['weightSecond']), dark);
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
    const defs = seriesOf({ live: bufferWith('custom:waterDispensed') });
    const water = curvesOf(defs, new Set(), false).filter(
      ({ name }) => name === 'BREW_FLOW_WATER_DISPENSED_VOLUME',
    );
    expect(water.map(({ key, custom }) => [key, custom])).toEqual([
      ['waterDispensed', false],
      ['custom:waterDispensed', true],
    ]);
  });
});

describe('liveMarks', () => {
  const at = (seconds: number, milliseconds = 0) => ({ seconds, milliseconds });
  const AT_36: WeightStop = { grams: 36, by: 'machine' };

  it('marks the pre-infusion of an espresso from the start, its first drip and where it stops', () => {
    expect(
      liveMarks(
        WEIGHED,
        { bloom: at(4, 500), firstDrip: at(7), stopsAt: AT_36 },
        ESPRESSO,
        text,
        'en',
      ),
    ).toEqual([
      {
        id: 'bloom',
        kind: 'range',
        t: 0,
        t2: 4.5,
        label: 'Bloom Time / Pre-infusion',
        short: 'Pre-infusion',
      },
      {
        id: 'firstDrip',
        kind: 'vline',
        t: 7,
        label: 'First drip time',
        symbol: 'drop',
      },
      {
        id: 'target',
        kind: 'hline',
        y: 36,
        axisId: 'weight',
        label: 'Stop at weight 36.0 g',
        short: 'Stop 36.0 g',
      },
    ]);
  });

  it('marks the end of the bloom of any other brew', () => {
    const [bloom] = liveMarks(
      WEIGHED,
      { bloom: at(35) },
      POUR_OVER,
      text,
      'en',
    );
    expect(bloom).toEqual(jasmine.objectContaining({ kind: 'vline', t: 35 }));
  });

  it('marks where the webhook is called in a pour over as well, as the graph of the brew form does', () => {
    const grams = webhookTarget({
      webhook: { active: true, url: 'http://plug', defaultTargetWeight: 36 },
      baristaMode: false,
      machineEnds: false,
      quantity: 0,
    });
    const known = brewMarks(
      {
        coffee_blooming_time: 0,
        coffee_blooming_time_milliseconds: 0,
        coffee_first_drip_time: 0,
        coffee_first_drip_time_milliseconds: 0,
        preparationDeviceBrew: undefined,
      },
      POUR_OVER,
      text,
      'en',
      { machineEnds: false, webhookTarget: grams },
    );
    expect(known.map(({ id, y }) => [id, y])).toEqual([['target', 36]]);
    expect(
      liveMarks(
        sourcesWith({ espresso: false, scale: true }),
        { stopsAt: { grams, by: 'webhook' } },
        POUR_OVER,
        text,
        'en',
      ),
    ).toEqual(known);
  });

  it('marks no weight where nothing stops the brew, nor where nobody weighs it', () => {
    const stops = (sources: MeasureSources, stopsAt: WeightStop | null) =>
      liveMarks(sources, { stopsAt }, ESPRESSO, text, 'en').map(({ y }) => y);
    expect(stops(WEIGHED, null)).toEqual([]);
    expect(stops(sourcesWith({ pressureSensor: true }), AT_36)).toEqual([]);
    expect(stops(sourcesWith({ scale: true }, { scale: false }), AT_36))
      .withContext('a scale that fails in the shot keeps its line')
      .toEqual([36]);
  });

  it('marks nothing before anything is measured', () => {
    expect(liveMarks(WEIGHED, {}, ESPRESSO, text, 'en')).toEqual([]);
    expect(
      liveMarks(
        WEIGHED,
        { bloom: at(0), firstDrip: at(0) },
        ESPRESSO,
        text,
        'en',
      ),
    ).toEqual([]);
  });
});

describe('sameMarks', () => {
  it('goes by what is marked, not by who has made the list', () => {
    const marks = (seconds: number) =>
      liveMarks(
        WEIGHED,
        { firstDrip: { seconds, milliseconds: 0 } },
        ESPRESSO,
        text,
        'en',
      );
    expect(sameMarks(marks(7), marks(7))).toBeTrue();
    expect(sameMarks(marks(7), marks(8))).toBeFalse();
    expect(sameMarks(marks(7), [])).toBeFalse();
  });
});

describe('windowBesideSamples', () => {
  const window = (nowSec?: number) =>
    ({ mode: 'grow', startSec: 60, nowSec }) as const;

  it('leaves the window to the samples while they come', () => {
    expect(windowBesideSamples(window(21), 20.4)).toEqual(window());
    expect(windowBesideSamples(window(21), 20)).toEqual(window());
  });

  it('lets the clock carry it on once none has come for more than a second', () => {
    expect(windowBesideSamples(window(22), 20.4)).toEqual(window(22));
    expect(windowBesideSamples(window(2), 0)).toEqual(window(2));
  });

  it('leaves any other window as it is', () => {
    expect(windowBesideSamples(window(), 20)).toEqual(window());
    expect(windowBesideSamples({ mode: 'fitAll' }, 20)).toEqual({
      mode: 'fitAll',
    });
  });
});
