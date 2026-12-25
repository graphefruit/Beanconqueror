import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EMPTY } from 'rxjs';

import { BrewBeverageQuantityCalculatorComponent } from '../../../../app/brew/brew-beverage-quantity-calculator/brew-beverage-quantity-calculator.component';
import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type {
  BrewEvent,
  Measured,
} from '../../../../brew-session/brew-session';
import type { LagLesson } from '../../../../brew-session/rules/lag-lesson';
import type { StopCause } from '../../../../brew-session/rules/machine-stop-rules';
import type { StandingTime } from '../../../../brew-session/rules/start-rules';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { Vessel } from '../../../../classes/vessel/vessel';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIHelper } from '../../../../services/uiHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { BrewRecordings } from '../../../../stores/brews/brew-recordings';
import type { StopProgram } from '../../../../stores/preparations/stop-weight-rules';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { useFakeClock } from '../../../../test-utils/fake-clock';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { NO_SUPPLIERS } from '../../../../test-utils/no-suppliers';
import { BrewBrewingComponent } from '../brew-brewing.component';

/** A Sanremo YOU, as the barista mode asks it for the water of a shot that is over. */
const MACHINE_AFTER_A_SHOT = {
  connection: () => ({
    driver: { getActualShotData: () => ({ counterVol: 0 }) },
  }),
};

/** A stand-in for a timer field of the form, as the timer component reports. */
function timerField(seconds: number, milliseconds: number) {
  return {
    getSeconds: () => seconds,
    getMilliseconds: () => milliseconds,
    setTime: jasmine.createSpy('setTime'),
    isTimerRunning: () => false,
    beganAt: (): number | undefined => undefined,
    startTimer: jasmine.createSpy('startTimer'),
  };
}

/**
 * What the brew form takes from its timers, the scale and the calculators
 * into the brew, and what happens when the brew timer starts and stops.
 */
