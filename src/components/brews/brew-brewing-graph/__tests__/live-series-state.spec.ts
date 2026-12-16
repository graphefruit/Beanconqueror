import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import {
  customSeriesDef,
  fixedSeriesDef,
  type FixedSeriesId,
  type SeriesDef,
  type SeriesId,
  type SeriesKind,
} from '../../graph/series-def';
import {
  awaitedLiveSeries,
  initiallyHidden,
  liveCurves,
  liveSeriesId,
  liveSeriesState,
  liveTileColumns,
  liveViewport,
  shownReferenceDefs,
  type ConnectedDevices,
} from '../live-series-state';

const translate = (key: string): string => `t(${key})`;

function fixed(kind: SeriesKind, ...ids: FixedSeriesId[]): SeriesDef[] {
  return ids.map((id) =>
    fixedSeriesDef(id, kind, DEFAULT_GRAPH_COLORS, translate),
  );
}

function custom(kind: SeriesKind, key: string, hidden = false): SeriesDef {
  return customSeriesDef(
    {
      key,
      name: key,
      unit: 'u',
      colorLight: '#010101',
      colorDark: '#fefefe',
      hiddenDefault: hidden,
    },
    kind,
    DEFAULT_GRAPH_COLORS,
    translate,
  );
}

describe('liveSeriesState', () => {
  it('keys the fixed series like the chip toggles, in the colours of the theme', () => {
    const defs = fixed('live', 'weight', 'flowPerSecond');
    const hidden = new Set<SeriesId>(['flowPerSecond']);

    expect(liveSeriesState(defs, hidden, false)).toEqual({
      weight: {
        visible: true,
        color: DEFAULT_GRAPH_COLORS.weight.active.light,
        name: 't(BREW_FLOW_WEIGHT)',
      },
      calc_flow: {
        visible: false,
        color: DEFAULT_GRAPH_COLORS.flowPerSecond.active.light,
        name: 't(BREW_FLOW_WEIGHT_PER_SECOND)',
      },
      custom: {},
    });
    expect(liveSeriesState(defs, hidden, true).weight.color).toBe(
      DEFAULT_GRAPH_COLORS.weight.active.dark,
    );
  });

  it('keeps a fixed series apart from a custom metric with the same key', () => {
    const defs = [
      ...fixed('live', 'waterDispensed'),
      custom('live', 'waterDispensed'),
    ];
    const state = liveSeriesState(
      defs,
      new Set<SeriesId>(['custom:waterDispensed']),
      false,
    );

    expect(state.waterDispensed.visible).toBeTrue();
    expect(state.custom['waterDispensed']).toEqual({
      visible: false,
      color: '#010101',
      name: 't(waterDispensed)',
    });
  });

  it('has no chips for references or before the graph is set up', () => {
    expect(
      liveSeriesState(fixed('reference', 'weight'), new Set(), false),
    ).toEqual({ custom: {} });
    expect(liveSeriesState([], new Set(), false)).toEqual({ custom: {} });
  });
});

