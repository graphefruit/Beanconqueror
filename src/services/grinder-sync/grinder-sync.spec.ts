import {
  createEnvironmentInjector,
  EnvironmentInjector,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Capacitor } from '@capacitor/core';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { GrinderType } from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { Mill } from '../../classes/mill/mill';
import { IMill } from '../../interfaces/mill/iMill';
import { DeviceState } from '../../stores/devices/device-state';
import { SentField, SyncField } from '../../stores/mills/grinder-sync-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { fakePlatform } from '../../test-utils/fake-bluetooth-access';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { FakeGrinderRadio } from '../../test-utils/fake-grinder-radio';
import { Announcer } from '../a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { GrinderConnection } from '../coffeeBluetoothDevices/grinder-connection';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import { GrinderSync, GrinderSyncHost } from './grinder-sync';

const A = 'AA:BB:CC:DD:EE:8A';
const B = 'AA:BB:CC:DD:EE:8B';
const NAME_A = 'BOOKOO MT80 0A1B2C3D';
const NAME_B = 'BOOKOO MT80 4E5F6071';
const ALL: readonly SyncField[] = ['grind_size', 'mill_speed', 'mill_feed'];

const TEXTS = {
  GRINDER_SYNC: {
    BREW_FORM_GRINDER_CONNECTED_SCREEN_READER: '{{grinderName}} is connected.',
    BREW_FORM_GRINDER_DISCONNECTED_SCREEN_READER: '{{grinderName}} is gone.',
    BREW_FORM_GRINDER_UNREACHABLE_SCREEN_READER: '{{grinderName}} is away.',
    BREW_FORM_GRIND_SIZE_REACHED_SCREEN_READER: 'Grind size set.',
    BREW_FORM_GRIND_SIZE_TAKEN_SCREEN_READER: 'Grind {{grindSizeInMicrons}}.',
    BREW_FORM_SPEED_TAKEN_SCREEN_READER: 'Speed {{revolutionsPerMinute}}.',
    BREW_FORM_BEAN_FEED_TAKEN_SCREEN_READER: 'Feed {{beanFeed}}.',
  },
};

function motto(
  uuid: string,
  device?: readonly [string, string],
  fields: Partial<IMill> = {},
): IMill {
  const mill = Object.assign(
    new Mill(),
    {
      name: `Motto ${uuid}`,
      model: 'bookoo-motto-80',
      grind_scale: { kind: 'micron', step: 1, min: 0, max: 1000 },
      has_adjustable_feed: true,
    },
    device && {
      connectedMillDevice: {
        type: GrinderType.BOOKOO_MOTTO,
        bluetoothId: device[0],
        bluetoothName: device[1],
        label: '',
        stayConnected: true,
      },
    },
    fields,
  );
  mill.config.uuid = uuid;
  return mill;
}

/** The form of a brew, without the form. */
class Form implements GrinderSyncHost {
  public readonly active = signal(true);
  public readonly mill = signal('a');
  public readonly shown = signal<ReadonlySet<SyncField>>(new Set(ALL));
  public readonly values = signal<Record<SyncField, string | number>>({
    grind_size: '',
    mill_speed: 0,
    mill_feed: 0,
  });
  public readonly cleared = signal<ReadonlySet<SyncField>>(new Set());
  public readonly typing = signal<SyncField | undefined>(undefined);
  public readonly puts: Partial<Record<SyncField, string | number>>[] = [];

  public put(values: Partial<Record<SyncField, string | number>>): void {
    this.puts.push(values);
    this.set(values);
  }

  public set(values: Partial<Record<SyncField, string | number>>): void {
    this.values.update((now) => ({ ...now, ...values }));
  }
}