describe('BrewBrewingComponent brew values from timers and scale', () => {
  let hand: SessionByHand;
  let component: BrewBrewingComponent;
  let settings: Settings;
  let data: Brew;
  let graph: {
    timerStartPressed: jasmine.Spy;
    timerStarted: jasmine.Spy;
    awaitsShot: () => boolean;
    moveTimeAxis: jasmine.Spy;
    setFirstDripFromMachine: jasmine.Spy;
    sources: WritableSignal<StandingTime['suppliers']>;
    getAvgFlow: () => number;
    setLastShotInformation: () => void;
    flow_profile_raw: BrewFlow;
    shotProgram?: StopProgram;
    scaleLink: { weighs: () => boolean };
  };
  let showMessage: jasmine.Spy;
  let stopped: jasmine.Spy;
  let recordings: BrewRecordings;

  beforeEach(() => {
    settings = new Settings();
    settings.haptic_feedback_active = false;
    settings.brew_timer_start_delay_active = false;
    data = new Brew();
    showMessage = jasmine.createSpy('showMessage');
    recordings = new BrewRecordings();
    stopped = jasmine.createSpy('stopped');
    hand = new SessionByHand();
    graph = {
      timerStartPressed: jasmine
        .createSpy('timerStartPressed')
        .and.resolveTo(true),
      timerStarted: jasmine
        .createSpy('timerStarted')
        .and.callFake(() => hand.run.progress.begins()),
      awaitsShot: () => false,
      moveTimeAxis: jasmine.createSpy('moveTimeAxis'),
      setFirstDripFromMachine: jasmine.createSpy('setFirstDripFromMachine'),
      sources: signal({ ...NO_SUPPLIERS, machine: null }),
      getAvgFlow: () => 0,
      setLastShotInformation: () => undefined,
      flow_profile_raw: new BrewFlow(),
      // It weighs a shot to its end, or that would teach no lag.
      scaleLink: { weighs: () => true },
    };
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      session: () => hand.run,
      measured: new Map(),
      takenOver: {},
      recordings,
      timerSeconds: signal(0),
      brewStartedAt: signal<number | undefined>(undefined),
      settings,
      touchedGrind: new Set(),
      baristamode: false,
      brewBrewingGraphEl: graph,
      uiHelper: Object.create(UIHelper.prototype),
      uiAlert: { showMessage },
      uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
      platform: { is: () => true },
      timer: timerField(0, 0),
      timeTicked: { next: () => undefined },
      stopped: { next: stopped },
      scaleRecording: signal(false),
      graph: () => graph,
      beverageNote: signal(''),
      vesselWords: { t: (key: string) => key, grams: String },
      announcer: { announce: () => true },
    });
    spyOn(component, 'checkChanges').and.stub();
    // As it hears its session once that is open.
    const form = component as unknown as { brewTells(event: BrewEvent): void };
    hand.run.events$.subscribe((event) => form.brewTells(event));
  });

  afterEach(() => hand.run.dispose());

  describe('times from the timers', () => {
    const fields = [
      {
        name: 'brew time',
        timer: 'timer',
        seconds: 'brew_time',
        milliseconds: 'brew_time_milliseconds',
        changed: () => component.brewTimeTicked(),
      },
      {
        name: 'first drip time',
        timer: 'brewFirstDripTime',
        seconds: 'coffee_first_drip_time',
        milliseconds: 'coffee_first_drip_time_milliseconds',
        changed: () => component.coffeeFirstDripTimeChanged(undefined),
      },
      {
        name: 'blooming time',
        timer: 'brewCoffeeBloomingTime',
        seconds: 'coffee_blooming_time',
        milliseconds: 'coffee_blooming_time_milliseconds',
        changed: () => component.coffeeBloomingTimeChanged(undefined),
      },
      {
        name: 'temperature time',
        timer: 'brewTemperatureTime',
        seconds: 'brew_temperature_time',
        milliseconds: 'brew_temperature_time_milliseconds',
        changed: () => component.temperatureTimeChanged(undefined),
      },
      {
        name: 'grind time',
        timer: 'mill_timer',
        seconds: 'mill_timer',
        milliseconds: 'mill_timer_milliseconds',
        changed: () => component.millTimerChanged(undefined),
      },
    ];

    function withTimer(field: (typeof fields)[number], timer: unknown) {
      const property =
        field.timer === 'mill_timer' ? 'brewMillTimer' : field.timer;
      Object.assign(component, { [property]: timer });
    }

    for (const field of fields) {
      it(`stores the ${field.name} with milliseconds when they are turned on`, () => {
        settings.brew_milliseconds = true;
        withTimer(field, timerField(42, 380));

        field.changed();

        expect(data[field.seconds]).toBe(42);
        expect(data[field.milliseconds]).toBe(380);
      });

      it(`stores the ${field.name} without milliseconds when they are turned off`, () => {
        settings.brew_milliseconds = false;
        withTimer(field, timerField(42, 380));

        field.changed();

        expect(data[field.seconds]).toBe(42);
        expect(data[field.milliseconds]).toBe(0);
      });

      it(`stores a ${field.name} of 0 when the form has no such timer`, () => {
        settings.brew_milliseconds = true;
        data[field.seconds] = 42;
        data[field.milliseconds] = 380;
        withTimer(field, undefined);

        field.changed();

        expect(data[field.seconds]).toBe(0);
        expect(data[field.milliseconds]).toBe(0);
      });
    }

    it('writes the coffee brew time after the first drip while the brew time runs, and anew with a reset', () => {
      spyOn(UISettingsStorage, 'getInstance').and.returnValue({
        getSettings: () => settings,
      } as UISettingsStorage);
      const shown = document.createElement('span');
      Object.assign(component, {
        calculatedCoffeeBrewTime: { nativeElement: shown },
        timer: timerField(30, 0),
        language: () => 'de',
      });
      data.coffee_first_drip_time = 8;

      component.brewTimeTicked();

      expect(shown.textContent).toBe('0:22');

      // The first drip is gone as well by then.
      component.timer = timerField(0, 0) as unknown as typeof component.timer;
      component.brewTimeTicked();
      void hand.run.reset();
      expect(shown.textContent).toBe('0:00');
    });

    it('sets the first drip time to the running brew time', () => {
      settings.brew_milliseconds = true;
      Object.assign(component, { timer: timerField(7, 250) });

      component.setCoffeeDripTime(undefined);

      expect(data.coffee_first_drip_time).toBe(7);
      expect(data.coffee_first_drip_time_milliseconds).toBe(250);
    });

    it('keeps a first drip within the first second as one after a second, as 0 stands for none', () => {
      Object.assign(component, { timer: timerField(0, 250) });
      for (const milliseconds of [false, true]) {
        settings.brew_milliseconds = milliseconds;

        component.setCoffeeDripTime(undefined);

        expect(data.coffee_first_drip_time).toBe(1);
        expect(data.coffee_first_drip_time_milliseconds).toBe(0);
      }
    });

    it('marks the brew time as measured whenever the running timer ticks, also when a machine started it without an event', () => {
      component.timer = {
        ...timerField(28, 0),
        isTimerRunning: () => true,
      } as unknown as BrewBrewingComponent['timer'];

      component.brewTimeTicked();

      expect(component.measured.has('brew_time')).toBeTrue();
      // The graph's time axis runs with the timer.
      expect(graph.moveTimeAxis).toHaveBeenCalledTimes(1);
    });

    it('does not mark the brew time when the standing timer shows a time', () => {
      component.timer = timerField(
        28,
        0,
      ) as unknown as BrewBrewingComponent['timer'];

      component.brewTimeTicked();

      expect(component.measured.has('brew_time')).toBeFalse();
    });
  });

  /** The brew points at a vessel of this empty weight; none for undefined. */
  function withVessel(_weight: number | undefined): void {
    spyOn(data, 'getVessel').and.returnValue(
      _weight === undefined
        ? undefined
        : Object.assign(new Vessel(), { name: 'Carafe', weight: _weight }),
    );
  }

  describe('values from the scale', () => {
    beforeEach(() => {
      settings.text_to_speech_active = false;
      const scale = new SayingScale();
      hand.connect(scale);
      scale.weigh(356.437);
      Object.assign(component, {
        translate: { instant: (key: string) => key },
      });
    });

    it('takes the beverage quantity as the scale weight minus the vessel weight', () => {
      withVessel(320);

      component.bluetoothScaleSetBrewBeverageQuantityWeight();

      expect(data.brew_beverage_quantity).toBe(36.4);
    });

    it('takes the whole scale weight as beverage quantity without a vessel weight', () => {
      withVessel(0);

      component.bluetoothScaleSetBrewBeverageQuantityWeight();

      expect(data.brew_beverage_quantity).toBe(356.4);
    });

    it('takes the amount of water as the scale weight, without subtracting the vessel', () => {
      withVessel(320);

      component.bluetoothScaleSetBrewQuantityWeight();

      expect(data.brew_quantity).toBe(356.4);
    });

    it('leaves what was weighed with a tap when only an entered time is reset, as no brew is thrown away', async () => {
      component.bluetoothScaleSetBrewQuantityWeight();

      void hand.run.reset();

      expect(data.brew_quantity).toBe(356.4);
      // Saving keeps it, also where its field is not shown.
      expect(component.measured.has('brew_quantity')).toBeTrue();
    });
  });

  it('clears bloom time and first drip with the reset, also in the barista mode, but neither in the wait for the machine nor for the first weight', () => {
    const fields = {
      brewCoffeeBloomingTime: { initTimer: jasmine.createSpy('bloom') },
      brewFirstDripTime: { initTimer: jasmine.createSpy('drip') },
    };
    Object.assign(component, { ...fields, baristamode: true });
    const taken = {
      coffee_blooming_time: 10,
      coffee_blooming_time_milliseconds: 300,
      coffee_first_drip_time: 7,
      coffee_first_drip_time_milliseconds: 200,
    };
    Object.assign(data, taken);

    // The timer runs in that.
    hand.run.progress.waits('machine');
    component.noteMeasured('brew_time');
    void hand.run.reset();
    expect(data).toEqual(jasmine.objectContaining(taken));

    hand.run.progress.pass(() => {
      void hand.run.reset();
      hand.run.progress.waits('scale');
    });
    expect(data).toEqual(jasmine.objectContaining(taken));

    void hand.run.reset();
    expect(data).toEqual(
      jasmine.objectContaining({
        coffee_blooming_time: 0,
        coffee_blooming_time_milliseconds: 0,
        coffee_first_drip_time: 0,
        coffee_first_drip_time_milliseconds: 0,
      }),
    );
    for (const { initTimer } of Object.values(fields)) {
      expect(initTimer).toHaveBeenCalledTimes(1);
    }
  });

  it('clears those of an edited brew also with the wait for the first weight, which records it anew', () => {
    component.isEdit = true;
    Object.assign(data, { coffee_blooming_time: 8, coffee_first_drip_time: 6 });

    hand.run.progress.pass(() => {
      void hand.run.reset();
      hand.run.progress.waits('scale');
    });

    expect(data.coffee_blooming_time).toBe(0);
    expect(data.coffee_first_drip_time).toBe(0);
  });

  /** The session has these by now, and the form hears of it. */
  const measure = (values: Measured) => {
    hand.run.parts.measuredValues.take(values);
    component.takeMeasured();
  };

  it('writes what devices have measured into the brew, and only that', () => {
    Object.assign(data, { brew_quantity: 240, brew_temperature: 91 });

    measure({ beverage: 36.4, profile: 'Bloom' });
    expect(data).toEqual(
      jasmine.objectContaining({
        brew_quantity: 240,
        brew_beverage_quantity: 36.4,
        brew_temperature: 91,
        pressure_profile: 'Bloom',
      }),
    );
    expect([...component.measured.keys()]).toEqual(['brew_beverage_quantity']);

    measure({ water: 250, temperature: 93 });
    expect(data.brew_quantity).toBe(250);
    expect(data.brew_temperature).toBe(93);
  });

  it('leaves what somebody has typed since until the measured value is another one', () => {
    measure({ beverage: 36.4, temperature: 93 });
    Object.assign(data, { brew_beverage_quantity: 40, brew_temperature: 91 });

    measure({ beverage: 36.4, water: 250 });
    expect([data.brew_beverage_quantity, data.brew_temperature]).toEqual([
      40, 91,
    ]);

    measure({ beverage: 36.6 });
    expect([data.brew_beverage_quantity, data.brew_temperature]).toEqual([
      36.6, 91,
    ]);
  });

  it('gives an amount back with the reset also where a machine has weighed next to nothing', () => {
    data.brew_beverage_quantity = 31.3;
    hand.run.progress.begins('button');
    component.noteMeasured('brew_time');
    measure({ beverage: 0 });
    expect(data.brew_beverage_quantity).toBe(0);

    void hand.run.reset();
    expect(data.brew_beverage_quantity).toBe(31.3);
    expect(component.measured.size).toBe(0);
  });

  it('forgets a brew at once, as the next one can weigh while the devices are still set back', async () => {
    hand.connect(new SayingScale());
    hand.run.progress.begins('button');
    component.noteMeasured('brew_time');
    component.takeWeighed('water', 250);

    const reset = hand.run.reset();
    expect(data.brew_quantity).toBe(0);
    component.takeWeighed('water', 3);
    await reset;

    expect(data.brew_quantity).toBe(3);
  });

  describe('of a stored brew that is recorded anew', () => {
    const FILE = 'brews/brew-1_flow_profile.json';

    beforeEach(() => {
      data.flow_profile = FILE;
      component.isEdit = true;
    });

    it('drops its graph where a device is there, whose file stays until the brew is saved', () => {
      hand.connect(new SayingScale());
      void hand.run.reset();
      expect(data.flow_profile).toBe('');
    });

    it('keeps its graph where nothing is connected that could record another one', () => {
      void hand.run.reset();
      expect(data.flow_profile).toBe(FILE);
    });
  });

  describe('beverage quantity calculator', () => {
    let dismissedWith: unknown;
    let create: jasmine.Spy;

    beforeEach(() => {
      dismissedWith = undefined;
      create = jasmine.createSpy('create').and.callFake(() =>
        Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve({ data: dismissedWith }),
        }),
      );
      Object.assign(component, { modalController: { create } });
    });

    const vesselGiven = () =>
      (
        create.calls.mostRecent().args[0] as {
          componentProps: { vesselWeight: number };
        }
      ).componentProps.vesselWeight;

    it('starts with the vessel weight of the brew', async () => {
      withVessel(320);
      await component.calculateBrewBeverageQuantity();

      expect(create.calls.mostRecent().args[0].component).toBe(
        BrewBeverageQuantityCalculatorComponent,
      );
      expect(vesselGiven()).toBe(320);
    });

    it('starts without a vessel weight when the brew has none', async () => {
      withVessel(undefined);
      await component.calculateBrewBeverageQuantity();

      expect(vesselGiven()).toBe(0);
    });

    it('keeps the beverage quantity when the calculator hands back 0', async () => {
      data.brew_beverage_quantity = 36;
      dismissedWith = { brew_beverage_quantity: 0 };

      await component.calculateBrewBeverageQuantity();

      expect(data.brew_beverage_quantity).toBe(36);
    });

    it('takes the calculated quantity to one decimal', async () => {
      dismissedWith = { brew_beverage_quantity: 36.44 };

      await component.calculateBrewBeverageQuantity();

      expect(data.brew_beverage_quantity).toBe(36.4);
    });
  });

  describe('starting a timer that already shows a time', () => {
    const startTimer = () =>
      (component.timer as unknown as { startTimer: jasmine.Spy }).startTimer;

    /** The timer has counted 25 seconds of this brew. */
    beforeEach(() => {
      component.timer = {
        ...timerField(25, 0),
        isTimerRunning: () => true,
      } as unknown as BrewBrewingComponent['timer'];
      component.brewTimeTicked();
      component.timer.isTimerRunning = () => false;
    });

    const suppliedBy = (by: Partial<StandingTime['suppliers']>) =>
      graph.sources.set({ ...NO_SUPPLIERS, machine: null, ...by });
    const blockedWith = () =>
      showMessage.calls.mostRecent()?.args[0] as string | undefined;

    it('asks to reset the timer first while a scale weighs the brew', async () => {
      suppliedBy({ weight: 'scale' });

      await component.timerStartPressed('button');

      expect(blockedWith()).toBe(
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
      );
      expect(graph.timerStartPressed).not.toHaveBeenCalled();
    });

    it('asks to reset the timer first while a sensor measures the brew', async () => {
      suppliedBy({ pressure: 'pressureSensor' });
      await component.timerStartPressed('button');
      suppliedBy({ temperature: 'thermometer' });
      await component.timerStartPressed('button');

      expect(showMessage).toHaveBeenCalledTimes(2);
      expect(graph.timerStartPressed).not.toHaveBeenCalled();
    });

    it('gives the general hint while a machine weighs the brew', async () => {
      suppliedBy({
        machine: PreparationDeviceType.METICULOUS,
        weight: 'machine',
        pressure: 'machine',
      });

      await component.timerStartPressed('button');

      expect(blockedWith()).toBe(
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
      );
      expect(graph.timerStartPressed).not.toHaveBeenCalled();
    });

    it('goes on from the time shown when no device measures the brew', async () => {
      await component.timerStartPressed('button');

      expect(showMessage).not.toHaveBeenCalled();
      expect(graph.timerStartPressed).toHaveBeenCalled();
      expect(startTimer()).toHaveBeenCalled();
    });

    describe('that no timer of this brew has counted', () => {
      let resetWithoutEmit: jasmine.Spy;

      beforeEach(() => {
        resetWithoutEmit = jasmine
          .createSpy('resetWithoutEmit')
          .and.callFake(() => (data.brew_time = 0));
        component.measured.clear();
        Object.assign(component, {
          timer: { ...timerField(25, 0), resetWithoutEmit },
        });
        suppliedBy({ weight: 'scale' });
      });

      it('starts at 0 when it is that of the last brew', async () => {
        await component.timerStartPressed('pressure');

        expect(resetWithoutEmit).toHaveBeenCalledOnceWith(false);
        expect(showMessage).not.toHaveBeenCalled();
        expect(startTimer()).toHaveBeenCalled();
      });

      it('asks to reset it when it is stored with an edited brew', async () => {
        component.isEdit = true;

        await component.timerStartPressed('button');

        expect(blockedWith()).toBe(
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
        );
        expect(resetWithoutEmit).not.toHaveBeenCalled();
      });
    });

    it('starts a reset timer also with a scale', async () => {
      data.brew_time = 0;
      suppliedBy({ weight: 'scale' });

      await component.timerStartPressed('button');

      expect(showMessage).not.toHaveBeenCalled();
      expect(startTimer()).toHaveBeenCalled();
    });
  });

  describe('telling that the brew is recorded', () => {
    const tick = (running: boolean) => {
      Object.assign(component.timer, { isTimerRunning: () => running });
      component.brewTimeTicked();
    };

    // The machine starts the timer without the form; its ticks tell.
    it('follows the timer, whoever started or stopped it', () => {
      tick(true);
      expect(recordings.any()).toBeTrue();

      tick(false);
      expect(recordings.any()).toBeFalse();
    });

    it('ends with the form', () => {
      Object.assign(graph, { destroy: () => undefined });
      tick(true);

      component.ngOnDestroy();

      expect(recordings.any()).toBeFalse();
    });
  });

  /** The webhook looks ahead by half a second. */
  function useWebhook(): void {
    settings.brew_by_weight_webhook.active = true;
    settings.brew_by_weight_webhook.predictiveMode = true;
    settings.brew_by_weight_webhook.learnedLagTime = 0.5;
  }

  /**
   * A shot the webhook stopped 1 g before 36 g, and that weighed 37 g. It
   * writes frames only until it fires; the cup is weighed by the scale
   * after the drip.
   */
  function webhookShot(lag = 0.5): BrewFlow {
    const flow = new BrewFlow();
    const frame = { average_flow_rate: 2, target_weight: 36 };
    flow.brewbyweight = [
      {
        ...frame,
        calc_exceeds_weight: false,
        actual_scale_weight: 33.8,
        residual_lag_time: lag,
      },
      {
        ...frame,
        calc_exceeds_weight: true,
        actual_scale_weight: 35,
        residual_lag_time: lag,
      },
    ] as BrewFlow['brewbyweight'];
    flow.weight = [
      { actual_weight: 35 },
      { actual_weight: 36.6 },
      { actual_weight: 37 },
    ] as never;
    return flow;
  }

  /** A new brew that the webhook stopped: no machine ends it. */
  function stoppedByWebhook(
    settingsCommands: Pick<SettingsCommands, 'change'>,
  ): void {
    graph.flow_profile_raw = webhookShot();
    Object.assign(graph, { webhookWasCalled: true });
    Object.assign(component, {
      baristamode: false,
      settingsCommands,
      brewBrewingPreparationDeviceEl: {
        instancePreparationDevice: () => Promise.resolve(),
      },
    });
  }

  describe('saving automatically when the timer stops', () => {
    /** How the countdown closes: what was tapped, nothing when it ran out. */
    let close: (_role?: string) => void;
    let saved: jasmine.Spy;
    let showAutomaticSaveTimer: jasmine.Spy;
    let running: boolean;

    // Fails when the form leaves a timer behind.
    useFakeClock();

    afterEach(() => hand.run.dispose());

    beforeEach(() => {
      running = false;
      saved = jasmine.createSpy('automaticSave');
      showAutomaticSaveTimer = jasmine
        .createSpy('showAutomaticSaveTimer')
        .and.callFake(
          (_seconds: number, end: AbortSignal) =>
            new Promise((resolve) => {
              close = resolve;
              end.addEventListener('abort', () => resolve('cancel'));
            }),
        );
      settings.brew_save_automatic_active = true;
      settings.brew_save_automatic_active_delay = 4;
      Object.assign(graph, {
        destroy: () => undefined,
      });
      Object.assign(component, {
        uiToast: { showAutomaticSaveTimer },
        automaticSave: { emit: saved },
        modalController: { dismiss: jasmine.createSpy('dismiss') },
      });
      Object.assign(component.timer, { isTimerRunning: () => running });
      // Only a brew whose clock has run can go on.
      hand.run.clock.start();
      hand.run.clock.pause();
    });

    /** Lets the pending steps of the form run. */
    const settle = async () => {
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
      }
    };

    /** The timer stops, and the countdown shows where there is one. */
    async function stop(_by: StopCause): Promise<void> {
      void component.timerPaused(_by);
      await settle();
    }

    async function countdownRunsOut(): Promise<void> {
      close();
      await settle();
    }

    for (const by of ['button', 'flowEnded', 'weightReached'] as const) {
      it(`saves after the delay set, whatever stopped the brew: ${by}`, async () => {
        await stop(by);

        expect(showAutomaticSaveTimer).toHaveBeenCalledOnceWith(
          4,
          jasmine.any(AbortSignal),
        );
        expect(saved).not.toHaveBeenCalled();

        await countdownRunsOut();

        expect(saved).toHaveBeenCalledTimes(1);
      });
    }

    it('closes the live views over the form before it saves, and waits for none', async () => {
      const dismiss = jasmine
        .createSpy('dismiss')
        .and.returnValue(new Promise(() => undefined));
      Object.assign(component, { modalController: { dismiss } });

      await stop('button');
      await countdownRunsOut();

      expect(dismiss.calls.allArgs().map(([, , id]) => id as string)).toEqual([
        'brew-flow',
        'brew-maximize-controls',
      ]);
      expect(dismiss).toHaveBeenCalledBefore(saved);
      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('leaves no error behind when no live view is open', async () => {
      Object.assign(component, {
        modalController: {
          dismiss: () => Promise.reject(new Error('overlay does not exist')),
        },
      });

      await jasmine.spyOnGlobalErrorsAsync(async (reported) => {
        await stop('button');
        await countdownRunsOut();
        // The browser reports a rejection nobody caught with the next task.
        await new Promise((resolve) => requestAnimationFrame(resolve));

        expect(reported).not.toHaveBeenCalled();
      });
    });

    it('does not save when the user cancels in the toast', async () => {
      await stop('button');
      close('cancel');
      await settle();

      expect(saved).not.toHaveBeenCalled();
    });

    it('does not save when saving automatically is turned off', async () => {
      settings.brew_save_automatic_active = false;

      await stop('button');

      expect(showAutomaticSaveTimer).not.toHaveBeenCalled();
    });

    it('tells the live view of the stop unless it saves', async () => {
      await stop('button');
      await countdownRunsOut();
      expect(stopped).not.toHaveBeenCalled();

      await stop('button');
      close('cancel');
      await settle();
      expect(stopped).toHaveBeenCalledTimes(1);

      settings.brew_save_automatic_active = false;
      await stop('button');
      expect(stopped).toHaveBeenCalledTimes(2);
    });

    it('does not tell it of a stop while an earlier one counts down, or when the brew is saved by hand', async () => {
      await stop('flowEnded');
      await stop('flowEnded');
      expect(stopped).not.toHaveBeenCalled();

      await countdownRunsOut();
      await stop('saving');
      expect(stopped).not.toHaveBeenCalled();
    });

    describe('in barista mode', () => {
      beforeEach(() =>
        Object.assign(component, {
          baristamode: true,
          machine: MACHINE_AFTER_A_SHOT,
          lastShotInformation: { emit: () => undefined },
        }),
      );

      it('does not save', async () => {
        await stop('weightReached');

        expect(showAutomaticSaveTimer).not.toHaveBeenCalled();
      });

      it('leaves the live view open for the next shot', async () => {
        await stop('weightReached');

        expect(stopped).not.toHaveBeenCalled();
      });
    });

    it('counts nothing down while a stored brew is edited', async () => {
      component.isEdit = true;

      await stop('button');

      expect(showAutomaticSaveTimer).not.toHaveBeenCalled();
    });

    const ways: { name: string; leave: () => unknown }[] = [
      {
        name: 'the brew goes on',
        leave: () => hand.run.resume('button'),
      },
      { name: 'the brew is reset', leave: () => hand.run.reset() },
      {
        name: 'the brew is saved by hand or the form closes',
        leave: () => component.endAutomaticSave(),
      },
      { name: 'the form is gone', leave: () => component.ngOnDestroy() },
    ];
    for (const { name, leave } of ways) {
      it(`ends when ${name}, and the next stop counts anew`, async () => {
        await stop('button');

        void leave();
        const end = showAutomaticSaveTimer.calls.mostRecent()
          .args[1] as AbortSignal;
        // At once: the time that passes until the devices follow could save.
        expect(end.aborted).toBeTrue();
        await countdownRunsOut();
        expect(saved).not.toHaveBeenCalled();
        expect(stopped).not.toHaveBeenCalled();

        await stop('button');
        await countdownRunsOut();
        expect(showAutomaticSaveTimer).toHaveBeenCalledTimes(2);
        expect(saved).toHaveBeenCalledTimes(1);
      });

      it(`never shows when ${name} while the lag of the webhook is still stored`, async () => {
        let settingsStored: () => void;
        useWebhook();
        stoppedByWebhook({
          change: () =>
            new Promise((resolve) => (settingsStored = () => resolve(true))),
        });
        await stop('button');
        expect(showAutomaticSaveTimer).not.toHaveBeenCalled();

        void leave();
        settingsStored();
        await settle();

        expect(showAutomaticSaveTimer).not.toHaveBeenCalled();
        expect(saved).not.toHaveBeenCalled();
      });
    }

    it('does not save when the brew goes on in the moment the toast closes', async () => {
      await stop('button');

      close('timeout');
      hand.run.resume('button');
      await settle();

      expect(saved).not.toHaveBeenCalled();
    });

    it('counts down again after a stop that could not be followed to its end', async () => {
      settings.haptic_feedback_active = true;
      settings.haptic_feedback_brew_stopped = true;
      const vibrate = jasmine
        .createSpy('vibrate')
        .and.throwError('it cannot vibrate');
      Object.assign(component, { hapticService: { vibrate } });
      await expectAsync(component.timerPaused('button')).toBeRejectedWithError(
        'it cannot vibrate',
      );

      vibrate.and.stub();
      await stop('button');
      await countdownRunsOut();

      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('counts nothing down when a running brew is saved by hand', async () => {
      await stop('saving');

      expect(showAutomaticSaveTimer).not.toHaveBeenCalled();
    });

    it('counts nothing down when the brew runs again by the time the lag is stored', async () => {
      useWebhook();
      stoppedByWebhook({
        change: () => {
          running = true;
          return Promise.resolve(true);
        },
      });

      await stop('button');

      expect(running).toBeTrue();

      expect(showAutomaticSaveTimer).not.toHaveBeenCalled();
    });

    it('keeps one countdown when the machine reports the end several times', async () => {
      await stop('flowEnded');
      await stop('flowEnded');
      await stop('flowEnded');

      expect(showAutomaticSaveTimer).toHaveBeenCalledTimes(1);

      await countdownRunsOut();
      expect(saved).toHaveBeenCalledTimes(1);
    });
  });

  describe('learning the lag time of a Sanremo YOU', () => {
    let setLag: jasmine.Spy<
      (program: number, lesson: LagLesson) => Promise<void>
    >;

    beforeEach(() => {
      setLag = jasmine.createSpy('setResidualLagTimeByProgram');
      settings.brew_save_automatic_active = false;
      Object.assign(component, {
        baristamode: true,
        machine: MACHINE_AFTER_A_SHOT,
        lastShotInformation: { emit: () => undefined },
      });
    });

    /** Stops a shot that was asked to stop at the target weight. */
    async function stopShot(
      oldLag: number,
      shot: {
        target: number;
        flowAtStop: number;
        finalWeight: number;
        stopped?: boolean;
      },
    ): Promise<number | undefined> {
      Object.assign(component, {
        brewBrewingPreparationDeviceEl: {
          setResidualLagTimeByProgram: setLag,
        },
      });
      graph.shotProgram = 'P2';
      const flow = new BrewFlow();
      flow.weight = [{ actual_weight: shot.finalWeight } as never];
      flow.brewbyweight = [
        {
          calc_exceeds_weight: false,
          average_flow_rate: shot.flowAtStop,
          target_weight: shot.target,
          actual_scale_weight: shot.target - 2,
          residual_lag_time: oldLag,
        },
        {
          calc_exceeds_weight: shot.stopped ?? true,
          average_flow_rate: shot.flowAtStop,
          target_weight: shot.target,
          actual_scale_weight: shot.target - 1,
          residual_lag_time: oldLag,
        },
        {
          calc_exceeds_weight: false,
          average_flow_rate: 0,
          target_weight: shot.target,
          actual_scale_weight: shot.finalWeight,
          residual_lag_time: oldLag,
        },
      ] as never;
      graph.flow_profile_raw = flow;

      await component.timerPaused('button');

      return setLag.calls.mostRecent()?.args[1].lag;
    }

    it('lengthens the lag time by half the time the shot ran over', async () => {
      // 1 g over at 2 g/s is 0.5 s too late: half of it is learned.
      expect(
        await stopShot(0.5, { target: 36, flowAtStop: 2, finalWeight: 37 }),
      ).toBe(0.75);
      // Of the second program, which ran with half a second.
      expect(setLag).toHaveBeenCalledOnceWith(2, { used: 0.5, lag: 0.75 });
    });

    it('shortens the lag time by half the time the shot stayed under', async () => {
      expect(
        await stopShot(0.5, { target: 36, flowAtStop: 2, finalWeight: 35 }),
      ).toBe(0.25);
    });

    it('rounds the lag time to 0.05 s', async () => {
      expect(
        await stopShot(0.5, { target: 36, flowAtStop: 2, finalWeight: 36.33 }),
      ).toBe(0.6);
    });

    it('keeps the lag time between 0.1 s and 2 s', async () => {
      expect(
        await stopShot(1.9, { target: 36, flowAtStop: 2, finalWeight: 46 }),
      ).toBe(2);
      expect(
        await stopShot(0.2, { target: 36, flowAtStop: 2, finalWeight: 30 }),
      ).toBe(0.1);
    });

    it('keeps the lag time when the shot was stopped by hand', async () => {
      expect(
        await stopShot(0.5, {
          target: 36,
          flowAtStop: 2,
          finalWeight: 40,
          stopped: false,
        }),
      ).toBeUndefined();
    });

    it('keeps the lag time when hardly anything flowed at the stop', async () => {
      expect(
        await stopShot(0.5, { target: 36, flowAtStop: 0.05, finalWeight: 40 }),
      ).toBeUndefined();
    });

    it('logs a lag time that could not be saved', async () => {
      const failure = new Error('write failed');
      setLag.and.returnValue(Promise.reject(failure));
      const error = jasmine.createSpy('error');
      Object.assign(component, { uiLog: { log: () => undefined, error } });

      await stopShot(0.5, { target: 36, flowAtStop: 2, finalWeight: 37 });

      expect(error).toHaveBeenCalledWith(
        'Sanremo lag time could not be learned',
        failure,
      );
    });

    it('logs the last shot information that could not be handed on', async () => {
      const failure = new Error('emit failed');
      const error = jasmine.createSpy('error');
      data.preparationDeviceBrew.params = { stopAtWeightP2: 36 } as never;
      Object.assign(component, {
        uiLog: { log: () => undefined, error },
        lastShotInformation: {
          emit: () => {
            throw failure;
          },
        },
      });

      await stopShot(0.5, { target: 36, flowAtStop: 2, finalWeight: 36 });

      expect(error).toHaveBeenCalledWith(
        'Last shot information could not be handed on',
        failure,
      );
    });

    it('keeps the lag time when the shot hit the target', async () => {
      expect(
        await stopShot(0.5, { target: 36, flowAtStop: 2, finalWeight: 36 }),
      ).toBeUndefined();
    });

    it('learns from a shot once, whatever stops the timer again', async () => {
      await stopShot(0.5, { target: 36, flowAtStop: 2, finalWeight: 36 });
      // It hit the target; what comes on top now is no lag.
      graph.flow_profile_raw.brewbyweight.at(-1).actual_scale_weight = 40;

      await component.timerPaused('button');

      expect(setLag).not.toHaveBeenCalled();
    });
  });

  describe('learning the lag time of the brew by weight webhook', () => {
    let db: MemoryDatabase;
    const storedLag = () =>
      db.entry<ISettings>('SETTINGS').brew_by_weight_webhook.learnedLagTime;

    beforeEach(async () => {
      settings.brew_save_automatic_active = false;
      useWebhook();
      db = new MemoryDatabase();
      db.values.set('SETTINGS', [JSON.parse(JSON.stringify(settings))]);
      TestBed.configureTestingModule({ providers: db.providers() });
      const storage = TestBed.inject(UISettingsStorage);
      await storage.initializeStorage();
      await storage.storageReady();
      settings = storage.getSettings();
      Object.assign(component, { settings });
      stoppedByWebhook(TestBed.inject(SettingsCommands));
    });

    it('learns like the machine, stores it and stops the next shot with it', async () => {
      await component.timerPaused('button');

      expect(storedLag()).toBe(0.75);
      expect(settings.brew_by_weight_webhook.learnedLagTime).toBe(0.75);
    });

    it('stores the lag alone, so settings that were read anew since the form opened stay', async () => {
      const before = db.entry<ISettings>('SETTINGS');
      db.values.set('SETTINGS', [
        {
          ...before,
          wake_lock: true,
          brew_by_weight_webhook: {
            ...before.brew_by_weight_webhook,
            url: 'http://moved.test',
          },
        },
      ]);
      // As after an import.
      await TestBed.inject(UISettingsStorage).reinitializeStorage();

      await component.timerPaused('button');

      const stored = db.entry<ISettings>('SETTINGS');
      expect(stored.wake_lock).toBeTrue();
      expect(stored.brew_by_weight_webhook.url).toBe('http://moved.test');
      expect(storedLag()).toBe(0.75);
    });

    it('learns from what the scale weighed, not from the frame it fired at', async () => {
      // On target in the cup: the lag stays, it must not shrink by itself.
      graph.flow_profile_raw.weight = [
        { actual_weight: 35 },
        { actual_weight: 36 },
      ] as never;

      await component.timerPaused('button');

      expect(storedLag()).toBe(0.5);
      expect(db.writes('SETTINGS')).toBe(0);
    });

    it('learns nothing without a weight of the scale', async () => {
      graph.flow_profile_raw.weight = [];

      await component.timerPaused('button');

      expect(storedLag()).toBe(0.5);
    });

    it('learns from a shot once, whatever stops the timer again', async () => {
      await component.timerPaused('button');
      await component.timerPaused('button');
      expect(storedLag()).toBe(0.75);

      graph.flow_profile_raw = webhookShot(0.75);
      await component.timerPaused('button');
      expect(storedLag()).toBe(1);
    });

    it('learns from a shot that was paused before it was stopped', async () => {
      const recording = graph.flow_profile_raw;
      const [before, stop] = recording.brewbyweight;
      recording.brewbyweight = [before];
      await component.timerPaused('button');
      expect(storedLag()).toBe(0.5);

      recording.brewbyweight = [before, stop];
      await component.timerPaused('button');

      expect(storedLag()).toBe(0.75);
    });

    it('learns nothing from the graph of a stored brew, whose shot taught the lag when it was brewed', async () => {
      const stored = webhookShot();
      graph.flow_profile_raw = new BrewFlow();
      Object.assign(graph, {
        instance: () => {
          graph.flow_profile_raw = stored;
          return Promise.resolve();
        },
      });
      await openToEdit();

      // Without a device its clock goes on, as the same recording.
      await component.timerPaused('button');
      expect(storedLag()).toBe(0.5);

      // Recorded anew it is another shot.
      graph.flow_profile_raw = webhookShot();
      await component.timerPaused('button');
      expect(storedLag()).toBe(0.75);
    });

    it('learns from a stored brew without a graph that is brewed only now', async () => {
      const recording = new BrewFlow();
      graph.flow_profile_raw = recording;
      Object.assign(graph, { instance: () => Promise.resolve() });
      await openToEdit();
      Object.assign(recording, webhookShot());

      await component.timerPaused('button');

      expect(storedLag()).toBe(0.75);
    });

    /** Opens the form on a stored brew; resolves once it has loaded. */
    function openToEdit(): Promise<void> {
      spyOn(component, 'setChoosenPreparation');
      spyOn(component, 'setChoosenMill');
      spyOn(component, 'applyBeanPreset');
      spyOn(component, 'changedRating');
      spyOn(component, 'getPreparation').and.returnValue(new Preparation());
      spyOn(component, 'refractometerConnected').and.returnValue(false);
      return new Promise((resolve) => {
        Object.assign(component, {
          isEdit: true,
          allFieldsBuilt: Promise.resolve(),
          loaded: { emit: resolve },
          changeDetectorRef: { markForCheck: () => undefined },
          bleManager: { attachOnEvent: () => EMPTY },
          destroyRef: { onDestroy: () => () => undefined },
          espresso: () => true,
        });
        void component.ngAfterViewInit();
      });
    }

    it('keeps a stored lag of 0 seconds as it was', async () => {
      // A new installation stores 0; the stop always used it as 0 s.
      settings.brew_by_weight_webhook.learnedLagTime = 0;
      graph.flow_profile_raw = webhookShot(0);
      graph.flow_profile_raw.weight = [{ actual_weight: 36 }] as never;

      await component.timerPaused('button');

      // From 0 s on target the learning only moves up to its minimum.
      expect(storedLag()).toBe(0.1);
    });

    it('starts learning from half a second when nothing was learned yet', async () => {
      settings.brew_by_weight_webhook.learnedLagTime = undefined;

      await component.timerPaused('button');

      expect(storedLag()).toBe(0.75);
    });

    it('learns nothing in the barista mode, which does not use the webhook', async () => {
      Object.assign(component, {
        baristamode: true,
        machine: MACHINE_AFTER_A_SHOT,
        lastShotInformation: { emit: () => undefined },
        brewBrewingPreparationDeviceEl: {
          setResidualLagTimeByProgram: () => Promise.resolve(),
        },
      });

      await component.timerPaused('button');

      expect(storedLag()).toBe(0.5);
      expect(db.writes('SETTINGS')).toBe(0);
    });

    it('learns nothing when the machine ended the shot', async () => {
      Object.assign(graph, { webhookWasCalled: false });

      await component.timerPaused('button');

      expect(storedLag()).toBe(0.5);
    });

    it('learns nothing without the predictive mode', async () => {
      settings.brew_by_weight_webhook.predictiveMode = false;

      await component.timerPaused('button');

      expect(storedLag()).toBe(0.5);
      expect(db.writes('SETTINGS')).toBe(0);
    });
  });
});
