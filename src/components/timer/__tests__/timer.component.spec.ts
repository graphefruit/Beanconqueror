import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { Device, type DeviceInfo } from '@capacitor/device';
import { DeviceWeb } from '@capacitor/device/dist/esm/web';
import { provideTranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Settings } from '../../../classes/settings/settings';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { createMockUISettingsStorage } from '../../../test-utils';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
  withMockClock,
} from '../../../test-utils/fake-clock';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { recordTicks } from '../../../test-utils/timer-ticks';
import { TimerComponent } from '../timer.component';

/**
 * A timer can be created for a time that is stored already, e.g. when the
 * brew form lays out its fields again. It shows that time from the start,
 * without reporting it as a change.
 */
describe('TimerComponent', () => {
  let fixture: ComponentFixture<TimerComponent>;
  let component: TimerComponent;
  let settings: Settings;
  /** The events the timer has emitted, in their order. */
  let emitted: string[];

  beforeEach(async () => {
    settings = new Settings();
    const mockUISettingsStorage = createMockUISettingsStorage();
    mockUISettingsStorage.getSettings.and.returnValue(settings);

    await TestBed.configureTestingModule({
      imports: [TimerComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UISettingsStorage, useValue: mockUISettingsStorage },
        {
          provide: ModalController,
          useValue: jasmine.createSpyObj('ModalController', ['create']),
        },
        {
          provide: Platform,
          useValue: jasmine.createSpyObj('Platform', ['is']),
        },
      ],
    }).compileComponents();
  });

  // Only the test that moves time installs the mock clock.
  afterEach(() => uninstallFakeClock());

  /** Creates a timer, with start values if given, and renders it. */
  function createTimer(_start?: {
    seconds: number;
    milliseconds: number;
  }): void {
    fixture = TestBed.createComponent(TimerComponent);
    component = fixture.componentInstance;
    emitted = [];
    for (const event of [
      'timerStarted',
      'timerPaused',
      'timerReset',
      'timerResumed',
      'timerTicked',
    ] as const) {
      component[event].subscribe(() => emitted.push(event));
    }
    if (_start) {
      fixture.componentRef.setInput('initialSeconds', _start.seconds);
      fixture.componentRef.setInput('initialMilliseconds', _start.milliseconds);
    }
    fixture.detectChanges();
  }

  /** The time of the timer as it is written into its field. */
  function shownTime(): string {
    return moment(component.displayingTime).format('mm:ss.SSS');
  }

  /** The text of the field, once Ionic has rendered its input. */
  async function fieldText(): Promise<string> {
    const field: HTMLElement = fixture.nativeElement;
    for (let waited = 0; waited < 2000; waited += 10) {
      if (field.querySelector('input')?.value) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return field.querySelector('input')?.value;
  }

  it('starts at zero without a start value', () => {
    createTimer();

    expect(component.getSeconds()).toBe(0);
    expect(component.getMilliseconds()).toBe(0);
    expect(shownTime()).toBe('00:00.000');
    expect(emitted).toEqual([]);
  });

  it('names its icon buttons', () => {
    createTimer({ seconds: 30, milliseconds: 0 });

    // Without loaded texts the pipe returns the keys.
    const names = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-button'),
    ].map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual(['A11Y.RESET_TIMER', 'A11Y.START_TIMER']);
  });

  it('adds its label to the names, to tell the timers of a page apart', () => {
    fixture = TestBed.createComponent(TimerComponent);
    fixture.componentRef.setInput('label', 'Mill timer');
    fixture.componentRef.setInput('initialSeconds', 30);
    fixture.detectChanges();

    const names = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-button'),
    ].map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual([
      'A11Y.RESET_TIMER: Mill timer',
      'A11Y.START_TIMER: Mill timer',
    ]);
  });

  it('has its start value from the first rendering on, without running', () => {
    createTimer({ seconds: 30, milliseconds: 250 });

    expect(component.getSeconds()).toBe(30);
    expect(component.getMilliseconds()).toBe(250);
    expect(shownTime()).toBe('00:30.250');
    expect(component.isTimerRunning()).toBeFalse();
  });

  it('shows its start value in its field', async () => {
    settings.brew_milliseconds = true;
    createTimer({ seconds: 30, milliseconds: 250 });

    expect(await fieldText()).toBe('0:30.250');
  });

  it('does not report its start value as a tick', () => {
    createTimer({ seconds: 30, milliseconds: 250 });

    // A tick makes the brew form store the time of the timer.
    expect(emitted).toEqual([]);
  });

  it('counts a missing start value as zero', () => {
    createTimer({ seconds: undefined, milliseconds: 250 });
    expect(component.getSeconds()).toBe(0);
    expect(component.getMilliseconds()).toBe(250);
    expect(shownTime()).toBe('00:00.250');

    createTimer({ seconds: 30, milliseconds: undefined });
    expect(component.getSeconds()).toBe(30);
    expect(component.getMilliseconds()).toBe(0);
    expect(shownTime()).toBe('00:30.000');

    createTimer({ seconds: null, milliseconds: null });
    expect(component.getSeconds()).toBe(0);
    expect(component.getMilliseconds()).toBe(0);
    expect(shownTime()).toBe('00:00.000');
  });

  it('keeps its time when the start value changes later', () => {
    createTimer({ seconds: 30, milliseconds: 250 });

    // The brew form binds the stored time, which follows the timer.
    fixture.componentRef.setInput('initialSeconds', 45);
    fixture.componentRef.setInput('initialMilliseconds', 10);
    fixture.detectChanges();

    expect(component.getSeconds()).toBe(30);
    expect(component.getMilliseconds()).toBe(250);
    expect(shownTime()).toBe('00:30.250');
    expect(emitted).toEqual([]);
  });

  it('is reset to zero, not to its start value', () => {
    createTimer({ seconds: 30, milliseconds: 250 });

    component.reset();

    expect(component.getSeconds()).toBe(0);
    expect(component.getMilliseconds()).toBe(0);
    expect(shownTime()).toBe('00:00.000');
    expect(emitted).toEqual(['timerReset', 'timerTicked']);
  });

  it('runs on from its start value when it is started', async () => {
    installFakeClock();
    settings.brew_milliseconds = true;
    createTimer({ seconds: 30, milliseconds: 250 });

    component.startTimer();
    await advance(2300);
    component.pauseTimer();
    // The tick that was waiting when the timer was paused.
    await advance(10);

    expect(component.getSeconds()).toBe(32);
    expect(component.getMilliseconds()).toBe(550);
    expect(shownTime()).toBe('00:32.550');
  });

  it('tells the form every 10 ms while it runs', async () => {
    installFakeClock();
    createTimer({ seconds: 30, milliseconds: 980 });
    const ticks = recordTicks(component);

    component.startTimer();
    await advance(30);
    component.pauseTimer();
    await advance(5000);
    component.resumeTimer();
    await advance(20);
    component.pauseTimer();
    await advance(10);

    expect(ticks).toEqual([
      [0, 30, 980],
      [10, 30, 980],
      [20, 31, 980],
      [30, 31, 980],
      [30, 31, 980],
      [5030, 31, 980],
      [5040, 31, 980],
      [5050, 31, 980],
      [5050, 31, 980],
    ]);
  });

  it('tells the form only at the start and at a pause where milliseconds are shown', async () => {
    installFakeClock();
    settings.brew_milliseconds = true;
    createTimer({ seconds: 30, milliseconds: 980 });
    const ticks = recordTicks(component);

    component.startTimer();
    await advance(30);
    expect(shownTime()).toBe('00:31.010');
    component.pauseTimer();
    await advance(10);

    expect(ticks).toEqual([
      [0, 30, 980],
      [30, 31, 10],
    ]);
  });

  itKnownWrong(
    'shows no time once the form has set it back to zero',
    'it keeps the milliseconds it had',
    () => {
      createTimer({ seconds: 8, milliseconds: 250 });

      // As the graph does with the bloom and first drip time at a reset.
      component.setTime(0, 0);

      expect(shownTime()).toBe('00:00.000');
    },
  );

  it('keeps a tap from the elements around it on iOS 16', async () => {
    spyOn(DeviceWeb.prototype, 'getInfo').and.resolveTo({
      osVersion: '16.7',
    } as DeviceInfo);
    const platform = TestBed.inject(Platform) as jasmine.SpyObj<Platform>;
    platform.is.and.returnValue(true);
    createTimer();
    await Device.getInfo();
    const field = fixture.nativeElement as HTMLElement;
    const around = jasmine.createSpy('around');
    field.addEventListener('click', around);
    const tap = new MouseEvent('click', { bubbles: true, cancelable: true });

    field.querySelector('ion-button').dispatchEvent(tap);
    component.pauseTimer();

    expect(emitted).toContain('timerStarted');
    expect(tap.defaultPrevented).toBeTrue();
    expect(around).not.toHaveBeenCalled();
  });
});

