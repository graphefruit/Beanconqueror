import { provideZonelessChangeDetection } from '@angular/core';
import { outputToObservable } from '@angular/core/rxjs-interop';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { defineCustomElement as defineInput } from '@ionic/core/components/ion-input.js';

import { Device, type DeviceInfo } from '@capacitor/device';
import { DeviceWeb } from '@capacitor/device/dist/esm/web';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { merge, Subject } from 'rxjs';

import en from '../../../assets/i18n/en.json';
import { SessionClock } from '../../../brew-session/session-clock';
import { Settings } from '../../../classes/settings/settings';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { brewBarButtons } from '../../../stores/brews/brew-bar-rules';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
  useRunningClock,
} from '../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../test-utils/frames-at-once';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import {
  recordTicks,
  timeDialog,
  type RecordedTick,
} from '../../../test-utils/timer-testing';
import { BrewTimerComponent, type TimedSession } from '../brew-timer.component';

/**
 * What the bar "Brewing" offers for the state of the timer, which starts,
 * stops and marks it now (`brewBarButtons`).
 */
function offers(timer: BrewTimerComponent): string[] {
  const status = timer.status();
  const autoStart = timer.listeningButtonVisible === true;
  const ignoreOffered =
    timer.settings.bluetooth_scale_ignore_weight_button_active;
  const { side, main } = brewBarButtons({
    started: status.started,
    running: status.running,
    hasTime: status.hasTime,
    listening: autoStart && !timer.showListeningButton,
    awaitsShot: false,
    scale: autoStart || ignoreOffered,
    canTare: false,
    waitsForScale: autoStart,
    ignoreOffered,
    bloom: timer.showBloomTimer,
    drip: timer.showDripTimer,
    rating: false,
    importOffered: false,
    imported: false,
  });
  return [...side, main];
}

/** Counts as the form lets it, which has made it and ends it. */
function clockOfForm(settings: Settings): SessionClock {
  return new SessionClock(() =>
    settings.brew_milliseconds
      ? { tickMs: 10, withMilliseconds: true }
      : { tickMs: 1000, withMilliseconds: false },
  );
}

/** What the form gives its timer of the brew session. */
const sessionWith = (clock: SessionClock): TimedSession => ({
  clock,
  progress: { pass: (work) => work() },
});

/**
 * The brew timer of the brew form, in the web build without a device: the
 * time field, start, pause, resume and reset, and the first drip mark of an
 * espresso method. Time is moved with the mock clock, which also moves Date.
 */