describe('liveCurves', () => {
  const curves = (defs: SeriesDef[], hidden: SeriesId[] = []) =>
    liveCurves(liveSeriesState(defs, new Set(hidden), false));

  it('lists the water of a GaggiMate', () => {
    expect(
      curves(fixed('live', 'pressure', 'temperature', 'waterDispensed')),
    ).toEqual([
      {
        key: 'pressure',
        name: 't(BREW_PRESSURE_FLOW)',
        color: DEFAULT_GRAPH_COLORS.pressure.active.light,
        visible: true,
        custom: false,
      },
      {
        key: 'temperature',
        name: 't(BREW_TEMPERATURE_REALTIME)',
        color: DEFAULT_GRAPH_COLORS.temperature.active.light,
        visible: true,
        custom: false,
      },
      {
        key: 'waterDispensed',
        name: 't(BREW_FLOW_WATER_DISPENSED_VOLUME)',
        color: DEFAULT_GRAPH_COLORS.waterDispensed.active.light,
        visible: true,
        custom: false,
      },
    ]);
  });

  it('lists the water and its flow of a Sanremo YOU', () => {
    const keys = curves(
      fixed(
        'live',
        'pressure',
        'temperature',
        'waterDispensed',
        'waterDispensedFlowSecond',
      ),
    ).map((curve) => curve.key);

    expect(keys).toEqual([
      'pressure',
      'temperature',
      'waterDispensed',
      'waterDispensedFlowSecond',
    ]);
  });

  it('lists the weight, flow and pressure of a Meticulous', () => {
    const keys = curves(
      fixed('live', 'weight', 'flowPerSecond', 'realtimeFlow', 'pressure'),
    ).map((curve) => curve.key);

    expect(keys).toEqual(['weight', 'calc_flow', 'realtime_flow', 'pressure']);
  });

  it('lists the second weight and its flow, hidden ones included', () => {
    const list = curves(
      fixed('live', 'weight', 'weightSecond', 'realtimeFlowSecond'),
      ['weightSecond'],
    );

    expect(list.map(({ key, visible }) => ({ key, visible }))).toEqual([
      { key: 'weight', visible: true },
      { key: 'weightSecond', visible: false },
      { key: 'realtimeFlowSecond', visible: true },
    ]);
  });

  it('puts the custom metrics after the fixed series, also one with a fixed key', () => {
    const list = curves(
      [
        custom('live', 'boiler'),
        custom('live', 'waterDispensed'),
        ...fixed('live', 'waterDispensed', 'weight'),
      ],
      ['custom:waterDispensed'],
    );

    expect(list).toEqual([
      {
        key: 'weight',
        name: 't(BREW_FLOW_WEIGHT)',
        color: DEFAULT_GRAPH_COLORS.weight.active.light,
        visible: true,
        custom: false,
      },
      {
        key: 'waterDispensed',
        name: 't(BREW_FLOW_WATER_DISPENSED_VOLUME)',
        color: DEFAULT_GRAPH_COLORS.waterDispensed.active.light,
        visible: true,
        custom: false,
      },
      {
        key: 'boiler',
        name: 't(boiler)',
        color: '#010101',
        visible: true,
        custom: true,
      },
      {
        key: 'waterDispensed',
        name: 't(waterDispensed)',
        color: '#010101',
        visible: false,
        custom: true,
      },
    ]);
  });

  it('keeps only the delivered fixed series, and every custom metric', () => {
    const state = liveSeriesState(
      [
        ...fixed('live', 'weight', 'pressure', 'waterDispensed'),
        custom('live', 'waterDispensed'),
      ],
      new Set(),
      false,
    );

    const list = liveCurves(state, {
      ids: new Set<SeriesId>(['pressure']),
      text: (key) => `t(${key})`,
    });

    expect(list.map(({ key, custom }) => ({ key, custom }))).toEqual([
      { key: 'pressure', custom: false },
      { key: 'waterDispensed', custom: true },
    ]);
  });

  it('lists a delivered series before it is set up, named by its key, without colour and not shown', () => {
    const list = liveCurves(
      { custom: {} },
      { ids: new Set<SeriesId>(['temperature']), text: (key) => `de(${key})` },
    );

    expect(list).toEqual([
      {
        key: 'temperature',
        name: 'de(BREW_TEMPERATURE_REALTIME)',
        color: undefined,
        visible: false,
        custom: false,
      },
    ]);
  });

  it('leaves out series without a definition, references and nameless chips', () => {
    expect(curves([])).toEqual([]);
    expect(curves(fixed('reference', 'weight', 'pressure'))).toEqual([]);
    expect(
      liveCurves({
        weight: { visible: true, color: '#000', name: undefined },
        custom: { boiler: { visible: true, color: '#000', name: '' } },
      }),
    ).toEqual([]);
  });
});

describe('liveSeriesId', () => {
  it('maps a toggle key to its series and any other key to a custom metric', () => {
    expect(liveSeriesId('calc_flow')).toBe('flowPerSecond');
    expect(liveSeriesId('realtimeFlowSecond')).toBe('realtimeFlowSecond');
    expect(liveSeriesId('boiler')).toBe('custom:boiler');
    expect(liveSeriesId('toString')).toBe('custom:toString');
  });
});

describe('initiallyHidden', () => {
  it('hides what settings.graph hides and what an imported axis asks to hide', () => {
    const graph = new Settings().graph.FILTER;
    const defs = [
      ...fixed('live', 'weight', 'realtimeFlow', 'waterDispensed'),
      custom('live', 'boiler', true),
      custom('live', 'tds'),
    ];

    expect([...initiallyHidden(defs, graph)]).toEqual([
      'realtimeFlow',
      'custom:boiler',
    ]);
  });
});

describe('awaitedLiveSeries', () => {
  const none: ConnectedDevices = {
    scale: false,
    scaleTwoWeights: false,
    pressure: false,
    temperature: false,
    machine: undefined,
    style: PREPARATION_STYLE_TYPE.ESPRESSO,
  };
  const ids = (devices: Partial<ConnectedDevices>): SeriesId[] => [
    ...awaitedLiveSeries({ ...none, ...devices }),
  ];

  it('awaits weight and both flows from a scale', () => {
    expect(ids({ scale: true })).toEqual([
      'weight',
      'flowPerSecond',
      'realtimeFlow',
    ]);
    expect(ids({})).toEqual([]);
  });

  it('awaits pressure from a sensor only for espresso, temperature always', () => {
    expect(ids({ pressure: true, temperature: true })).toEqual([
      'pressure',
      'temperature',
    ]);
    expect(
      ids({ pressure: true, style: PREPARATION_STYLE_TYPE.POUR_OVER }),
    ).toEqual([]);
  });

  it('awaits what a machine and a scale with two weights deliver', () => {
    expect(ids({ machine: PreparationDeviceType.METICULOUS })).toEqual([
      'weight',
      'flowPerSecond',
      'realtimeFlow',
      'pressure',
    ]);
    expect(ids({ machine: PreparationDeviceType.SANREMO_YOU })).toEqual([
      'pressure',
      'temperature',
      'waterDispensed',
      'waterDispensedFlowSecond',
    ]);
    expect(ids({ machine: PreparationDeviceType.GAGGIMATE })).toContain(
      'waterDispensed',
    );
    expect(ids({ scaleTwoWeights: true })).toEqual([
      'weightSecond',
      'realtimeFlowSecond',
    ]);
  });
});

