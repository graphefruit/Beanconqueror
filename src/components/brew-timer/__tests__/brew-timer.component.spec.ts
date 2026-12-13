import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { defineCustomElement as defineInput } from '@ionic/core/components/ion-input.js';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { Subject } from 'rxjs';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../test-utils/fake-clock';
import { BrewTimerComponent } from '../brew-timer.component';

/**
 * The name screen readers read; ion-button hands its aria-label on to the
 * native button once it has rendered.
 */
function nameOf(button: HTMLElement): string {
  return (
    button.getAttribute('aria-label') ??
    button.shadowRoot?.querySelector('button')?.getAttribute('aria-label')
  );
}

/**
 * The brew timer of the brew form, in the web build without a device: the
 * time field, start, pause, resume and reset, and the first drip mark of an
 * espresso method. Time is moved with the mock clock, which also moves Date.
 */
describe('BrewTimerComponent', () => {
  let fixture: ComponentFixture<BrewTimerComponent>;
  let element: HTMLElement;

  beforeAll(() => {
    defineInput();
  });

  beforeEach(() => {
    installFakeClock();
    TestBed.configureTestingModule({
      imports: [BrewTimerComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: {} },
        // The web build: no capacitor, no iOS.
        { provide: Platform, useValue: { is: () => false } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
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
    element?.remove();
    uninstallFakeClock();
  });

  /** Opens the timer and lets the time field show its first value. */
  async function open(
    dripTimerVisible: boolean,
    initial: { seconds: number; milliseconds?: number } = undefined,
  ): Promise<void> {
    fixture = TestBed.createComponent(BrewTimerComponent);
    fixture.componentRef.setInput('label', 'Time');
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
   * The time field is written in the next animation frame. Frames stay real:
   * Ionic renders in them too, and a frame dropped with the mock clock would
   * stop its rendering for all later specs.
   */
  function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  function shownTime(): string {
    return element.querySelector('input').value;
  }

  /** The timer's buttons by their names, in the order of the field. */
  function buttons(): string[] {
    return [...element.querySelectorAll<HTMLElement>('ion-button')].map(nameOf);
  }

  function press(name: string): void {
    const button = [
      ...element.querySelectorAll<HTMLElement>('ion-button'),
    ].find((candidate) => nameOf(candidate) === name);
    expect(button).withContext(name).toBeDefined();
    button.click();
    fixture.detectChanges();
  }

  /** Stops the timer's own ticks, which would run on forever. */
  async function stop(): Promise<void> {
    fixture.destroy();
    // Runs what is still pending, as flush() did; the mock clock drops the rest.
    await advance(1000);
  }

  it('resets the time and offers a new start', async () => {
    await open(false);
    expect(shownTime()).toBe('00:00');
    // Nothing to reset before the first start.
    expect(buttons()).toEqual(['Start timer']);

    press('Start timer');
    await settle(12);
    press('Pause timer');
    await settle(0);
    expect(shownTime()).toBe('00:12');
    expect(buttons()).toEqual(['Reset timer', 'Resume timer']);

    const resets = jasmine.createSpy('timerReset');
    fixture.componentInstance.timerReset.subscribe(resets);
    press('Reset timer');
    await afterReset();

    expect(resets).toHaveBeenCalledTimes(1);
    expect(shownTime()).toBe('00:00');
    expect(fixture.componentInstance.getSeconds()).toBe(0);
    expect(buttons()).toEqual(['Start timer']);

    // The new start counts from zero.
    press('Start timer');
    await settle(3);
    expect(shownTime()).toBe('00:03');
    await stop();
  });

  it('names the start after the place of the Sanremo YOU it starts', async () => {
    await open(false);
    fixture.componentRef.setInput('startLabel', {
      key: 'SANREMO_BREW.START_PLACE',
      spokenKey: 'SANREMO_BREW.START_PLACE_NAMED_SPOKEN',
      params: { place: 12, name: 'Turbo 6 bar' },
    });
    fixture.detectChanges();

    expect(buttons()).toContain('Start, place 12, Turbo 6 bar');
    expect(element.querySelector('.start-place')?.textContent.trim()).toBe(
      'Start place 12',
    );
    await stop();
  });

  it('starts with the stored time of a field that is shown again', async () => {
    await open(false, { seconds: 95, milliseconds: 120 });

    expect(shownTime()).toBe('01:35');
    expect(fixture.componentInstance.getSeconds()).toBe(95);
    expect(fixture.componentInstance.getMilliseconds()).toBe(120);
    // A stored time is not run on, as when editing a brew.
    expect(buttons()).toEqual(['Reset timer', 'Start timer']);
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
      press('Start timer');
      await settle(15);

      expect(shownTime()).toBe('1:00:05');
    } finally {
      await stop();
    }
  });

  it('starts at zero without a stored time', async () => {
    await open(false, { seconds: undefined });

    expect(shownTime()).toBe('00:00');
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
    press('Start timer');
    await settle(2);

    expect(buttons()).toEqual(['Set bloom time', 'Pause timer']);
    await stop();
  });

  it('marks the first drip at the running time and keeps the timer running', async () => {
    await open(true);
    const drips: number[] = [];
    fixture.componentInstance.dripTimer.subscribe((seconds: number) =>
      drips.push(seconds),
    );

    press('Start timer');
    await settle(8);
    expect(buttons()).toEqual([
      'Set bloom time',
      'Set first drip time',
      'Pause timer',
    ]);
    press('Set first drip time');

    expect(drips).toEqual([8]);
    // Marked once per brew.
    expect(buttons()).toEqual(['Set bloom time', 'Pause timer']);

    await settle(22);
    press('Pause timer');
    await settle(0);
    expect(shownTime()).toBe('00:30');
    expect(fixture.componentInstance.getSeconds()).toBe(30);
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
  let fixture: ComponentFixture<BrewTimerComponent>;
  let component: BrewTimerComponent;
  let element: HTMLElement;
  let scaleEvents: Subject<unknown>;
  let scale: { supportsTaring: boolean } | undefined;
  let settings: Settings;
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
    element?.remove();
    fixture = TestBed.createComponent(BrewTimerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('bloomTimerVisible', false);
    fixture.componentRef.setInput('dripTimerVisible', false);
    element = fixture.nativeElement as HTMLElement;
    document.body.appendChild(element);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    fixture.destroy();
    element.remove();
  });

  function buttons(): string[] {
    return [...element.querySelectorAll<HTMLElement>('ion-button')].map(nameOf);
  }

  /** Runs a call as a plugin callback would, then lets the view settle. */
  function fromCallback(_run: () => void): Promise<void> {
    _run();
    return fixture.whenStable();
  }

  it('shows its buttons after a start and pause from a callback', async () => {
    expect(buttons()).toEqual(['Start timer']);

    await fromCallback(() => component.startTimer());
    expect(buttons()).toEqual(['Pause timer']);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    await fromCallback(() => component.pauseTimer('scale'));
    expect(buttons()).toEqual(['Reset timer', 'Resume timer']);
    // The time field is written in the next frame.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(element.querySelector('input').value).toBe('00:01');
  });

  it('counts milliseconds outside Angular and resets without telling the form', async () => {
    settings.brew_milliseconds = true;
    settings.brew_milliseconds_leading_digits = 1;
    await open();
    const resets = jasmine.createSpy('timerReset');
    component.timerReset.subscribe(resets);
    const ticks = jasmine.createSpy('timerTicked');
    component.timerTicked.subscribe(ticks);

    await fromCallback(() => component.startTimer());
    expect(buttons()).toEqual(['Pause timer']);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    // The millisecond ticks run every 10 ms and each tells the form.
    expect(ticks.calls.count()).toBeGreaterThan(10);
    await fromCallback(() => component.pauseTimer('scale'));
    expect(buttons()).toEqual(['Reset timer', 'Resume timer']);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(element.querySelector('input').value).toMatch(/^00:01\.\d$/);
    expect(component.getSeconds()).toBe(1);

    // The brew form resets the timer itself when a scale or machine resets.
    await fromCallback(() => component.resetWithoutEmit(false));
    expect(resets).not.toHaveBeenCalled();
    expect(component.getSeconds()).toBe(0);
    expect(buttons()).toEqual(['Start timer']);
  });

  it('tells the form about a reset from the reset button', async () => {
    const resets = jasmine.createSpy('timerReset');
    component.timerReset.subscribe(resets);
    await fromCallback(() => component.startTimer());
    await fromCallback(() => component.pauseTimer('scale'));

    await fromCallback(() => component.reset());

    expect(resets).toHaveBeenCalledTimes(1);
    expect(buttons()).toEqual(['Start timer']);
  });

  it('keeps whether the brew form offers to ignore the scale weight', async () => {
    fixture.componentRef.setInput('ignoreScaleWeightButtonVisible', true);
    await fixture.whenStable();

    expect(component.ignoreScaleWeightButtonVisible).toBeTrue();
  });

  it('shows the marks the brew form hides from outside of its events', async () => {
    fixture.componentRef.setInput('bloomTimerVisible', true);
    await fromCallback(() => component.startTimer());
    expect(buttons()).toEqual(['Set bloom time', 'Pause timer']);

    await fromCallback(() => component.bloomTime());
    expect(buttons()).toEqual(['Pause timer']);
  });

  it('offers to tare once a scale that can tare connects', async () => {
    expect(buttons()).not.toContain('Tare scale');

    scale = { supportsTaring: true };
    await fromCallback(() => scaleEvents.next('CONNECTED_SCALE'));

    expect(buttons()).toContain('Tare scale');
  });

  it('shows a time picked in the time dialog', async () => {
    picked = moment().startOf('day').add(75, 'seconds').toISOString();

    await component.showTimeOverlay(new MouseEvent('click'));
    await fixture.whenStable();

    expect(component.getSeconds()).toBe(75);
    expect(buttons()).toEqual(['Reset timer', 'Start timer']);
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
    expect(buttons()).toEqual(['Ignore scale weight', 'Pause timer']);

    await fromCallback(() => component.ignoreScaleWeight());
    expect(component.ignoreWeightButtonActive).toBeFalse();
    expect(component.unignoreWeightButtonActive).toBeTrue();
    expect(buttons()).toEqual(['Resume scale weight', 'Pause timer']);

    await fromCallback(() => component.unignoreScaleWeight());
    expect(buttons()).toEqual(['Ignore scale weight', 'Pause timer']);
  });

  it('hides the listening button once the brew flow starts listening', async () => {
    settings.bluetooth_scale_listening_threshold_active = true;
    await open();
    expect(buttons()).toEqual(['Start listening to scale', 'Start timer']);

    await fromCallback(() => component.startListening());
    expect(component.showListeningButton).toBeFalse();
    expect(buttons()).toEqual([]);
  });
});
