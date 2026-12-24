import { signal } from '@angular/core';

import { linkScale } from '../../../../brew-session/__tests__/linked-scale';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { DEVICE_SILENCE_MS } from '../../../../brew-session/rules/deviceSilenceHint';
import { ScaleType } from '../../../../classes/devices';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { sourcesWith } from './sources-with';

/** That of a pressure sensor is in the specs of SensorLinks and of whole brews. */
describe('BrewBrewingGraphComponent hint on a silent scale', () => {
  let component: BrewBrewingGraphComponent;
  let scale: RecordedScale;
  let link: ReturnType<typeof linkScale>;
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
        platform: { platforms: () => ['android'] },
        translate: { instant: (_key: string) => `text of ${_key}` },
        announcer: { announce },
        uiLog: { warn },
        scaleSilenceHint: signal<string | null>(null),
        readingPath: { take: () => undefined },
        ...sourcesWith(() => ({ scale: true })),
      },
    );
    spyOn(component, 'setActualSmartInformation').and.stub();
    connect(ScaleType.LUNAR);
  });

  afterEach(() => uninstallFakeClock());

  const hint = () => component['scaleSilenceHint']();

  it('shows and says the hint when the scale sends nothing', async () => {
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(hint()).toBe('DEVICE_SILENCE_HINT.SCALE');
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

    expect(hint()).toBe('DEVICE_SILENCE_HINT.SCALE_ON_CHANGE');
  });

  it('asks so also when the Futula is gone by then and the app has not noticed', async () => {
    connect(ScaleType.FUTULA);
    component.attachToFlowChange();
    link.goUnnoticed();
    await advance(DEVICE_SILENCE_MS);

    expect(hint()).toBe('DEVICE_SILENCE_HINT.SCALE_ON_CHANGE');
  });

  it('stays quiet when the scale sends a value', async () => {
    component.attachToFlowChange();
    scale.report();
    await advance(DEVICE_SILENCE_MS);

    expect(hint()).toBeNull();
    expect(announce).not.toHaveBeenCalled();
  });

  it('removes the hint silently with the first value', async () => {
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);
    scale.report();

    expect(hint()).toBeNull();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('says nothing after leaving the page within the wait', async () => {
    component.attachToFlowChange();
    component.deattachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(hint()).toBeNull();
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

    expect(hint()).toBeNull();
  });

  it('does not interrupt a running brew', async () => {
    timerRunning = true;
    component.attachToFlowChange();
    await advance(DEVICE_SILENCE_MS);

    expect(hint()).toBeNull();
    expect(announce).not.toHaveBeenCalled();
  });
});
