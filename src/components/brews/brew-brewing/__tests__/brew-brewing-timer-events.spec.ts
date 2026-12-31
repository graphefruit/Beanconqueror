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
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    ({ run: session, happened } = new SessionByHand());
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      session: () => session,
      timer,
      brewBrewingGraphEl: graph,
      settings: {},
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

  it('forgets what the scale has weighed of the beans once the app has tared it', () => {
    Object.assign(component, { beanScaleHint: 'from 9 g on' });
    hear({ kind: 'tared', by: 'app' });
    expect(component['beanScaleHint']).toBeUndefined();
  });

  it('has the graph begin anew once all is through that a shot of the machine has set off', () => {
    const updateChart = jasmine.createSpy('updateChart');
    Object.assign(component, {
      graph: () => ({ updateChart }),
      rearmFirstDrip: () => undefined,
      countAnew: () => undefined,
    });
    session.progress.pass(() => {
      hear({ kind: 'started', by: 'machine', waitedFor: 'machine' });
      expect(updateChart).not.toHaveBeenCalled();
    });
    expect(updateChart).toHaveBeenCalledTimes(1);
  });

  it('forgets the shown weight with the silence of the scale alone, where the brew lacks its weight', () => {
    const forgetWeight = jasmine.createSpy('forgetWeight');
    Object.assign(component, { graph: () => ({ forgetWeight }) });
    let leavesGap = false;
    Object.assign(session.parts.scaleLink, { leavesGap: () => leavesGap });
    const isSilent = (device: 'scale' | 'pressure') =>
      hear({ kind: 'silent', device, name: '', hint: '' });

    isSilent('scale');
    leavesGap = true;
    isSilent('pressure');
    expect(forgetWeight).not.toHaveBeenCalled();
    isSilent('scale');
    expect(forgetWeight).toHaveBeenCalledTimes(1);
  });

  it('takes a message off the app only once it has come, or it would stay for ever', async () => {
    let comes: () => void;
    const uiAlert = {
      showLoadingSpinner: () => new Promise<void>((shown) => (comes = shown)),
      hideLoadingSpinner: jasmine.createSpy('hideLoadingSpinner'),
    };
    Object.assign(component, { uiAlert });
    component['coverUntilShot'](undefined);
    component['coverUntilShot']('soon');
    component['coverUntilShot'](undefined);
    await Promise.resolve();
    expect(uiAlert.hideLoadingSpinner).not.toHaveBeenCalled();

    comes();
    await Promise.resolve();
    await Promise.resolve();
    expect(uiAlert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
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