describe('BrewTimerComponent', () => {
  let fixture: ComponentFixture<BrewTimerComponent>;
  let element: HTMLElement;
  let settings: Settings;
  let clock: SessionClock;
  /** The time the user picks in the time dialog. */
  let picked: string;
  /** The app runs on an iPhone; the web build has neither capacitor nor iOS. */
  let ios: boolean;

  beforeAll(async () => {
    defineInput();
    // The first call loads the plugin; a timer opened meanwhile may hear of its
    // answer after the test does.
    await Device.getInfo();
  });

  beforeEach(() => {
    installFakeClock();
    runFramesAtOnce();
    settings = new Settings();
    clock = clockOfForm(settings);
    ios = false;
    TestBed.configureTestingModule({
      imports: [BrewTimerComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: timeDialog(() => picked) },
        {
          provide: Platform,
          useValue: { is: (name: string) => ios && name === 'ios' },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            attachOnEvent: () => new Subject<unknown>(),
            getScale: () => undefined,
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => {
    clock.dispose();
    element?.remove();
    uninstallFakeClock();
  });

  /** Opens the timer and lets the time field show its first value. */
  async function open(
    dripTimerVisible: boolean,
    initial: { seconds: number; milliseconds?: number } = undefined,
  ): Promise<void> {
    fixture = TestBed.createComponent(BrewTimerComponent);
    fixture.componentRef.setInput('session', sessionWith(clock));
    fixture.componentRef.setInput('label', 'Time');
    // As the form does once it has told the devices.
    const timer = fixture.componentInstance;
    timer.timerStartPressed.subscribe(() => timer.startTimer());
    timer.timerResumedPressed.subscribe(() => timer.resumeTimer());
    if (initial) {
      fixture.componentRef.setInput('initialSeconds', initial.seconds);
      fixture.componentRef.setInput(
        'initialMilliseconds',
        initial.milliseconds,
      );
    }
    fixture.componentRef.setInput('bloomTimerVisible', true);
    fixture.componentRef.setInput('dripTimerVisible', dripTimerVisible);
    element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element);
    fixture.detectChanges();
    await afterReset();
  }

  /** Moves the clock by `seconds` and renders what the timer shows then. */
  async function settle(seconds: number): Promise<void> {
    await advance(seconds * 1000);
    await nextFrame();
    fixture.detectChanges();
  }

  /** The time field is written half a second after a reset. */
  async function afterReset(): Promise<void> {
    await advance(600);
    await nextFrame();
    fixture.detectChanges();
  }

  /**
   * The time field is written in the next animation frame, which the mock
   * clock does not hold back.
   */
  function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  function shownTime(): string {
    return element.querySelector('input').value;
  }

  function buttons(): string[] {
    return offers(fixture.componentInstance);
  }

  /** Does what the button of the bar does. */
  function press(name: string): void {
    const timer = fixture.componentInstance;
    const actions: Record<string, () => void> = {
      start: () => timer.__startTimer(undefined),
      finish: () => timer.pauseTimer('button'),
      resume: () => timer.__resumeTimer(),
      reset: () => timer.reset(true),
      drip: () => timer.dripTime(),
    };
    expect(buttons()).withContext(name).toContain(name);
    actions[name]();
    fixture.detectChanges();
  }

  /** The form goes, and ends its clock with it. */
  function close(): void {
    fixture.destroy();
    clock.dispose();
  }

  /** Stops the ticks, which would run on forever. */
  async function stop(): Promise<void> {
    close();
    // Runs what is still pending, as flush() did; the mock clock drops the rest.
    await advance(1000);
  }

  /** The form listens to its clock as well as to the timer that shows it. */
  function heardByForm(): Parameters<typeof recordTicks>[0] {
    const timer = fixture.componentInstance;
    return {
      timerTicked: merge(clock.ticks$, outputToObservable(timer.clockChanged)),
      getSeconds: () => timer.getSeconds(),
      getMilliseconds: () => timer.getMilliseconds(),
    };
  }

  /** Sets a time in the time dialog. */
  async function pick(seconds: number): Promise<void> {
    picked = moment().startOf('day').add(seconds, 'seconds').toISOString();
    await fixture.componentInstance.showTimeOverlay(new MouseEvent('click'));
  }

  it('resets the time and offers a new start', async () => {
    await open(false);
    expect(shownTime()).toBe('0:00');
    // Nothing to reset before the first start.
    expect(buttons()).toEqual(['start']);

    press('start');
    await settle(12);
    press('finish');
    await settle(0);
    expect(shownTime()).toBe('0:12');
    expect(buttons()).toEqual(['reset', 'resume', 'save']);

    const resets = jasmine.createSpy('timerReset');
    fixture.componentInstance.timerReset.subscribe(resets);
    press('reset');
    await afterReset();

    expect(resets).toHaveBeenCalledTimes(1);
    expect(shownTime()).toBe('0:00');
    expect(fixture.componentInstance.getSeconds()).toBe(0);
    expect(buttons()).toEqual(['start']);

    // The new start counts from zero.
    press('start');
    await settle(3);
    expect(shownTime()).toBe('0:03');
    await stop();
  });

  it('starts with the stored time of a field that is shown again', async () => {
    await open(false, { seconds: 95, milliseconds: 120 });

    expect(shownTime()).toBe('1:35');
    expect(fixture.componentInstance.getSeconds()).toBe(95);
    expect(fixture.componentInstance.getMilliseconds()).toBe(120);
    // A stored time is not run on, as when editing a brew.
    expect(buttons()).toEqual(['reset', 'start']);
    await stop();
  });

  it('shows the hours of a stored time from one hour on', async () => {
    await open(false, { seconds: 3725 });

    expect(shownTime()).toBe('1:02:05');
    await stop();
  });

  it('shows the hours of a stored time of exactly one hour', async () => {
    await open(false, { seconds: 3600 });

    expect(shownTime()).toBe('1:00:00');
    await stop();
  });

  it('shows a stored time just below an hour without hours', async () => {
    await open(false, { seconds: 3599 });

    expect(shownTime()).toBe('59:59');
    await stop();
  });

  it('shows the hours once the running brew time passes 59:59', async () => {
    await open(false, { seconds: 3590 });
    try {
      press('start');
      await settle(15);

      expect(shownTime()).toBe('1:00:05');
    } finally {
      await stop();
    }
  });

  it('starts at zero without a stored time', async () => {
    await open(false, { seconds: undefined });

    expect(shownTime()).toBe('0:00');
    expect(fixture.componentInstance.getSeconds()).toBe(0);
    await stop();
  });

  it('shows the hours once a brew runs past an hour', async () => {
    await open(false);

    fixture.componentInstance.setTime(3661);
    await nextFrame();

    expect(shownTime()).toBe('1:01:01');
    await stop();
  });

  it('offers the first drip mark only to an espresso method', async () => {
    await open(false);
    press('start');
    await settle(2);

    expect(buttons()).toEqual(['bloom', 'finish']);
    await stop();
  });

  it('marks the first drip at the running time and keeps the timer running', async () => {
    await open(true);
    const drips: number[] = [];
    fixture.componentInstance.dripTimer.subscribe((seconds: number) =>
      drips.push(seconds),
    );

    press('start');
    await settle(8);
    expect(buttons()).toEqual(['bloom', 'drip', 'finish']);
    press('drip');

    expect(drips).toEqual([8]);
    // Marked once per brew.
    expect(buttons()).toEqual(['bloom', 'finish']);

    await settle(22);
    press('finish');
    await settle(0);
    expect(shownTime()).toBe('0:30');
    expect(fixture.componentInstance.getSeconds()).toBe(30);
    await stop();
  });

  it('tells the form the time at the start, once a second from then on, and at a pause', async () => {
    await open(false);
    const ticks = recordTicks(heardByForm());

    press('start');
    await settle(2.4);
    press('finish');
    await settle(5);
    press('resume');
    await settle(2.2);

    expect(ticks).toEqual([
      [0, 0, 0],
      [1000, 1, 0],
      [2000, 2, 0],
      // A pause holds the time of the last tick; the next one comes a second after its end.
      [2400, 2, 0],
      [7400, 2, 0],
      [8400, 3, 0],
      [9400, 4, 0],
    ]);
    await stop();
  });

  it('counts on from a stored time, whose milliseconds stay where only seconds are shown', async () => {
    await open(false, { seconds: 95, milliseconds: 950 });
    const ticks = recordTicks(heardByForm());

    press('start');
    await settle(2);

    expect(ticks).toEqual([
      [0, 95, 950],
      [1000, 96, 950],
      [2000, 97, 950],
    ]);
    await stop();
  });

  it('tells the form every 10 ms where milliseconds are shown, and the exact time of a pause', async () => {
    settings.brew_milliseconds = true;
    await open(false, { seconds: 95, milliseconds: 980 });
    const ticks = recordTicks(heardByForm());
    let toldAtPause: RecordedTick;
    fixture.componentInstance.timerPaused.subscribe(
      () => (toldAtPause = ticks.at(-1)),
    );

    press('start');
    await settle(0.034);
    press('finish');
    await settle(1);

    expect(ticks).toEqual([
      [0, 95, 980],
      [10, 95, 990],
      [20, 96, 0],
      [30, 96, 10],
      [34, 96, 14],
      [34, 96, 14],
    ]);
    // The graph starts its pause at the time the form has by then.
    expect(toldAtPause).toEqual([34, 96, 14]);
    expect(shownTime()).toBe('1:36.014');
    await stop();
  });

  it('tells the form of each stop once, however often the brew is ended', async () => {
    await open(false);
    const timer = fixture.componentInstance;
    const stops: string[] = [];
    timer.timerPaused.subscribe((cause) => stops.push(cause));

    press('start');
    await settle(2);
    press('finish');
    // The machine reports its end after the tap, and goes on doing so.
    timer.pauseTimer('machineEnded');
    timer.pauseTimer('machineEnded');
    expect(stops).toEqual(['button']);

    press('resume');
    await settle(2);
    timer.pauseTimer('machineEnded');
    expect(stops).toEqual(['button', 'machineEnded']);
    await stop();
  });

  it('is through with all that the form does of a start, a stop, a reset or an entered time before a view hears of it', async () => {
    await open(true);
    const timer = fixture.componentInstance;
    const done: string[] = [];
    let depth = 0;
    fixture.componentRef.setInput('session', {
      clock,
      progress: {
        pass: (work: () => void) => {
          if (depth === 0) {
            done.push('one pass');
          }
          depth++;
          work();
          depth--;
          if (depth === 0) {
            done.push(`through at ${clock.now().seconds} s`);
          }
        },
      },
    });
    timer.timerPaused.subscribe(() => done.push('the form stops'));
    timer.timerReset.subscribe(() => done.push('the form resets'));
    timer.timeEntered.subscribe(() => done.push('the form takes the time'));
    timer.clockChanged.subscribe(() => done.push('it has the time'));

    timer.startTimer();
    await advance(2000);
    timer.pauseTimer('button');
    timer.reset();
    await pick(25);

    expect(done).toEqual([
      ...['one pass', 'it has the time', 'through at 0 s'],
      ...['one pass', 'the form stops', 'it has the time', 'through at 2 s'],
      ...['one pass', 'the form resets', 'it has the time', 'through at 0 s'],
      'one pass',
      ...['the form takes the time', 'it has the time', 'through at 25 s'],
    ]);
    await stop();
  });

  it('tells the form that a tap starts the brew, and lets it go on', async () => {
    await open(false);
    const timer = fixture.componentInstance;
    const told: string[] = [];
    timer.timerStartPressed.subscribe((cause) => told.push(`start: ${cause}`));
    timer.timerResumedPressed.subscribe((cause) => told.push(`on: ${cause}`));

    press('start');
    await settle(2);
    press('finish');
    press('resume');
    expect(told).toEqual(['start: button', 'on: button']);
    await stop();
  });

  it('goes on from a time set in its dialog, after a pause and while it runs', async () => {
    await open(false);
    press('start');
    await settle(3.4);
    press('finish');
    await settle(5);

    await pick(75);
    await settle(5);
    expect(shownTime()).toBe('1:15');
    press('resume');
    await settle(2);
    expect(fixture.componentInstance.getSeconds()).toBe(77);

    await pick(20);
    await settle(3);
    expect(fixture.componentInstance.getSeconds()).toBe(23);
    await stop();
  });

  it('tells the form of a time entered in its dialog, and of no other', async () => {
    await open(false);
    const timer = fixture.componentInstance;
    const entered = jasmine.createSpy('timeEntered');
    timer.timeEntered.subscribe(entered);

    press('start');
    await settle(3);
    press('finish');
    press('reset');
    // As the form does with an imported shot.
    timer.setTime(28);
    timer.changeEvent();
    expect(entered).not.toHaveBeenCalled();

    await pick(75);
    expect(entered).toHaveBeenCalledTimes(1);
    await stop();
  });

  it('shows another time the form sets after a pause', async () => {
    await open(false);
    press('start');
    await settle(3);
    press('finish');

    // As an imported shot does, or taking it back.
    fixture.componentInstance.setTime(28, 500);
    await settle(0);

    expect(shownTime()).toBe('0:28');
    expect(fixture.componentInstance.getSeconds()).toBe(28);
    await stop();
  });

  itKnownWrong(
    'goes on from a time the form has set after a pause',
    'it goes on from its own count, while the graph starts at the time set',
    async () => {
      await open(false);
      const timer = fixture.componentInstance;
      timer.startTimer();
      await settle(3);
      timer.pauseTimer('button');
      timer.setTime(28, 500);

      // The bar offers no "Resume" after an import, the button of the scale still resumes.
      timer.resumeTimer();
      await settle(1);

      expect(timer.getSeconds()).toBe(29);
      await stop();
    },
  );

  it('lets nothing run on once its form is closed', async () => {
    await open(false);
    const timer = fixture.componentInstance;

    // Closed while it runs, with the field still to be written after a reset.
    timer.reset();
    timer.startTimer();
    close();

    expect(uninstallFakeClock).not.toThrow();
  });

  it('starts nothing anew for a machine that is still read once its form is closed', async () => {
    await open(false);
    const timer = fixture.componentInstance;
    close();

    // The barista mode resets a second after a shot, the next shot starts the time over.
    timer.reset();
    timer.initTimer(false);
    timer.startTimer();

    expect(uninstallFakeClock).not.toThrow();
  });

  it('keeps a tap from the elements around it on iOS 16', async () => {
    spyOn(DeviceWeb.prototype, 'getInfo').and.resolveTo({
      osVersion: '16.7',
    } as DeviceInfo);
    ios = true;
    await open(false);
    await Device.getInfo();
    const button = document.createElement('button');
    element.append(button);
    button.focus();
    const around = jasmine.createSpy('around');
    element.addEventListener('click', around);
    const tap = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.addEventListener('click', () =>
      fixture.componentInstance.reset(true, tap),
    );

    button.dispatchEvent(tap);

    expect(tap.defaultPrevented).toBeTrue();
    expect(around).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(button);
    await stop();
  });

  itKnownWrong(
    'holds the milliseconds of a time set in its dialog beside its seconds',
    'they are a fraction of the seconds, and the brew is stored with it',
    async () => {
      settings.brew_milliseconds = true;
      await open(false);

      await pick(75.25);

      const timer = fixture.componentInstance;
      expect([timer.getSeconds(), timer.getMilliseconds()]).toEqual([75, 250]);
      await stop();
    },
  );

  it('tells the form once a second after a quick pause and resume', async () => {
    await open(false);
    const ticks = recordTicks(heardByForm());

    press('start');
    await settle(2.4);
    press('finish');
    await settle(0.2);
    press('resume');
    await settle(2);

    expect(ticks.slice(5)).toEqual([
      [3600, 3, 0],
      [4600, 4, 0],
    ]);
    await stop();
  });

  it('tells the form once a second when a machine starts the brew anew', async () => {
    await open(false);
    const ticks = recordTicks(heardByForm());

    press('start');
    await settle(2.4);
    // The machine reports its shot; the time starts over with it.
    fixture.componentInstance.initTimer(false);
    fixture.componentInstance.startTimer();
    await settle(2);

    expect(ticks.slice(3)).toEqual([
      [2400, 0, 0],
      [3400, 1, 0],
      [4400, 2, 0],
    ]);
    await stop();
  });
});

/**
 * The scale, a machine and the brew form start the timer from their own
 * callbacks, and the timer counts in its own. Without zone.js nothing checks
 * the page after such a callback, so the timer itself has to say what
 * changed.
 */
describe('BrewTimerComponent without zone.js', () => {
  useRunningClock();

  let fixture: ComponentFixture<BrewTimerComponent>;
  let component: BrewTimerComponent;
  let element: HTMLElement;
  let scaleEvents: Subject<unknown>;
  let scale: { supportsTaring: boolean } | undefined;
  let settings: Settings;
  let clock: SessionClock;
  /** The time the user picks in the time dialog. */
  let picked: string;

  beforeAll(() => {
    defineInput();
  });

  beforeEach(async () => {
    scaleEvents = new Subject<unknown>();
    scale = undefined;
    settings = new Settings();
    picked = undefined;
    TestBed.configureTestingModule({
      imports: [BrewTimerComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: timeDialog(() => picked) },
        { provide: Platform, useValue: { is: () => false } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            attachOnEvent: () => scaleEvents,
            getScale: () => scale,
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    await open();
  });

  async function open(): Promise<void> {
    fixture?.destroy();
    clock?.dispose();
    element?.remove();
    clock = clockOfForm(settings);
    fixture = TestBed.createComponent(BrewTimerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('session', sessionWith(clock));
    fixture.componentRef.setInput('bloomTimerVisible', false);
    fixture.componentRef.setInput('dripTimerVisible', false);
    element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    fixture.destroy();
    clock.dispose();
    element.remove();
  });

  function buttons(): string[] {
    return offers(component);
  }

  /** Runs a call as a plugin callback would, then lets the view settle. */
  function fromCallback(_run: () => void): Promise<void> {
    _run();
    return fixture.whenStable();
  }

  it('shows its buttons after a start and pause from a callback', async () => {
    expect(buttons()).toEqual(['start']);

    await fromCallback(() => component.startTimer());
    expect(buttons()).toEqual(['finish']);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    await fromCallback(() => component.pauseTimer('scaleButton'));
    expect(buttons()).toEqual(['reset', 'resume', 'save']);
    // The time field is written in the next frame.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(element.querySelector('input').value).toBe('0:01');
  });

  it('counts milliseconds outside Angular and resets without telling the form', async () => {
    settings.brew_milliseconds = true;
    settings.brew_milliseconds_leading_digits = 1;
    await open();
    const resets = jasmine.createSpy('timerReset');
    component.timerReset.subscribe(resets);
    const ticks = jasmine.createSpy('ticks$');
    clock.ticks$.subscribe(ticks);

    await fromCallback(() => component.startTimer());
    expect(buttons()).toEqual(['finish']);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    // The millisecond ticks run every 10 ms.
    expect(ticks.calls.count()).toBeGreaterThan(10);
    await fromCallback(() => component.pauseTimer('scaleButton'));
    expect(buttons()).toEqual(['reset', 'resume', 'save']);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(element.querySelector('input').value).toMatch(/^0:01\.\d$/);
    expect(component.getSeconds()).toBe(1);

    // The brew form resets the timer itself when a scale or machine resets.
    await fromCallback(() => component.resetWithoutEmit(false));
    expect(resets).not.toHaveBeenCalled();
    expect(component.getSeconds()).toBe(0);
    expect(buttons()).toEqual(['start']);
  });

  it('tells the form about a reset from the reset button', async () => {
    const resets = jasmine.createSpy('timerReset');
    component.timerReset.subscribe(resets);
    await fromCallback(() => component.startTimer());
    await fromCallback(() => component.pauseTimer('scaleButton'));

    await fromCallback(() => component.reset());

    expect(resets).toHaveBeenCalledTimes(1);
    expect(buttons()).toEqual(['start']);
  });

  it('shows the marks the brew form hides from outside of its events', async () => {
    fixture.componentRef.setInput('bloomTimerVisible', true);
    await fromCallback(() => component.startTimer());
    expect(buttons()).toEqual(['bloom', 'finish']);

    await fromCallback(() => component.bloomTime());
    expect(buttons()).toEqual(['finish']);
  });

  it('shows a time picked in the time dialog', async () => {
    picked = moment().startOf('day').add(75, 'seconds').toISOString();

    await component.showTimeOverlay(new MouseEvent('click'));
    await fixture.whenStable();

    expect(component.getSeconds()).toBe(75);
    expect(buttons()).toEqual(['reset', 'start']);
  });

  it('shows the hours of a time over an hour picked in the time dialog', async () => {
    // The first pick finds the time field; the second runs without waiting.
    picked = moment().startOf('day').add(75, 'seconds').toISOString();
    await component.showTimeOverlay(new MouseEvent('click'));
    picked = moment().startOf('day').add(3723, 'seconds').toISOString();

    await component.showTimeOverlay(new MouseEvent('click'));
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(component.getSeconds()).toBe(3723);
    expect(element.querySelector('input').value).toBe('1:02:03');
  });

  it('switches between ignoring and using the scale weight', async () => {
    settings.bluetooth_scale_ignore_weight_button_active = true;
    await open();
    await fromCallback(() => component.startTimer());
    expect(buttons()).toEqual(['ignore', 'finish']);

    await fromCallback(() => component.ignoreScaleWeight());
    expect(component.unignoreWeightButtonActive).toBeTrue();
    expect(buttons()).toEqual(['ignore', 'finish']);

    await fromCallback(() => component.unignoreScaleWeight());
    expect(buttons()).toEqual(['ignore', 'finish']);
  });

  it('uses the scale weight again once the brew is reset, but not when only its time is', async () => {
    settings.bluetooth_scale_ignore_weight_button_active = true;
    await open();
    const used = jasmine.createSpy('unignoreWeight');
    component.unignoreWeight.subscribe(used);

    for (const reset of [
      () => component.reset(),
      () => component.resetWithoutEmit(),
    ]) {
      used.calls.reset();
      await fromCallback(() => component.ignoreScaleWeight());
      await fromCallback(() => component.initTimer(false));
      expect(component.unignoreWeightButtonActive).toBeTrue();

      await fromCallback(reset);
      expect(component.unignoreWeightButtonActive).toBeFalse();
      expect(used).toHaveBeenCalledTimes(1);
    }
  });

  it('hides the listening button once the brew flow starts listening', async () => {
    settings.bluetooth_scale_listening_threshold_active = true;
    await open();
    expect(buttons()).toEqual(['waitForScale']);

    await fromCallback(() => component.startListening());
    expect(component.showListeningButton).toBeFalse();
    expect(buttons()).toEqual(['stopWaiting', 'startNow']);
  });
});
