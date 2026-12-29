import { signal, type WritableSignal } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { ThemeService } from '../../../../services/theme/theme.service';
import {
  FakePressure,
  FakeScale,
  FakeThermometer,
} from '../../../../stores/devices/__tests__/fake-devices';
import type { DeviceState } from '../../../../stores/devices/device-state';
import { UplotRenderer } from '../../graph/uplot-renderer';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import type { LiveCurve } from '../live-series-state';
import { configureGraph, graphOn, wordsOf } from './graph-on';

/**
 * The chips above the graph of the brew form, per connected device, as the
 * template listed them by hand before.
 */
describe('BrewBrewingGraphComponent chips', () => {
  let hand: SessionByHand;
  let state: DeviceState;
  let component: BrewBrewingGraphComponent;

  /** TranslateService keeps its language in a signal, which instant reads. */
  let language: WritableSignal<string>;

  /** The graph is drawn, with such custom metrics in what is recorded. */
  function setUpSeries(...customKeys: string[]): void {
    const flow = new BrewFlow();
    flow.customMetrics = Object.fromEntries(
      customKeys.map((key) => [
        key,
        [{ timestamp: '08:00:00.500', brew_time: '0.5', value: 92 }],
      ]),
    );
    flow.customAxes = customKeys.map((key) => ({
      key,
      name: key,
      unit: 'u',
      colorLight: '#010101',
      colorDark: '#fefefe',
      hiddenDefault: false,
    }));
    hand.run.load({ measured: {}, flow });
    component.redrawGraph();
  }

  const chips = (): readonly LiveCurve[] => component.liveChips();

  const keys = () => chips().map((chip) => chip.key);

  const chooseStyle = (style: PREPARATION_STYLE_TYPE | undefined) =>
    hand.choose({ style });

  function connectMachine(type: PreparationDeviceType, connected = true): void {
    hand.connectMachine({ type, connected, driver: {} });
  }

  beforeEach(() => {
    spyOn(UplotRenderer.prototype, 'mount').and.resolveTo();
    language = signal('t');
    hand = new SessionByHand();
    state = hand.devices;
    configureGraph(
      () => hand,
      [
        {
          provide: TranslateService,
          useValue: wordsOf((key) => `${language()}(${key})`),
        },
        { provide: ThemeService, useValue: { dark: signal(false) } },
      ],
    );
    component = graphOn(hand).componentInstance;
  });

  afterEach(() => hand.run.dispose());

  it('shows none without a device', () => {
    expect(keys()).toEqual([]);
  });

  it('shows weight and flows of a scale', () => {
    state.setScale(new FakeScale());

    expect(keys()).toEqual(['weight', 'calc_flow', 'realtime_flow']);
  });

  describe('of a scale that weighs twice', () => {
    beforeEach(() => {
      const scale = new FakeScale();
      scale.supportsTwoWeights = true;
      state.setScale(scale);
    });

    it('add the second weight and its flow for a filter method', () => {
      chooseStyle(PREPARATION_STYLE_TYPE.POUR_OVER);

      expect(keys()).toEqual([
        'weight',
        'calc_flow',
        'realtime_flow',
        'weightSecond',
        'realtimeFlowSecond',
      ]);
    });

    it('leave them out for an espresso, which has no water on it', () => {
      expect(keys()).toEqual(['weight', 'calc_flow', 'realtime_flow']);
    });
  });

  it('shows the pressure of a pressure sensor for espresso only', () => {
    state.setPressureDevice(new FakePressure());

    expect(keys()).toEqual(['pressure']);

    chooseStyle(PREPARATION_STYLE_TYPE.POUR_OVER);

    expect(keys()).toEqual([]);
  });

  it('reads the stored style of the preparation, as the axes and tiles do', () => {
    state.setPressureDevice(new FakePressure());
    chooseStyle(undefined);

    expect(keys()).toEqual([]);
  });

  it('shows the temperature of a thermometer', () => {
    state.setTemperatureDevice(new FakeThermometer());

    expect(keys()).toEqual(['temperature']);
  });

  it('shows weight, flows and pressure of a Meticulous', () => {
    connectMachine(PreparationDeviceType.METICULOUS);

    expect(keys()).toEqual([
      'weight',
      'calc_flow',
      'realtime_flow',
      'pressure',
    ]);
  });

  it('shows pressure, temperature, water and its flow of a Sanremo YOU', () => {
    connectMachine(PreparationDeviceType.SANREMO_YOU);

    expect(keys()).toEqual([
      'pressure',
      'temperature',
      'waterDispensed',
      'waterDispensedFlowSecond',
    ]);
  });

  it('shows none of a GaggiMate, whose shots are only imported', () => {
    connectMachine(PreparationDeviceType.GAGGIMATE);

    expect(keys()).toEqual([]);
  });

  it('shows the recorded custom metrics after the fixed series', () => {
    state.setTemperatureDevice(new FakeThermometer());
    setUpSeries('boiler');

    expect(keys()).toEqual(['temperature', 'boiler']);
    expect(chips()[1].custom).toBeTrue();
  });

  it('names and colours each chip as the series and says whether it is shown', () => {
    state.setScale(new FakeScale());
    setUpSeries();
    component.toggleChartLines('calc_flow');

    expect(chips()[0]).toEqual({
      key: 'weight',
      name: 't(BREW_FLOW_WEIGHT)',
      color: DEFAULT_GRAPH_COLORS.weight.active.light,
      visible: true,
      custom: false,
    });
    expect(chips()[1].visible).toBeFalse();
  });

  it('shows the chips of a device connected before the series are set up, without colour and not pressed', () => {
    state.setScale(new FakeScale());

    expect(chips()).toEqual([
      {
        key: 'weight',
        name: 't(BREW_FLOW_WEIGHT)',
        color: undefined,
        visible: false,
        custom: false,
      },
      {
        key: 'calc_flow',
        name: 't(BREW_FLOW_WEIGHT_PER_SECOND)',
        color: undefined,
        visible: false,
        custom: false,
      },
      {
        key: 'realtime_flow',
        name: 't(BREW_FLOW_WEIGHT_REALTIME)',
        color: undefined,
        visible: false,
        custom: false,
      },
    ]);
  });

  it('names the chips in the language the app switches to', () => {
    state.setScale(new FakeScale());
    setUpSeries();
    language.set('de');

    expect(chips()[0].name).toBe('de(BREW_FLOW_WEIGHT)');
  });

  it('shows the pressure chip of an espresso from the start, before the first drawing', () => {
    state.setPressureDevice(new FakePressure());
    component = graphOn(hand).componentInstance;

    expect(keys()).toEqual(['pressure']);
  });
});