/**
 * The timer counts in its own callbacks. Without zone.js nothing checks the
 * page after such a callback, so the timer itself has to say what changed.
 */
describe('TimerComponent without zone.js', () => {
  let fixture: ComponentFixture<TimerComponent>;
  let component: TimerComponent;
  /** The time the user picks in the time dialog. */
  let picked: string;

  beforeEach(async () => {
    picked = undefined;
    const mockUISettingsStorage = createMockUISettingsStorage();
    mockUISettingsStorage.getSettings.and.returnValue(new Settings());
    await TestBed.configureTestingModule({
      imports: [TimerComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UISettingsStorage, useValue: mockUISettingsStorage },
        {
          provide: ModalController,
          useValue: {
            create: async () => ({
              present: async () => undefined,
              onWillDismiss: async () => ({
                data: { displayingTime: picked },
              }),
            }),
          },
        },
        {
          provide: Platform,
          useValue: jasmine.createSpyObj('Platform', ['is']),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TimerComponent);
    component = fixture.componentInstance;
    fixture.autoDetectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    component.pauseTimer();
  });

  /** ion-button hands its aria-label on to the native button. */
  function buttons(): string[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-button'),
    ].map(
      (button) =>
        button.getAttribute('aria-label') ??
        button.shadowRoot?.querySelector('button')?.getAttribute('aria-label'),
    );
  }

  function fieldText(): string {
    return (fixture.nativeElement as HTMLElement).querySelector('input')?.value;
  }

  it(
    'shows its buttons and time after a start and pause from a callback',
    withMockClock(async () => {
      expect(buttons()).toEqual(['A11Y.START_TIMER']);

      // As a scale or a machine starts the timer from its own callback.
      component.startTimer();
      await fixture.whenStable();
      expect(buttons()).toEqual(['A11Y.PAUSE_TIMER']);

      await advance(1100);
      await fixture.whenStable();
      expect(fieldText()).toBe('0:01');

      component.pauseTimer();
      // The tick that was waiting when the timer was paused.
      await advance(10);
      await fixture.whenStable();
      expect(buttons()).toEqual(['A11Y.RESET_TIMER', 'A11Y.RESUME_TIMER']);
    }),
  );

  it(
    'shows a time picked in the time dialog',
    withMockClock(async () => {
      picked = moment().startOf('day').add(75, 'seconds').toISOString();
      const ticks = jasmine.createSpy('timerTicked');
      component.timerTicked.subscribe(ticks);

      await component.showTimeOverlay(new MouseEvent('click'));
      await fixture.whenStable();

      expect(component.getSeconds()).toBe(75);
      expect(ticks).toHaveBeenCalledTimes(1);
      expect(buttons()).toEqual(['A11Y.RESET_TIMER', 'A11Y.START_TIMER']);
      await advance(50);
      expect(fieldText()).toBe('1:15');
    }),
  );

  it(
    'goes on from a time set in its dialog after a pause',
    withMockClock(async () => {
      component.startTimer();
      await advance(3400);
      component.pauseTimer();
      await advance(5000);
      picked = moment().startOf('day').add(75, 'seconds').toISOString();

      await component.showTimeOverlay(new MouseEvent('click'));
      await advance(5000);
      component.resumeTimer();
      await advance(2000);
      component.pauseTimer();
      await advance(10);

      expect(component.getSeconds()).toBe(77);
    }),
  );
});
