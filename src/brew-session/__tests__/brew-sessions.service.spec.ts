import {
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Settings } from '../../classes/settings/settings';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ScaleSwitch } from '../../services/scale-switch.service';
import { UILog } from '../../services/uiLog';
import { UINotice } from '../../services/uiNotice.service';
import { BrewRecordings } from '../../stores/brews/brew-recordings';
import { DeviceState } from '../../stores/devices/device-state';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from '../brew-modes';
import type {
  BrewPlan,
  BrewSession,
  BrewSessionOptions,
  MachineConnection,
  MachineMoment,
} from '../brew-session';
import { BrewSessions } from '../brew-sessions.service';
import type { FormerFormSession } from '../former-form';
import { openForFormerForm } from '../run-brew';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { AN_ESPRESSO } from './session-by-hand';

describe('BrewSessions', () => {
  it('can be replaced where a screen is shown without a brew behind it', () => {
    const opened: BrewSessionOptions[] = [];
    const standIn = {} as BrewSession;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BrewSessions,
          useValue: {
            open: (options: BrewSessionOptions) => {
              opened.push(options);
              return standIn;
            },
          },
        },
      ],
    });
    const options = { mode: BREW_FORM, plan: () => ({}) as BrewPlan };

    expect(TestBed.inject(BrewSessions).open(options)).toBe(standIn);
    expect(opened).toEqual([options]);
  });
});