describe('GrinderSync', () => {
  let radio: FakeGrinderRadio;
  let mills: WritableSignal<IMill[]>;
  let form: Form;
  let sync: GrinderSync;
  let scope: EnvironmentInjector;
  let said: string[];
  let toast: jasmine.Spy;
  let platform: jasmine.Spy;
  let logs: string[];
  let logging: Subscription;

  useFakeClock();

  beforeEach(() => {
    radio = new FakeGrinderRadio();
    radio.install();
    radio.around.set(A, NAME_A);
    radio.around.set(B, NAME_B);
    platform = spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
    mills = signal([
      motto('a', [A, NAME_A]),
      motto('b', [B, NAME_B]),
      motto('new'),
      motto('other', undefined, { model: undefined }),
    ]);
    form = new Form();
    said = [];
    logs = [];
    logging = Logger.attachOnLog().subscribe(({ log }) => logs.push(log));
    toast = jasmine.createSpy('toast');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries: mills } },
        {
          provide: Platform,
          useFactory: () => fakePlatform(Capacitor.getPlatform() as 'ios'),
        },
        {
          provide: Announcer,
          useValue: { announce: (text: string) => text && said.push(text) },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({}) },
        },
        {
          provide: UIToast,
          useValue: {
            showInfoToast: toast,
            showNoteToast: toast,
            showErrorToast: toast,
          },
        },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIHelper, useValue: { isActualAppStateActive: () => true } },
        { provide: UILog, useValue: { error: () => undefined } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', TEXTS);
    translate.use('en');
  });

  afterEach(async () => {
    close();
    await pass();
    logging.unsubscribe();
    radio.uninstall();
    expect(toast).not.toHaveBeenCalled();
  });

  /** Time goes by, and what follows from it is worked on. */
  async function pass(ms = 0): Promise<void> {
    const until = Date.now() + ms;
    do {
      await advance(Math.min(50, until - Date.now()));
      TestBed.tick();
      await advance(0);
      TestBed.tick();
      await advance(0);
    } while (Date.now() < until);
  }

  /** The brew opens, and its grinder connects where it can. */
  async function open(
    values: Partial<Record<SyncField, string | number>> = {},
  ): Promise<void> {
    form.set(values);
    scope = createEnvironmentInjector(
      [GrinderSync],
      TestBed.inject(EnvironmentInjector),
    );
    sync = scope.get(GrinderSync);
    sync.attach(form);
    await pass();
  }

  function close(): void {
    scope?.destroy();
    scope = undefined;
  }

  const line = () => sync.view()?.line;
  const note = (field: SentField) => sync.view()?.notes[field];
  const connectedId = () => TestBed.inject(DeviceState).grinder()?.device_id;

  describe('the grind size', () => {
    it('stays the target while the grinder is turned, and follows only at rest', async () => {
      await open({ grind_size: '300', mill_speed: 800, mill_feed: 40 });
      expect(line()).toEqual({ kind: 'stands-at', at: 262, target: 300 });

      for (const bladeGap of [250, 255, 260]) {
        radio.turn({ bladeGap, devState: 'ADJUSTMENTPURGE' });
        await pass(1_500);
        expect(line().at).toBe(262);
      }
      radio.turn({ devState: 'IDLE' });
      await pass(900);
      expect(line().at).toBe(262);
      await pass(100);

      expect(form.puts).toEqual([]);
      expect(line()).toEqual({ kind: 'stands-at', at: 260, target: 300 });
      expect(radio.settings).toEqual([]);

      sync.take();
      await pass();
      expect(form.puts).toEqual([{ grind_size: '260' }]);
      expect(line()).toEqual({ kind: 'stands-at', at: 260 });
    });

    it('is never sent, whatever changes it', async () => {
      await open({ grind_size: '300' });
      form.set({ grind_size: '310' });
      await pass(1_000);
      form.typing.set('grind_size');
      form.set({ grind_size: '32' });
      await pass(1_000);
      expect(line().target).toBe(310);
      form.set({ grind_size: '320' });
      form.typing.set(undefined);
      await pass(1_000);

      expect(line().target).toBe(320);
      expect(radio.settings).toEqual([]);
    });

    it('comes from the grinder where the form has none', async () => {
      await open();

      expect(form.values().grind_size).toBe('262');
    });

    it('comes as 0 as well', async () => {
      radio.turn({ bladeGap: 0 });
      await open();

      expect(form.values().grind_size).toBe('0');
    });

    it('stays empty once the user has emptied it, until he turns the grinder', async () => {
      form.cleared.set(new Set(ALL));
      await open();
      radio.lose(A);
      await pass(300);
      expect(connectedId()).toBe(A);
      expect(form.puts).toEqual([]);

      radio.turn({ bladeGap: 270 });
      await pass(1_000);
      expect(form.puts).toEqual([{ grind_size: '270' }]);
    });

    it('is a place without a target beside a text', async () => {
      await open({ grind_size: '12 clicks' });

      expect(line()).toEqual({ kind: 'stands-at', at: 262 });
      expect(form.values().grind_size).toBe('12 clicks');
    });

    it('is said once when it is reached', async () => {
      await open({ grind_size: '300' });
      said = [];
      radio.turn({ bladeGap: 300 });
      await pass(3_000);

      expect(line()).toEqual({ kind: 'stands-at', at: 300 });
      expect(said).toEqual(['Grind size set.']);
    });

    it('comes over once for many values on the way', async () => {
      await open({ grind_size: '262', mill_speed: 800, mill_feed: 40 });
      said = [];
      for (let bladeGap = 263; bladeGap <= 282; bladeGap++) {
        radio.turn({ bladeGap });
        await pass(100);
      }
      await pass(1_000);

      expect(form.puts).toEqual([{ grind_size: '282' }]);
      expect(said).toEqual(['Grind 282.']);
    });

    it('is rounded to the step of the scale', async () => {
      radio.turn({ bladeGap: 262.4 });
      await open();

      expect(form.values().grind_size).toBe('262');
    });

    it('takes no part in another scale, where the speed still does', async () => {
      mills.set([
        motto('a', [A, NAME_A], {
          grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40 },
        }),
      ]);
      await open({ grind_size: '12', mill_speed: 900 });
      await pass(300);

      expect(line()).toEqual({ kind: 'connected' });
      expect(form.values().grind_size).toBe('12');
      expect(radio.settings).toEqual([{ grindRpm: 900 }]);
    });

    it('goes on following the grinder from beyond the scale', async () => {
      radio.turn({ bladeGap: 1010 });
      await open();
      expect(form.values().grind_size).toBe('1010');
      expect(line()).toEqual({ kind: 'stands-at', at: 1010 });

      radio.turn({ bladeGap: 900 });
      await pass(1_000);
      expect(form.values().grind_size).toBe('900');
      radio.turn({ bladeGap: 1020 });
      await pass(1_000);
      expect(form.values().grind_size).toBe('1020');
      radio.turn({ bladeGap: 800 });
      await pass(1_000);
      expect(form.values().grind_size).toBe('800');
      expect(line()).toEqual({ kind: 'stands-at', at: 800 });
    });

    it('leaves the line in place before the grinder has told one', async () => {
      radio.turn({ bladeGap: undefined });
      await open();
      expect(line()).toEqual({ kind: 'connected' });

      radio.turn({ bladeGap: 262 });
      await pass(1_000);
      expect(line()).toEqual({ kind: 'stands-at', at: 262 });
    });
  });

  describe('speed and bean feed', () => {
    it('are sent as the brew opens, and are set once the grinder tells so', async () => {
      await open({ mill_speed: 900, mill_feed: 50 });
      await pass(300);

      expect(radio.settings).toEqual([{ grindRpm: 900 }, { feedingRpm: 50 }]);
      expect(note('mill_speed')).toEqual({ kind: 'set' });
      expect(note('mill_feed')).toEqual({ kind: 'set' });
      expect(form.puts).toEqual([{ grind_size: '262' }]);
    });

    it('wait for N on a preset, and are sent once then', async () => {
      radio.preset = 1;
      await open({ mill_speed: 900, mill_feed: 40 });
      await pass(6_000);
      expect(radio.settings).toEqual([]);
      expect(sync.view().waitsForNeutral).toBeTrue();
      expect(note('mill_speed')).toBeUndefined();

      radio.turn({ selectPreset: -1 });
      await pass(6_000);
      expect(radio.settings).toEqual([{ grindRpm: 900 }]);
      expect(sync.view().waitsForNeutral).toBeFalse();
      expect(note('mill_speed')).toEqual({ kind: 'set' });
    });

    it('are not taken where the grinder answers but stays as it is', async () => {
      radio.isObedient = false;
      await open({ mill_speed: 900 });
      await pass(4_900);
      expect(note('mill_speed')).toEqual({ kind: 'sending' });
      await pass(100);

      expect(note('mill_speed')).toEqual({ kind: 'not-taken' });
      await pass(20_000);
      expect(radio.settings).toEqual([{ grindRpm: 900 }]);
      expect(form.values().mill_speed).toBe(900);

      radio.isObedient = true;
      sync.retry('mill_speed');
      await pass(300);
      expect(radio.settings).toEqual([{ grindRpm: 900 }, { grindRpm: 900 }]);
      expect(note('mill_speed')).toEqual({ kind: 'set' });
    });

    it('are not taken where writing fails, and only the one is sent again', async () => {
      radio.turn({ feedingRpm: 40 });
      await open({ mill_speed: 800, mill_feed: 40 });
      radio.failsToWrite = true;
      form.set({ mill_speed: 900, mill_feed: 50 });
      await pass(600);
      expect(note('mill_speed')).toEqual({ kind: 'not-taken' });
      expect(note('mill_feed')).toEqual({ kind: 'not-taken' });
      await pass(10_000);
      expect(radio.settings).toEqual([]);

      radio.failsToWrite = false;
      sync.retry('mill_feed');
      await pass(300);
      expect(radio.settings).toEqual([{ feedingRpm: 50 }]);
      expect(note('mill_speed')).toEqual({ kind: 'not-taken' });
    });

    it('do not come from a preset', async () => {
      radio.turn({ selectPreset: 1, grindRpm: 1200 });
      await open();
      await pass(2_000);

      expect(form.puts).toEqual([{ grind_size: '262' }]);
    });

    it('come from the grinder on N, a 0 never', async () => {
      radio.turn({ feedingRpm: 0 });
      await open();

      expect(form.puts).toEqual([{ grind_size: '262', mill_speed: 800 }]);
      expect(said).toEqual([
        'Motto a is connected.',
        'Grind 262.',
        'Speed 800.',
      ]);
    });

    it('keep a feed that is too high for the speed until the speed allows it', async () => {
      await open({ mill_speed: 500, mill_feed: 60 });
      await pass(1_500);
      expect(radio.settings).toEqual([{ grindRpm: 500 }]);
      expect(note('mill_feed')).toEqual({
        kind: 'out-of-range',
        limit: { min: 10, max: 40, step: 1 },
      });
      expect(form.values().mill_feed).toBe(60);

      form.set({ mill_speed: 800 });
      await pass(1_500);
      expect(radio.settings.slice(1)).toEqual([
        { grindRpm: 800 },
        { feedingRpm: 60 },
      ]);
      expect(note('mill_feed')).toEqual({ kind: 'set' });
    });

    for (const [how, isTyped] of [
      ['in steps', false],
      ['by typing', true],
    ] as const) {
      it(`keep the feed when the speed is lowered and raised within a second ${how}`, async () => {
        radio.turn({ feedingRpm: 60 });
        await open({ grind_size: '262', mill_speed: 800, mill_feed: 60 });
        const change = async (mill_speed: number) => {
          form.typing.set(isTyped ? 'mill_speed' : undefined);
          form.set({ mill_speed });
          await pass();
          form.typing.set(undefined);
          await pass(isTyped ? 200 : 550);
        };
        await change(500);
        expect(note('mill_feed')?.kind).toBe('out-of-range');
        await change(800);
        await pass(3_000);

        expect(form.puts).toEqual([]);
        expect(radio.settings).toEqual([
          { grindRpm: 500 },
          { grindRpm: 800 },
          { feedingRpm: 60 },
        ]);
        expect(note('mill_feed')).toEqual({ kind: 'set' });
      });
    }

    it('fill an empty feed with what is left of it at the speed of the form', async () => {
      radio.turn({ feedingRpm: 60 });
      await open({ grind_size: '262', mill_speed: 500 });
      await pass(3_000);

      expect(form.puts).toEqual([{ mill_feed: 40 }]);
      expect(radio.settings).toEqual([{ grindRpm: 500 }]);
      expect(note('mill_feed')).toEqual({ kind: 'set' });
    });

    it('fill no feed that the user has emptied when the speed takes it down', async () => {
      radio.turn({ feedingRpm: 60 });
      form.cleared.set(new Set(['mill_feed']));
      await open({ grind_size: '262', mill_speed: 500 });
      await pass(3_000);
      expect(form.puts).toEqual([]);

      radio.turn({ feedingRpm: 30 });
      await pass(1_000);
      expect(form.puts).toEqual([{ mill_feed: 30 }]);
    });

    it('are not replaced by what the grinder told before the time to take them was over', async () => {
      radio.isObedient = false;
      await open({ grind_size: '262', mill_speed: 900, mill_feed: 40 });
      await pass(4_600);
      radio.turn({ grindRpm: 850 });
      await pass(3_000);
      expect(form.puts).toEqual([]);
      expect(note('mill_speed')).toEqual({ kind: 'not-taken' });

      radio.turn({ grindRpm: 860 });
      await pass(1_000);
      expect(form.puts).toEqual([{ mill_speed: 860 }]);
    });

    it('are not called set while the grinder is being turned', async () => {
      await open({ mill_speed: 800 });
      expect(note('mill_speed')).toEqual({ kind: 'set' });
      for (const grindRpm of [810, 820, 830, 840]) {
        radio.turn({ grindRpm });
        await pass(500);
        expect(note('mill_speed')).toBeUndefined();
      }
      await pass(500);

      expect(form.values().mill_speed).toBe(840);
      expect(note('mill_speed')).toEqual({ kind: 'set' });
    });

    it('are not sent beyond the limits, which is no failure', async () => {
      await open({ mill_speed: 200 });
      await pass(6_000);

      expect(radio.settings).toEqual([]);
      expect(note('mill_speed')).toEqual({
        kind: 'out-of-range',
        limit: { min: 500, max: 1500, step: 1 },
      });
    });

    it('send no feed before its highest is told', async () => {
      radio.turn({ feedingRpmDynamicMax: undefined });
      await open({ mill_feed: 50 });
      await pass(6_000);
      expect(radio.settings).toEqual([]);
      expect(note('mill_feed')).toBeUndefined();

      radio.turn({ feedingRpmDynamicMax: 65 });
      await pass(300);
      expect(radio.settings).toEqual([{ feedingRpm: 50 }]);
    });

    it('are sent once for ten steps', async () => {
      await open({ mill_speed: 800 });
      for (let step = 1; step <= 10; step++) {
        form.set({ mill_speed: 800 + step * 10 });
        await pass(200);
      }
      expect(radio.settings).toEqual([]);
      await pass(600);

      expect(radio.settings).toEqual([{ grindRpm: 900 }]);
    });

    it('are sent once the field is left, not while it is typed in', async () => {
      await open({ mill_speed: 800 });
      form.typing.set('mill_speed');
      for (const mill_speed of [9, 90, 900]) {
        form.set({ mill_speed });
        await pass(700);
      }
      expect(radio.settings).toEqual([]);

      form.typing.set(undefined);
      await pass();
      expect(radio.settings).toEqual([{ grindRpm: 900 }]);
    });

    it('send nothing once they are taken out', async () => {
      await open({ mill_speed: 800, mill_feed: 40 });
      form.cleared.set(new Set(['mill_speed', 'mill_feed']));
      form.set({ mill_speed: 0, mill_feed: 0 });
      await pass(6_000);

      expect(radio.settings).toEqual([]);
      expect(sync.view().notes).toEqual({});
      expect(form.values().mill_speed).toBe(0);
    });

    it('follow the grinder, but not in a field with the focus', async () => {
      await open({ grind_size: '262', mill_speed: 800, mill_feed: 40 });
      form.typing.set('mill_feed');
      radio.turn({ grindRpm: 900, feedingRpm: 50 });
      await pass(1_000);
      expect(form.puts).toEqual([{ mill_speed: 900 }]);
      await pass(6_000);
      expect(note('mill_feed')).toBeUndefined();
      expect(radio.settings).toEqual([]);

      form.typing.set(undefined);
      await pass(300);
      expect(radio.settings).toEqual([{ feedingRpm: 40 }]);
    });
  });

  describe('from the start on', () => {
    it('sends nothing that was not sent yet', async () => {
      await open({ mill_speed: 800 });
      form.set({ mill_speed: 900 });
      await pass(100);
      form.active.set(false);
      await pass(2_000);

      expect(radio.settings).toEqual([]);
      expect(sync.view()).toBeUndefined();
      expect(radio.isConnected(A)).toBeTrue();
    });

    it('takes nothing from the grinder, and compares anew before the next start', async () => {
      await open({ grind_size: '262', mill_speed: 800, mill_feed: 40 });
      form.active.set(false);
      await pass();
      radio.turn({ bladeGap: 270, grindRpm: 900 });
      await pass(2_000);
      expect(form.puts).toEqual([]);

      form.active.set(true);
      await pass(300);
      expect(line()).toEqual({ kind: 'stands-at', at: 270, target: 262 });
      expect(radio.settings).toEqual([{ grindRpm: 800 }]);
      expect(radio.connected).toEqual([A]);
    });

    it('does not look for a grinder that is lost', async () => {
      await open();
      form.active.set(false);
      await pass();
      radio.lose(A);
      await pass(30_000);

      expect(radio.scannedAt.length).toBe(1);
    });

    it('has nothing to do with a brew that is edited', async () => {
      form.active.set(false);
      await open({ mill_speed: 900 });
      await pass(1_000);

      expect(radio.scannedAt).toEqual([]);
      expect(sync.view()).toBeUndefined();
    });
  });

  describe('the connection', () => {
    it('ends with the form, as do its timers', async () => {
      await open({ mill_speed: 900 });
      form.set({ mill_speed: 1000 });
      radio.turn({ bladeGap: 270 });
      TestBed.tick();
      close();
      await pass(10_000);

      expect(radio.isConnected(A)).toBeFalse();
      expect(radio.settings.length).toBeLessThanOrEqual(1);
      expect(form.values().mill_speed).toBe(1000);
    });

    it('compares anew when it comes back, and says so', async () => {
      await open({ grind_size: '300' });
      radio.around.delete(A);
      radio.lose(A);
      await pass(3_000);
      expect(line()).toEqual({ kind: 'searching' });
      radio.around.set(A, NAME_A);
      await pass(10_000);

      expect(form.values().grind_size).toBe('300');
      expect(line()).toEqual({ kind: 'stands-at', at: 262, target: 300 });
      expect(said.filter((text) => text.startsWith('Motto'))).toEqual([
        'Motto a is connected.',
        'Motto a is connected.',
      ]);
    });

    it('is not lost when the grinder is silent for a while', async () => {
      await open({ grind_size: '300' });
      await pass(12_000);

      expect(line().kind).toBe('stands-at');
      expect(radio.scannedAt.length).toBe(1);
    });

    it('goes over to the grinder of another mill, and nothing more to the old one', async () => {
      await open({ mill_speed: 800 });
      form.set({ mill_speed: 900 });
      await pass(100);
      form.mill.set('b');
      await pass(2_000);

      expect(connectedId()).toBe(B);
      expect(radio.isConnected(A)).toBeFalse();
      expect(radio.settings).toEqual([{ grindRpm: 900 }]);
    });

    it('leaves a grinder of another mill that is connected', async () => {
      const connection = TestBed.inject(GrinderConnection);
      void connection.connect('a');
      await pass();
      expect(connectedId()).toBe(A);
      form.mill.set('b');
      await open({ mill_speed: 900 });
      await pass(300);

      expect(radio.connected).toEqual([A, B]);
      expect(connectedId()).toBe(B);
      expect(radio.settings).toEqual([{ grindRpm: 900 }]);
    });

    it('is not made for a brew that needs nothing of the grinder', async () => {
      form.shown.set(new Set());
      await open();
      await pass(1_000);
      expect(radio.scannedAt).toEqual([]);
      expect(sync.view()).toBeUndefined();

      form.shown.set(new Set(['mill_feed']));
      await pass(300);
      expect(connectedId()).toBe(A);
    });

    it('is not made for an archived mill', async () => {
      mills.set([motto('a', [A, NAME_A], { finished: true })]);
      await open();

      expect(radio.scannedAt).toEqual([]);
      expect(sync.view()).toBeUndefined();
    });

    it('rests once the user has ended it, until he asks for it', async () => {
      await open();
      await TestBed.inject(GrinderConnection).disconnect();
      await pass(20_000);
      expect(line()).toEqual({ kind: 'away' });
      expect(said.pop()).toBe('Motto a is gone.');

      void sync.connect();
      await pass(1_000);
      expect(connectedId()).toBe(A);
    });

    it('is not made when the brew begins while the phone still asks', async () => {
      radio.around.clear();
      await open();
      await pass(7_000);
      const scans = radio.scannedAt.length;

      void sync.connect();
      form.active.set(false);
      await pass(1_000);
      void sync.connect();
      close();
      await pass(1_000);
      expect(radio.scannedAt.length).toBe(scans);
    });

    it('is begun once a grinder is connected to the mill', async () => {
      form.mill.set('new');
      await open();
      expect(line()).toEqual({ kind: 'not-set-up' });

      mills.set([motto('new', [A, NAME_A])]);
      await pass(300);
      expect(line()).toEqual({ kind: 'stands-at', at: 262 });
    });

    it('has no line for a mill that cannot be connected', async () => {
      form.mill.set('other');
      await open();
      expect(sync.view()).toBeUndefined();

      form.mill.set('gone');
      await pass();
      expect(sync.view()).toBeUndefined();
    });

    it('says that it searches and that it found nothing, and searches again', async () => {
      radio.around.clear();
      await open();
      expect(line()).toEqual({ kind: 'searching' });
      await pass(7_000);
      expect(line()).toEqual({ kind: 'not-found' });
      expect(said).toEqual(['Motto a is away.']);

      void sync.connect();
      await pass();
      expect(line()).toEqual({ kind: 'searching' });
      await pass(12_000);
      expect(line()).toEqual({ kind: 'not-found' });

      radio.around.set(A, NAME_A);
      void sync.connect();
      await pass(12_000);
      expect(line().kind).toBe('stands-at');
    });

    it('says of a grinder that is found but not connected that it found nothing', async () => {
      radio.failsToConnect = true;
      await open();
      await pass(12_000);
      expect(radio.connected).toContain(A);
      expect(line()).toEqual({ kind: 'not-found' });

      const tries = radio.connected.length;
      void sync.connect();
      await pass(12_000);
      expect(radio.connected.length).toBeGreaterThan(tries);
      expect(line()).toEqual({ kind: 'not-found' });
    });

    it('says that it searches while it waits for the saved devices', async () => {
      const state = TestBed.inject(DeviceState);
      state.setStartConnectionRunning(true);
      await open();
      await pass(3_000);
      expect(radio.scannedAt).toEqual([]);
      expect(line()).toEqual({ kind: 'searching' });

      void sync.connect();
      await pass(3_000);
      expect(radio.scannedAt).toEqual([]);
      expect(line()).toEqual({ kind: 'searching' });

      state.setStartConnectionRunning(false);
      await pass(300);
      expect(line().kind).toBe('stands-at');
    });

    it('names a Bluetooth that is off only after the user has asked', async () => {
      radio.isOn = false;
      await open();
      await pass(12_000);
      expect(line()).toEqual({ kind: 'away' });
      expect(said).toEqual([]);

      void sync.connect();
      await pass(25_000);
      expect(line()).toEqual({ kind: 'bluetooth-off' });
      expect(said.length).toBe(1);
    });

    it('asks for access on Android only after the user has asked for the grinder', async () => {
      const bluetooth = TestBed.inject(CoffeeBluetoothDevicesService);
      platform.and.returnValue('android');
      spyOn(bluetooth, 'hasLocationPermission').and.resolveTo(true);
      spyOn(bluetooth, 'hasBluetoothPermission').and.resolveTo(false);
      spyOn(bluetooth, 'permissionAskable').and.resolveTo(true);
      const request = spyOn(
        bluetooth,
        'requestBluetoothPermissions',
      ).and.resolveTo(false);
      await open();
      await pass(3_000);
      expect(line()).toEqual({ kind: 'away' });
      expect(request).not.toHaveBeenCalled();

      void sync.connect();
      await pass(3_000);
      expect(line()).toEqual({ kind: 'permission' });
      expect(request).toHaveBeenCalledTimes(1);
      expect(radio.scannedAt).toEqual([]);
    });

    it('draws nothing anew for the same values', async () => {
      await open({ grind_size: '300' });
      const before = sync.view();
      radio.turn({ bladeGap: 262 });
      radio.turn({ bladeGap: 263, devState: 'ADJUSTMENTPURGE' });
      await pass(300);

      expect(sync.view()).toBe(before);
    });

    it('names neither the grinder nor its id in the log', async () => {
      radio.isObedient = false;
      await open({ mill_speed: 900 });
      await pass(6_000);

      expect(logs.length).toBeGreaterThan(0);
      expect(logs.join()).not.toContain(A);
      expect(logs.join()).not.toContain('0A1B2C3D');
    });
  });
});
