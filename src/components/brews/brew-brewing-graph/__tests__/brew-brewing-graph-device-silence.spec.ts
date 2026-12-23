import { signal } from '@angular/core';

import { linkScale } from '../../../../brew-session/__tests__/linked-scale';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { DEVICE_SILENCE_MS } from '../../../../brew-session/rules/deviceSilenceHint';
import { ScaleType } from '../../../../classes/devices';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { FakePressure } from '../../../../stores/devices/__tests__/fake-devices';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkSensorsOf } from './link-sensors-of';

describe('BrewBrewingGraphComponent hint on a silent device', () => {
  let component: BrewBrewingGraphComponent;
  let scale: RecordedScale;
  let link: ReturnType<typeof linkScale>;
  let sensor: FakePressure;
  let timerRunning: boolean;
  let announce: jasmine.Spy;
  let warn: jasmine.Spy;

  const connect = (type: ScaleType) => {
    scale = new RecordedScale('LUNAR-123', { type });
    link = linkScale(scale);
    Object.assign(component, { scaleLink: link.link });
  };

  beforeEach(() => {
    installFakeClock();
    sensor = new FakePressure();
    timerRunning = false;
    announce = jasmine.createSpy('announce');
    warn = jasmine.createSpy('warn');
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        bleManager: { getScale: () => scale },
        data: {
          getPreparation: () => ({
            style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
          }),
        },
        brewComponent: {
          timer: { isTimerRunning: () => timerRunning },
        },
        settings: {
          pressure_threshold_active: true,
          pressure_threshold_bar: 0.5,
        },
        platform: { platforms: () => ['android'] },
        translate: { instant: (_key: string) => `text of ${_key}` },
        announcer: { announce },
        uiLog: { warn },
        scaleSilenceHint: signal<string | null>(null),
      },
    );
    linkSensorsOf(component).setPressureDevice(sensor);
    spyOn(component, 'setActualSmartInformation').and.stub();
    connect(ScaleType.LUNAR);
  });

  afterEach(() => uninstallFakeClock());

  const hints = () => [
    component['scaleSilenceHint'](),
    component['sensorLinks'].silenceHint(),
  ];

  it('shows and says the hint when the scale sends nothing', async () => {
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()).toEqual(['DEVICE_SILENCE_HINT.SCALE', null]);
    expect(announce).toHaveBeenCalledOnceWith(
      'text of DEVICE_SILENCE_HINT.SCALE',
      'polite',
      'device-silence-scale',
    );
    expect(warn.calls.mostRecent().args[0]).toContain('LUNAR-123');
  });

  it('asks to load a Futula scale', async () => {
    connect(ScaleType.FUTULA);
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()[0]).toBe('DEVICE_SILENCE_HINT.SCALE_ON_CHANGE');
  });

  it('asks so also when the Futula is gone by then and the app has not noticed', async () => {
    connect(ScaleType.FUTULA);
    component.attachToFlowChange();
    link.goUnnoticed();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()[0]).toBe('DEVICE_SILENCE_HINT.SCALE_ON_CHANGE');
  });

  it('stays quiet when the scale sends a value', async () => {
    component.attachToFlowChange();
    scale.report();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()).toEqual([null, null]);
    expect(announce).not.toHaveBeenCalled();
  });

  it('removes the hint silently with the first value', async () => {
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);
    scale.report();

    expect(hints()[0]).toBeNull();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('says nothing after leaving the page within the wait', async () => {
    component.attachToFlowChange();
    component.deattachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()).toEqual([null, null]);
    expect(announce).not.toHaveBeenCalled();
  });

  it('waits once although it is attached again', async () => {
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS - 1000);
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('removes the hint when the scale disconnects', async () => {
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);
    component.deattachToFlowChange();

    expect(hints()[0]).toBeNull();
  });

  it('does not interrupt a running brew', async () => {
    timerRunning = true;
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()).toEqual([null, null]);
    expect(announce).not.toHaveBeenCalled();
  });

  it('shows the hint when the pressure sensor sends nothing', async () => {
    component['sensorLinks'].open();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()).toEqual([null, 'DEVICE_SILENCE_HINT.PRESSURE']);
    expect(announce).toHaveBeenCalledOnceWith(
      'text of DEVICE_SILENCE_HINT.PRESSURE',
      'polite',
      'device-silence-pressure',
    );
    expect(warn.calls.mostRecent().args[0]).toContain(sensor.device_name);

    sensor.pressureChange.emit({ actual: 0, old: 0, date: new Date() });
    expect(hints()[1]).toBeNull();
    component['sensorLinks'].dispose();
  });

  it('does not watch the pressure sensor outside espresso', async () => {
    component.data = {
      getPreparation: () => ({ style_type: PREPARATION_STYLE_TYPE.POUR_OVER }),
    } as never;
    component['sensorLinks'].open();
    await advance(DEVICE_SILENCE_MS);

    expect(hints()).toEqual([null, null]);
  });
});
