import { Subject } from 'rxjs';

import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import {
  BrewBrewingGraphComponent,
  SCALE_BUTTON,
} from '../brew-brewing-graph.component';

/**
 * When the graph tares the scale: once when the brew opens, never when the
 * scale reconnects during a brew, and before the start, where it waits until
 * the scale reports the tared weight.
 */
describe('BrewBrewingGraphComponent taring the scale', () => {
  let component: BrewBrewingGraphComponent;
  let timerRunning: boolean;
  let settings: Record<string, unknown>;
  let scale: {
    timerEvent: Subject<unknown>;
    tareEvent: Subject<void>;
    flowChange: Subject<{ actual: number }>;
    supportsTaring: boolean;
    getWeight: jasmine.Spy;
    tare: jasmine.Spy;
    setTimer: jasmine.Spy;
  };
  let attachWeights: jasmine.Spy;

  beforeEach(() => {
    installFakeClock();
    timerRunning = false;
    settings = {
      bluetooth_command_delay: 0,
      bluetooth_scale_tare_on_brew: true,
      bluetooth_scale_tare_on_start_timer: true,
    };
    scale = {
      timerEvent: new Subject(),
      tareEvent: new Subject(),
      flowChange: new Subject(),
      supportsTaring: true,
      getWeight: jasmine.createSpy('getWeight').and.returnValue(18),
      tare: jasmine.createSpy('tare'),
      setTimer: jasmine.createSpy('setTimer'),
    };
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        settings,
        bleManager: { getScale: () => scale },
        data: {
          getPreparation: () => ({
            style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
          }),
        },
        uiHelper: Object.create(UIHelper.prototype),
        uiAlert: jasmine.createSpyObj('UIAlert', {
          showLoadingSpinner: Promise.resolve(),
          hideLoadingSpinner: Promise.resolve(),
        }),
        changeDetectorRef: { markForCheck: () => undefined },
        brewComponent: {
          timer: { isTimerRunning: () => timerRunning },
          checkChanges: () => undefined,
        },
      },
    );
    spyOn(component, 'smartScaleConnected').and.returnValue(true);
    for (const method of [
      'deattachToWeightChange',
      'deattachToScaleEvents',
      'attachToFlowChange',
      'attachToTextToSpeechChange',
    ] as const) {
      spyOn(component, method).and.stub();
    }
    attachWeights = spyOn(component, 'attachToScaleWeightChange').and.stub();
  });

  afterEach(() => {
    component.deattachToScaleStartTareListening();
    uninstallFakeClock();
  });

  describe('when the scale connects', () => {
    const connect = async (firstStart: boolean) => {
      const connecting = component['__connectSmartScale'](firstStart);
      await advance();
      await connecting;
    };

    it('tares it once the brew opens', async () => {
      await connect(true);

      expect(scale.tare).toHaveBeenCalledTimes(1);
    });

    it('leaves it alone when taring on a new brew is turned off', async () => {
      settings.bluetooth_scale_tare_on_brew = false;

      await connect(true);

      expect(scale.tare).not.toHaveBeenCalled();
    });

    it('does not tare it when it reconnects during the brew, and records its weights again', async () => {
      timerRunning = true;

      await connect(false);

      expect(scale.tare).not.toHaveBeenCalled();
      expect(attachWeights).toHaveBeenCalledTimes(1);
    });

    it('records no weights of a reconnected scale while the timer stands', async () => {
      await connect(false);

      expect(attachWeights).not.toHaveBeenCalled();
    });

    it('records no weights when the brew opens, even with a running timer', async () => {
      timerRunning = true;

      await connect(true);

      expect(attachWeights).not.toHaveBeenCalled();
    });
  });

  describe('before the start', () => {
    let started: boolean;

    const start = (event?: string) => {
      started = false;
      void component.timerStartPressed(event).then(() => (started = true));
      return advance();
    };
    const weigh = async (...weights: number[]) => {
      for (const actual of weights) {
        scale.flowChange.next({ actual });
      }
      await advance();
    };

    it('tares a loaded scale and waits for three readings of 0 g or less', async () => {
      await start();
      expect(scale.tare).toHaveBeenCalledTimes(1);

      await weigh(0.2, 0, -0.1);
      expect(started).toBeFalse();

      await weigh(0);
      expect(started).toBeTrue();
      await advance(3000);
    });

    it('tares a scale standing below 0 g', async () => {
      scale.getWeight.and.returnValue(-2);

      await start();
      expect(scale.tare).toHaveBeenCalledTimes(1);

      await weigh(0, 0, 0);
      expect(started).toBeTrue();
      await advance(3000);
    });

    it('stops waiting after 21 readings', async () => {
      await start();

      await weigh(...Array.from({ length: 20 }, () => 5));
      expect(started).toBeFalse();

      await weigh(5);
      expect(started).toBeTrue();
      await advance(3000);
    });

    it('stops waiting after 3 seconds without a reading', async () => {
      await start();

      await advance(2999);
      expect(started).toBeFalse();

      await advance(1);
      expect(started).toBeTrue();
    });

    it('does not tare a scale standing at 0 g', async () => {
      scale.getWeight.and.returnValue(0);

      await start();

      expect(scale.tare).not.toHaveBeenCalled();
      expect(started).toBeTrue();
    });

    it('does not tare when the start came from a device', async () => {
      for (const event of [
        'AUTO_LISTEN_SCALE',
        'AUTO_START_PRESSURE',
        'AUTO_START_TEMPERATURE',
        SCALE_BUTTON,
      ]) {
        await start(event);
      }

      expect(scale.tare).not.toHaveBeenCalled();
    });
  });

  describe('when a temperature starts the brew', () => {
    beforeEach(() => spyOn(component, 'autoStart' as never).and.resolveTo());

    const startOnTemperature = async () => {
      const starting = component['startOnTemperature']();
      await advance();
      await starting;
    };

    it('tares a loaded scale', async () => {
      await startOnTemperature();

      expect(scale.tare).toHaveBeenCalledTimes(1);
    });

    it('tares a scale standing below 0 g', async () => {
      scale.getWeight.and.returnValue(-1.5);

      await startOnTemperature();

      expect(scale.tare).toHaveBeenCalledTimes(1);
    });

    it('does not tare a scale standing at 0 g', async () => {
      scale.getWeight.and.returnValue(0);

      await startOnTemperature();

      expect(scale.tare).not.toHaveBeenCalled();
    });
  });
});
