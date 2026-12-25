import {
  DELAY,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { formOf } from './form-of';
import { graphOn } from './graph-on';

/**
 * The first weight on the scale starts the brew. The readings arrive outside
 * Angular's zone; the start must not need the zone, and the form is marked to be
 * checked once the start is done. The start by a sensor is in the specs of whole
 * brews.
 */
describe('BrewBrewingGraphComponent automatic start', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let timerStartPressed: jasmine.Spy;
  let markForCheck: jasmine.Spy;
  let uiLog: jasmine.SpyObj<{ error: (...args: unknown[]) => void }>;
  let scale: SayingScale;

  beforeEach(() => {
    scale = new SayingScale();
    hand = new SessionByHand({
      settings: {
        bluetooth_command_delay: DELAY,
        bluetooth_scale_listening_threshold_active: true,
        bluetooth_scale_listening_threshold_start: 1,
        bluetooth_scale_tare_on_start_timer: true,
      },
    });
    hand.connect(scale);

    timerStartPressed = jasmine
      .createSpy('timerStartPressed')
      .and.resolveTo(undefined);
    markForCheck = jasmine.createSpy('markForCheck');
    uiLog = jasmine.createSpyObj('UILog', ['error']);

    // No NgZone: the start runs without it.
    component = graphOn(hand, {
      data: {},
      bleManager: { getScale: () => scale },
      brewComponent: {
        timerStartPressed,
        timer: { resetWithoutEmit: () => Promise.resolve() },
      },
      uiAlert: jasmine.createSpyObj('UIAlert', {
        showLoadingSpinner: Promise.resolve(),
        hideLoadingSpinner: Promise.resolve(),
      }),
      uiToast: jasmine.createSpyObj('UIToast', ['showInfoToast']),
      uiLog,
      changeDetectorRef: { markForCheck },
      resetRecording: () => Promise.resolve(),
    });
  });

  afterEach(() => hand.run.dispose());

  const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
  /** The scale has had its time for a command by then. */
  const afterCommand = () => settle(2 * DELAY);

  it('starts once when the scale reaches the threshold', async () => {
    await component.startListeningToScaleChange(undefined);
    scale.weigh(0.4);
    expect(timerStartPressed).not.toHaveBeenCalled();

    scale.weigh(1.2, 2);
    await settle();

    expect(timerStartPressed).toHaveBeenCalledOnceWith('scaleWeight');
    expect(markForCheck).toHaveBeenCalled();
  });

  it('clears the bloom time and the first drip of an edited brew with the wait, which records it anew', async () => {
    const times = { coffee_blooming_time: 8, coffee_first_drip_time: 6 };
    for (const isEdit of [false, true]) {
      Object.assign(component, {
        isEdit,
        brewComponent: formOf(component.data, component.brewComponent),
      });
      Object.assign(component.data, times);

      await component.startListeningToScaleChange(undefined);

      const { coffee_blooming_time, coffee_first_drip_time } = component.data;
      expect({ coffee_blooming_time, coffee_first_drip_time })
        .withContext(isEdit ? 'edited' : 'new')
        .toEqual(
          isEdit
            ? { coffee_blooming_time: 0, coffee_first_drip_time: 0 }
            : times,
        );
    }
  });

  it('marks the form only once the start is done', async () => {
    let finish: () => void = () => undefined;
    timerStartPressed.and.returnValue(
      new Promise<void>((resolve) => (finish = resolve)),
    );
    await component.startListeningToScaleChange(undefined);
    markForCheck.calls.reset();

    scale.weigh(5);
    await settle();
    expect(markForCheck).not.toHaveBeenCalled();

    finish();
    await settle();
    expect(markForCheck).toHaveBeenCalledTimes(1);
  });

  it('says after the tare for a tap that there is no brew when it is left while the message about it goes', async () => {
    Object.assign(component, {
      uiAlert: {
        showLoadingSpinner: () => Promise.resolve(),
        hideLoadingSpinner: () => {
          component.destroy();
          hand.run.dispose();
          return Promise.resolve();
        },
      },
    });
    Object.assign(component.brewComponent, { checkChanges: () => undefined });
    scale.weigh(250);

    const open = component.timerStartPressed('button');
    await afterCommand();
    scale.weigh(0, 0, 0);

    expect(await open).toBeFalse();
  });

  it('logs a start that failed and still marks the form', async () => {
    timerStartPressed.and.rejectWith(new Error('no timer'));

    await component.startListeningToScaleChange(undefined);
    markForCheck.calls.reset();
    scale.weigh(5);
    await settle();

    expect(uiLog.error).toHaveBeenCalledWith(
      'Brew - Automatic start failed',
      jasmine.any(Error),
    );
    expect(markForCheck).toHaveBeenCalled();
  });
});
