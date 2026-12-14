import { signal } from '@angular/core';

import { Subscription } from 'rxjs';

import { BrewBrewingComponent } from '../brew-brewing.component';

/** The form hands the timer's events on to the graph and the device. */
describe('BrewBrewingComponent timer events', () => {
  let component: BrewBrewingComponent;
  let running: boolean;
  let timer: jasmine.SpyObj<{
    isTimerRunning: () => boolean;
    getSeconds: () => number;
    resumeTimer: () => void;
  }>;
  let graph: jasmine.SpyObj<{
    timerStarted: (_event: unknown) => void;
    timerResumed: (_event: unknown) => Promise<void>;
    startListeningToScaleChange: (_event: unknown) => void;
    ignoreWeightClicked: () => void;
    unignoreWeightClicked: () => void;
  }>;
  let vibrate: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;
  let scaleRecording: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    running = false;
    timer = jasmine.createSpyObj('BrewTimerComponent', [
      'isTimerRunning',
      'getSeconds',
      'resumeTimer',
    ]);
    timer.isTimerRunning.and.callFake(() => running);
    timer.getSeconds.and.returnValue(27);
    graph = jasmine.createSpyObj('BrewBrewingGraphComponent', [
      'timerStarted',
      'timerResumed',
      'startListeningToScaleChange',
      'ignoreWeightClicked',
      'unignoreWeightClicked',
    ]);
    graph.timerResumed.and.resolveTo();
    vibrate = jasmine.createSpy('vibrate');
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    scaleRecording = signal(false);
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      timer,
      brewBrewingGraphEl: graph,
      settings: {
        haptic_feedback_active: false,
        haptic_feedback_brew_started: false,
      },
      hapticService: { vibrate },
      uiHelper: { openExternalWebpage },
      scaleRecording,
    }) as BrewBrewingComponent;
  });

  it('starts the graph recording when the timer starts', async () => {
    await component.timerStarted('click');

    expect(graph.timerStarted).toHaveBeenCalledOnceWith('click');
    expect(scaleRecording()).toBeTrue();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('vibrates at the start when haptic feedback for it is on', async () => {
    component.settings.haptic_feedback_active = true;
    component.settings.haptic_feedback_brew_started = true;

    await component.timerStarted('click');

    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  // Weight, pressure and temperature thresholds may each start the brew.
  it('ignores a second start while the timer already runs', async () => {
    running = true;

    await component.timerStarted('AUTO_START_PRESSURE');

    expect(graph.timerStarted).not.toHaveBeenCalled();
    expect(scaleRecording()).toBeFalse();
  });

  it('resumes the graph before the timer', async () => {
    await component.timerResumedPressed('click');

    expect(graph.timerResumed).toHaveBeenCalledOnceWith('click');
    expect(graph.timerResumed).toHaveBeenCalledBefore(timer.resumeTimer);
    expect(timer.resumeTimer).toHaveBeenCalledTimes(1);
  });

  it('hands listening to the scale and ignoring its weight on to the graph', async () => {
    await component.startListeningToScaleChange('scale');
    component.ignoreWeightClicked();
    component.unignoreWeightClicked();

    expect(graph.startListeningToScaleChange).toHaveBeenCalledOnceWith('scale');
    expect(graph.ignoreWeightClicked).toHaveBeenCalledTimes(1);
    expect(graph.unignoreWeightClicked).toHaveBeenCalledTimes(1);
  });

  it('reads the time from the timer, and none without it', () => {
    expect(component.getTime()).toBe(27);

    component.timer = undefined;

    expect(component.getTime()).toBe(0);
  });

  it('shows a value of a range with at most two decimals', () => {
    expect(component.pinFormatter('12.3456')).toBe('12.35');
    expect(component.pinFormatter(7)).toBe('7');
    expect(component.pinFormatter('abc')).toBe('0');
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