/** What a session does with the app is in the specs of whole brews. */
describe('A session that a screen has opened', () => {
  const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
  const plan = signal(AN_ESPRESSO);
  /** Undefined as long as it is looked for. */
  const connection = signal<MachineConnection | undefined>(undefined);
  let screen: EnvironmentInjector;
  let session: FormerFormSession;
  let sensor: RecordedPressure;
  let moments$: Subject<MachineMoment>;
  let bluetooth$: Subject<CoffeeBluetoothServiceEvent>;
  let scaleFor: jasmine.Spy;
  let noticed: jasmine.Spy;

  beforeEach(async () => {
    bluetooth$ = new Subject();
    noticed = jasmine.createSpy('show');
    scaleFor = jasmine.createSpy('follow');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: { attachOnEvent: () => bluetooth$, scaleTarget: () => '' },
        },
        { provide: Platform, useValue: { is: () => true } },
        { provide: ScaleSwitch, useValue: { follow: scaleFor } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: TranslateService, useValue: {} },
        { provide: UILog, useValue: {} },
        { provide: UINotice, useValue: { show: noticed } },
      ],
    });
    plan.set(AN_ESPRESSO);
    connection.set(undefined);
    sensor = new RecordedPressure();
    TestBed.inject(DeviceState).setPressureDevice(sensor);
    await open();
  });

  function newScreen(): void {
    leave();
    moments$ = new Subject();
    screen = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  }

  async function open(mode: BrewMode = BREW_FORM): Promise<void> {
    newScreen();
    session = runInInjectionContext(screen, () =>
      openForFormerForm({
        mode,
        plan,
        machine: { connection, moments$ },
        marks: () => [],
        clockSetBySession: () => undefined,
        cover: (work) => work(),
        countsDown: () => undefined,
        uncover: () => Promise.resolve(),
        coversUntilShot: () => undefined,
        scaleStyle: () => plan().style,
        showsTime: () => true,
      }),
    );
    await session.open();
    TestBed.tick();
  }

  afterEach(() => leave());

  /** Also once more: an injector can be destroyed only once. */
  function leave(): void {
    screen?.destroy();
    screen = undefined;
  }

  const choose = (style: PREPARATION_STYLE_TYPE) => {
    plan.set({ ...AN_ESPRESSO, style });
    TestBed.tick();
  };

  it('follows by itself what changes who measures the brew', () => {
    expect(sensor.commands).toEqual(['ZERO', 'ENABLE']);

    choose(POUR_OVER);
    expect(sensor.commands).toEqual(['ZERO', 'ENABLE', 'DISABLE']);
  });

  it('hears of each device that comes or goes', () => {
    const state = TestBed.inject(DeviceState);
    const scale = new RecordedScale();
    state.setScale(scale);
    bluetooth$.next(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);
    expect(scale.flowChange.observed).toBeTrue();

    state.setScale(null);
    bluetooth$.next(CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE);
    bluetooth$.next(CoffeeBluetoothServiceEvent.CONNECTED_REFRACTOMETER);
    expect(scale.flowChange.observed).toBeFalse();
    expect(sensor.commands).toEqual(['ZERO', 'ENABLE']);
  });

  it('looks for the scale of its method on opening and on each change of that', () => {
    expect(scaleFor.calls.allArgs()).toEqual([[ESPRESSO, true]]);

    choose(POUR_OVER);
    expect(scaleFor.calls.allArgs()).toEqual([
      [ESPRESSO, true],
      [POUR_OVER, false],
    ]);
  });

  it('takes the scale for espresso in a series, and looks for none beside a stored brew', async () => {
    plan.set({ ...AN_ESPRESSO, style: POUR_OVER });
    scaleFor.calls.reset();
    await open(BARISTA_SERIES);
    expect(scaleFor).toHaveBeenCalledOnceWith(ESPRESSO, true);

    scaleFor.calls.reset();
    await open(STORED_BREW);
    expect(scaleFor).not.toHaveBeenCalled();
  });

  it('keeps the scale of a brew until its reset, also after its end', async () => {
    scaleFor.calls.reset();
    await session.start('button');
    choose(POUR_OVER);
    session.stop('button');
    TestBed.tick();
    expect(scaleFor).not.toHaveBeenCalled();

    void session.reset();
    TestBed.tick();
    expect(scaleFor).toHaveBeenCalledOnceWith(POUR_OVER, false);
  });

  it('tells the app that a brew runs, whoever has started or stopped it, until it ends', async () => {
    const recordings = TestBed.inject(BrewRecordings);
    expect(recordings.any()).toBeFalse();
    await session.start('button');
    expect(recordings.any()).toBeTrue();
    session.stop('machineEnded');
    expect(recordings.any()).toBeFalse();

    session.resume('scaleButton');
    expect(recordings.any()).toBeTrue();
    leave();
    expect(recordings.any()).toBeFalse();
  });

  it('ends with the screen, and nothing that changes later reaches a device', () => {
    let isTold = true;
    session.readings.changes$.subscribe({ complete: () => (isTold = false) });

    leave();
    expect(isTold).toBeFalse();
    expect(moments$.observed).toBeFalse();
    expect(bluetooth$.observed).toBeFalse();
    const sent = [...sensor.commands];

    choose(POUR_OVER);
    expect(sensor.commands).toEqual(sent);
  });
  describe('for itself', () => {
    let scale: RecordedScale;
    const openForScreen = () => {
      newScreen();
      const opened = runInInjectionContext(screen, () =>
        inject(BrewSessions).open({
          mode: BREW_FORM,
          plan,
          machine: { connection, moments$ },
        }),
      );
      TestBed.tick();
      return opened;
    };

    beforeEach(() => {
      scale = new RecordedScale();
      TestBed.inject(DeviceState).setScale(scale);
    });

    it('gets the devices ready once the machine is found or not, and only once', async () => {
      const lookedFor: MachineConnection = {
        type: PreparationDeviceType.SANREMO_YOU,
        connected: undefined,
        driver: undefined,
        lag: () => 0,
      };
      connection.set(lookedFor);
      const opened = openForScreen();
      expect(opened.busy()).toEqual({ why: 'machine' });
      expect(scale.commands).toEqual([]);

      connection.set({ ...lookedFor, connected: false });
      TestBed.tick();
      expect(scale.commands).toEqual(['TARE']);
      expect(opened.busy()).toBeNull();

      connection.set(undefined);
      TestBed.tick();
      expect(scale.commands).toEqual(['TARE']);
    });

    it('is worked by what it offers, and stops the timer of the scale as it goes', async () => {
      const opened = openForScreen();
      expect(opened.offers().has('start')).toBeTrue();
      opened.press('start');
      await new Promise((resolve) => setTimeout(resolve));
      expect(opened.state().phase).toBe('running');

      const before = scale.commands.length;
      leave();
      expect(scale.commands.slice(before)).toEqual(['STOP']);
      opened.press('finish');
      expect(opened.state().phase).toBe('running');
    });
  });
});
