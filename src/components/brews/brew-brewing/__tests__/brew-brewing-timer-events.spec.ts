import { Subscription } from 'rxjs';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type { BrewEvent } from '../../../../brew-session/brew-session';
import { BrewBrewingComponent } from '../brew-brewing.component';

/** The form hands the timer's events on to the graph and the device. */
describe('BrewBrewingComponent timer events', () => {
  let component: BrewBrewingComponent;
  let timer: jasmine.SpyObj<{
    getSeconds: () => number;
    isTimerRunning: () => boolean;
  }>;
  let graph: jasmine.SpyObj<{
    ignoreWeightClicked: () => void;
    unignoreWeightClicked: () => void;
  }>;
  let showMessage: jasmine.Spy;
  let vibrate: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;
  let session: SessionByHand['run'];
  let happened: readonly string[];

  beforeEach(() => {
    timer = jasmine.createSpyObj('BrewTimerComponent', [
      'getSeconds',
      'isTimerRunning',
    ]);
    timer.getSeconds.and.returnValue(27);
    timer.isTimerRunning.and.returnValue(false);
    graph = jasmine.createSpyObj('BrewBrewingGraphComponent', [
      'ignoreWeightClicked',
      'unignoreWeightClicked',
    ]);
    showMessage = jasmine.createSpy('showMessage');
    vibrate = jasmine.createSpy('vibrate');
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    ({ run: session, happened } = new SessionByHand());
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      session: () => session,
      timer,
      brewBrewingGraphEl: graph,
      settings: {
        haptic_feedback_active: false,
        haptic_feedback_brew_started: false,
      },
      hapticService: { vibrate },
      uiHelper: { openExternalWebpage },
      takeMeasured: () => undefined,
      checkChanges: () => undefined,
      uiAlert: { showMessage },
    }) as BrewBrewingComponent;
  });

  const hear = (event: BrewEvent) =>
    (component as unknown as { brewTells(event: BrewEvent): void }).brewTells(
      event,
    );
  const STARTED: BrewEvent = { kind: 'started', by: 'button' };

  describe('asked for a reset at the scale', () => {
    let reset: jasmine.Spy;
    let answer: 'YES' | 'NO';

    beforeEach(() => {
      reset = spyOn(session, 'reset').and.resolveTo();
      answer = 'YES';
      Object.assign(component, {
        uiAlert: { showConfirm: () => Promise.resolve(answer) },
        changeDetectorRef: { markForCheck: () => undefined },
      });
    });

    const ask = async () => {
      hear({ kind: 'resetAtScale' });
      await Promise.resolve();
    };

    it('throws the brew away with a yes alone', async () => {
      answer = 'NO';
      await ask();
      expect(reset).not.toHaveBeenCalled();
      answer = 'YES';
      await ask();
      expect(reset).toHaveBeenCalledTimes(1);
    });

    it('logs one that fails', async () => {
      reset.and.rejectWith(new Error('no scale'));
      await ask();
      await Promise.resolve();
      expect(happened).toEqual(['Brew - Reset failed']);
    });

    it('does nothing in a form that does not show the time', async () => {
      component.timer = undefined;
      await ask();
      expect(reset).not.toHaveBeenCalled();
    });
  });

  it('vibrates at the start when haptic feedback for it is on, but not yet in the wait nor in the barista mode', () => {
    component.settings.haptic_feedback_active = true;
    component.settings.haptic_feedback_brew_started = true;

    hear({ kind: 'waiting', for: 'machine' });
    expect(vibrate).not.toHaveBeenCalled();
    hear(STARTED);
    expect(vibrate).toHaveBeenCalledTimes(1);

    component.baristamode = true;
    hear(STARTED);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('says why a start is refused', () => {
    hear({ kind: 'startRefused', why: 'lockedByDevice' });
    hear({ kind: 'startRefused', why: 'lockedByMachine' });
    expect(showMessage.calls.allArgs().map(([text]) => text as string)).toEqual(
      [
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
      ],
    );
  });

  it('vibrates once the app has tared the scale, and forgets what it has weighed of the beans', () => {
    Object.assign(component, { beanScaleHint: 'from 9 g on' });
    hear({ kind: 'tared', by: 'app' });
    expect(vibrate).not.toHaveBeenCalled();
    expect(component['beanScaleHint']).toBeUndefined();

    component.settings.haptic_feedback_active = true;
    component.settings.haptic_feedback_tare = true;
    hear({ kind: 'tared', by: 'app' });
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('reads the time from the timer, and none without it', () => {
    expect(component.getTime()).toBe(27);

    component.timer = undefined;

    expect(component.getTime()).toBe(0);
  });

  it('opens a given link and nothing without one', () => {
    component.openURL('https://example.org');
    component.openURL('');

    expect(openExternalWebpage).toHaveBeenCalledOnceWith('https://example.org');
  });

  it('stops listening to the refractometer', () => {
    const subscription = new Subscription();
    Object.assign(component, { refractometerDeviceSubscription: subscription });

    component.deattachToRefractometerChange();

    expect(subscription.closed).toBeTrue();
  });
  // The web build has no device, but keeps the read button to show it.
  it('counts the refractometer as connected in the web build, in the app only when one is there', () => {
    let capacitor = false;
    let device: object | null = null;
    Object.assign(component, {
      platform: { is: () => capacitor },
      bleManager: { getRefractometerDevice: () => device },
    });

    expect(component.refractometerConnected()).toBeTrue();
    capacitor = true;
    expect(component.refractometerConnected()).toBeFalse();
    device = {};
    expect(component.refractometerConnected()).toBeTrue();
  });
});
