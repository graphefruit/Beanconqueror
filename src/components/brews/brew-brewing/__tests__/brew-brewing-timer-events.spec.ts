import { signal } from '@angular/core';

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
  let scaleRecording: ReturnType<typeof signal<boolean>>;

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
    scaleRecording = signal(false);
    const { run } = new SessionByHand();
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      session: () => run,
      timer,
      brewBrewingGraphEl: graph,
      settings: {
        haptic_feedback_active: false,
        haptic_feedback_brew_started: false,
      },
      hapticService: { vibrate },
      uiHelper: { openExternalWebpage },
      scaleRecording,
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

  it('has a recording of the scale once the brew starts or waits for its machine', () => {
    hear({ kind: 'waiting', for: 'scale' });
    expect(scaleRecording()).toBeFalse();
    hear({ kind: 'waiting', for: 'machine' });
    expect(scaleRecording()).toBeTrue();

    scaleRecording.set(false);
    hear(STARTED);
    expect(scaleRecording()).toBeTrue();
    expect(vibrate).not.toHaveBeenCalled();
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
    expect(showMessage.calls.allArgs().map(([text]: [string]) => text)).toEqual(
      [
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
      ],
    );
  });

  it('hands ignoring the weight of the scale on to the graph', () => {
    component.ignoreWeightClicked();
    component.unignoreWeightClicked();

    expect(graph.ignoreWeightClicked).toHaveBeenCalledTimes(1);
    expect(graph.unignoreWeightClicked).toHaveBeenCalledTimes(1);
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
