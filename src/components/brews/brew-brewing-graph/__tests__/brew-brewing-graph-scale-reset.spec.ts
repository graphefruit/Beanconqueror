import { EventEmitter } from '@angular/core';

import { Subject } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

interface MockScale {
  timerEvent?: EventEmitter<{ command: SCALE_TIMER_COMMAND; data?: unknown }>;
  tareEvent?: EventEmitter<void>;
  tare: jasmine.Spy;
  setTimer: jasmine.Spy;
}

describe('BrewBrewingGraphComponent scale timer stop and reset (#1189)', () => {
  function createGraphStub(overrides: {
    scale: MockScale;
    isTimerRunning: () => boolean;
    pauseTimer: jasmine.Spy;
  }) {
    const graph = Object.create(
      BrewBrewingGraphComponent.prototype,
    ) as BrewBrewingGraphComponent;

    const settings = new Settings();
    settings.bluetooth_command_delay = 0;

    Object.assign(graph as any, {
      settings,
      data: new Brew(),
      isEdit: false,
      baristamode: false,
      bleManager: {
        getScale: () => overrides.scale,
        getPressureDevice: () => null,
        getTemperatureDevice: () => null,
      },
      uiAlert: {
        showLoadingSpinner: jasmine
          .createSpy('showLoadingSpinner')
          .and.resolveTo(),
        hideLoadingSpinner: jasmine
          .createSpy('hideLoadingSpinner')
          .and.resolveTo(),
        showConfirm: jasmine.createSpy('showConfirm').and.resolveTo('NO'),
      },
      brewComponent: {
        timer: {
          isTimerRunning: overrides.isTimerRunning,
          pauseTimer: overrides.pauseTimer,
          startTimer: jasmine.createSpy('startTimer'),
          reset: jasmine.createSpy('reset'),
        },
        brewBrewingPreparationDeviceEl: {
          preparationDeviceConnected: () => false,
        },
      },
      smartScaleConnected: () => true,
      checkChanges: jasmine.createSpy('checkChanges'),
      initializeFlowChart: jasmine.createSpy('initializeFlowChart'),
      deattachToWeightChange: jasmine.createSpy('deattachToWeightChange'),
      deattachToFlowChange: jasmine.createSpy('deattachToFlowChange'),
      deattachToTextToSpeedChange: jasmine.createSpy(
        'deattachToTextToSpeedChange',
      ),
      deattachToScaleEvents: jasmine.createSpy('deattachToScaleEvents'),
      attachToFlowChange: jasmine.createSpy('attachToFlowChange'),
    });

    return graph;
  }

  it('ignores SCALE_TIMER_COMMAND.STOP from scale when timer is already stopped (e.g. during reset)', async () => {
    const timerEvent = new EventEmitter<{
      command: SCALE_TIMER_COMMAND;
      data?: any;
    }>();
    const tareEvent = new EventEmitter<void>();
    let running = false;
    const pauseTimer = jasmine.createSpy('pauseTimer');

    const scale = {
      timerEvent,
      tareEvent,
      tare: jasmine.createSpy('tare'),
      setTimer: jasmine.createSpy('setTimer'),
    };

    const graph = createGraphStub({
      scale,
      isTimerRunning: () => running,
      pauseTimer,
    });

    await (graph as any).__connectSmartScale(false);

    // Scale echoes STOP while app timer is not running (e.g. after pressing reset)
    timerEvent.emit({ command: SCALE_TIMER_COMMAND.STOP });
    expect(pauseTimer).not.toHaveBeenCalled();

    // When timer IS running, a STOP event from the scale still pauses it
    running = true;
    timerEvent.emit({ command: SCALE_TIMER_COMMAND.STOP });
    expect(pauseTimer).toHaveBeenCalledTimes(1);
  });

  it('detaches weight and flow subscriptions before sending tare/stop/reset commands in timerReset', async () => {
    const callOrder: string[] = [];
    const flowSub = new Subject<void>();

    const scale = {
      tare: jasmine.createSpy('tare').and.callFake(() => {
        callOrder.push('scale.tare');
      }),
      setTimer: jasmine
        .createSpy('setTimer')
        .and.callFake((cmd: SCALE_TIMER_COMMAND) => {
          callOrder.push(`scale.setTimer:${cmd}`);
        }),
    };

    const graph = createGraphStub({
      scale,
      isTimerRunning: () => false,
      pauseTimer: jasmine.createSpy('pauseTimer'),
    });

    (graph as any).deattachToWeightChange = jasmine
      .createSpy('deattachToWeightChange')
      .and.callFake(() => callOrder.push('deattachToWeightChange'));
    (graph as any).deattachToFlowChange = jasmine
      .createSpy('deattachToFlowChange')
      .and.callFake(() => callOrder.push('deattachToFlowChange'));
    (graph as any).deattachToTextToSpeedChange = jasmine
      .createSpy('deattachToTextToSpeedChange')
      .and.callFake(() => callOrder.push('deattachToTextToSpeedChange'));
    (graph as any).attachToFlowChange = jasmine
      .createSpy('attachToFlowChange')
      .and.callFake(() => callOrder.push('attachToFlowChange'));

    await graph.timerReset(undefined);
    flowSub.complete();

    const tareIdx = callOrder.indexOf('scale.tare');
    expect(tareIdx).toBeGreaterThan(-1);
    expect(callOrder.indexOf('deattachToWeightChange')).toBeLessThan(tareIdx);
    expect(callOrder.indexOf('deattachToFlowChange')).toBeLessThan(tareIdx);
    expect(callOrder.indexOf('deattachToTextToSpeedChange')).toBeLessThan(
      tareIdx,
    );
    expect(callOrder.indexOf('attachToFlowChange')).toBeGreaterThan(
      callOrder.indexOf(`scale.setTimer:${SCALE_TIMER_COMMAND.RESET}`),
    );
  });
});