describe('shownReferenceDefs', () => {
  const references = [
    ...fixed(
      'reference',
      'weight',
      'flowPerSecond',
      'realtimeFlow',
      'weightSecond',
      'realtimeFlowSecond',
      'pressure',
      'temperature',
      'waterDispensed',
      'waterDispensedFlowSecond',
    ),
    custom('reference', 'boiler'),
    custom('reference', 'other'),
  ];
  const live = [...fixed('live', 'weight'), custom('live', 'boiler')];
  const ids = (defs: SeriesDef[]): SeriesId[] => defs.map((def) => def.id);

  it('shows pressure and temperature only with such a sensor, never the second scale', () => {
    expect(
      ids(
        shownReferenceDefs(references, live, {
          pressure: false,
          temperature: false,
        }),
      ),
    ).toEqual([
      'weight',
      'flowPerSecond',
      'realtimeFlow',
      'waterDispensed',
      'waterDispensedFlowSecond',
      'custom:boiler',
    ]);
    const withSensors = ids(
      shownReferenceDefs(references, live, {
        pressure: true,
        temperature: true,
      }),
    );
    expect(withSensors).toContain('pressure');
    expect(withSensors).toContain('temperature');
  });
});

describe('liveViewport', () => {
  const graphTime = new Settings().graph_time;
  graphTime.FILTER = { NORMAL_SCREEN: 120, FULL_SCREEN: 300 };
  const base = {
    graphTime,
    style: PREPARATION_STYLE_TYPE.ESPRESSO,
    maximized: false,
    timerRunning: true,
    hasSamples: true,
  };

  it('starts with graph_time of the style and grows while the timer runs', () => {
    expect(liveViewport(base)).toEqual({ mode: 'grow', startSec: 20 });
    expect(liveViewport({ ...base, maximized: true })).toEqual({
      mode: 'grow',
      startSec: 60,
    });
    expect(
      liveViewport({ ...base, style: PREPARATION_STYLE_TYPE.POUR_OVER }),
    ).toEqual({ mode: 'grow', startSec: 120 });
  });

  it('starts in the first window before anything is recorded', () => {
    expect(
      liveViewport({ ...base, timerRunning: false, hasSamples: false }),
    ).toEqual({ mode: 'grow', startSec: 20 });
  });

  it('lets the time axis run with the timer, also without samples', () => {
    expect(liveViewport({ ...base, hasSamples: false, timerSec: 26 })).toEqual({
      mode: 'grow',
      startSec: 20,
      nowSec: 26,
    });
    expect(
      liveViewport({
        ...base,
        timerRunning: false,
        hasSamples: false,
        timerSec: 26,
      }),
    ).toEqual({ mode: 'grow', startSec: 20 });
  });

  it('shows a stopped brew whole, e.g. while editing it', () => {
    expect(liveViewport({ ...base, timerRunning: false })).toEqual({
      mode: 'fitAll',
    });
  });
});

describe('liveTileColumns', () => {
  const none = {
    scale: false,
    pressure: false,
    temperature: false,
    machine: undefined,
    style: PREPARATION_STYLE_TYPE.ESPRESSO,
  };

  it('gives a connected Meticulous three tiles of four columns', () => {
    expect(
      liveTileColumns({ ...none, machine: PreparationDeviceType.METICULOUS }),
    ).toBe(4);
  });

  it('fits scale, pressure and temperature in four tiles of three', () => {
    expect(
      liveTileColumns({
        ...none,
        scale: true,
        pressure: true,
        temperature: true,
      }),
    ).toBe(3);
  });

  it('splits the row in halves for the scale alone', () => {
    expect(liveTileColumns({ ...none, scale: true })).toBe(6);
  });

  it('uses the full row without a device', () => {
    expect(liveTileColumns(none)).toBe(12);
  });

  it('counts pressure only for espresso', () => {
    const scaleAndPressure = { ...none, scale: true, pressure: true };
    expect(liveTileColumns(scaleAndPressure)).toBe(4);
    expect(
      liveTileColumns({
        ...scaleAndPressure,
        style: PREPARATION_STYLE_TYPE.POUR_OVER,
      }),
    ).toBe(6);
  });

  it('lets another machine deliver pressure and temperature', () => {
    expect(
      liveTileColumns({ ...none, machine: PreparationDeviceType.XENIA }),
    ).toBe(6);
    expect(
      liveTileColumns({
        ...none,
        machine: PreparationDeviceType.XENIA,
        style: PREPARATION_STYLE_TYPE.POUR_OVER,
      }),
    ).toBe(12);
  });
});
