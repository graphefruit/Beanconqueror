import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Settings } from '../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UILog } from '../../services/uiLog';
import { DeviceState } from '../../stores/devices/device-state';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BREW_FORM } from '../brew-modes';
import type {
  BrewPlan,
  BrewSession,
  BrewSessionOptions,
  MachineMoment,
} from '../brew-session';
import { BrewSessions, openForFormerForm } from '../brew-sessions.service';
import type { FormerFormSession } from '../former-form';
import { RecordedPressure } from './recorded-devices';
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
  const plan = signal(AN_ESPRESSO);
  let screen: EnvironmentInjector;
  let session: FormerFormSession;
  let sensor: RecordedPressure;
  let moments$: Subject<MachineMoment>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: { scaleTarget: () => '' },
        },
        { provide: Platform, useValue: { is: () => true } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: TranslateService, useValue: {} },
        { provide: UILog, useValue: {} },
      ],
    });
    plan.set(AN_ESPRESSO);
    sensor = new RecordedPressure();
    moments$ = new Subject();
    TestBed.inject(DeviceState).setPressureDevice(sensor);
    screen = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    session = runInInjectionContext(screen, () =>
      openForFormerForm({
        mode: BREW_FORM,
        plan,
        machine: { connection: signal(undefined), moments$ },
        marks: () => [],
        clockSetBySession: () => undefined,
        cover: (work) => work(),
        countsDown: () => undefined,
        uncover: () => Promise.resolve(),
        showsTime: () => true,
        timeIsEntered: () => false,
      }),
    );
    await session.open();
    TestBed.tick();
  });

  it('follows by itself what changes who measures the brew', () => {
    expect(sensor.commands).toEqual(['ZERO', 'ENABLE']);

    plan.set({ ...AN_ESPRESSO, style: PREPARATION_STYLE_TYPE.POUR_OVER });
    TestBed.tick();
    expect(sensor.commands).toEqual(['ZERO', 'ENABLE', 'DISABLE']);

    screen.destroy();
  });

  it('ends with the screen, and nothing that changes later reaches a device', () => {
    let isTold = true;
    session.readings.changes$.subscribe({ complete: () => (isTold = false) });

    screen.destroy();
    expect(isTold).toBeFalse();
    expect(moments$.observed).toBeFalse();
    const sent = [...sensor.commands];

    plan.set({ ...AN_ESPRESSO, style: PREPARATION_STYLE_TYPE.POUR_OVER });
    TestBed.tick();
    expect(sensor.commands).toEqual(sent);
  });
});
