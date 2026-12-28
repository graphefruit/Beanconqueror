import { Capacitor } from '@capacitor/core';

import { FakeBle, settle } from '../../../../test-utils/fake-ble';
import { Characteristic, PeripheralData } from '../../ble.types';
import { Logger } from '../../common/logger';
import { EventType } from '../acaia';
import {
  AcaiaOpenScale,
  acaiaOpenTraits,
  acaiaScaleName,
  findChannel,
} from '../acaia-open';
import { acaiaTraits, checksum } from '../protocol';

const FE40 = '0000FE40-CC7A-482A-984A-7F2ED5B3E58F';
const FE40_CHARACTERISTICS = [
  { service: FE40, characteristic: '0000FE42-8E22-4541-9D4C-21EDAE82ED19' },
  { service: FE40, characteristic: '0000FE41-8E22-4541-9D4C-21EDAE82ED19' },
] as Characteristic[];
const ISSC = '49535343-FE7D-4AE5-8FA9-9FAFD205E455';
const ISSC_CHARACTERISTICS = [
  { service: ISSC, characteristic: '49535343-1E4D-4BD9-BA61-23C647249616' },
  { service: ISSC, characteristic: '49535343-8841-43F4-A8D4-ECBE34729BB3' },
] as Characteristic[];
const SHORT_1820_CHARACTERISTICS = [
  { service: '1820', characteristic: '2A80' },
] as Characteristic[];

const IDENTIFY = 'EF DD 0B 30 31 32 33 34 35 36 37 38 39 30 31 32 33 34 9A 6D';
const NOTIFICATION_REQUEST = 'EF DD 0C 09 00 01 01 02 02 05 03 04 15 06';
const STATUS_REQUEST = 'EF DD 06 00 00 00';
const HEARTBEAT = 'EF DD 00 02 00 02 00';
const TARE = 'EF DD 04 00 00 00';

const hex = (data: ArrayLike<number>) =>
  Array.from(data, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(
    ' ',
  );
const frame = (type: number, payload: number[]) => [
  0xef,
  0xdd,
  type,
  ...payload,
  ...checksum(payload),
];
const weightOf = (raw: number, decimals: number) => [
  0x05,
  raw & 0xff,
  (raw >> 8) & 0xff,
  0,
  0,
  decimals,
  0,
];
const event = (...items: number[][]) =>
  frame(0x0c, [items.flat().length + 1, ...items.flat()]);
const key = (value: number) => event([0x08, value]);

type Callback = (...args: unknown[]) => void;

describe('Acaia Open Protocol scale', () => {
  describe('routing', () => {
    const device = (
      name: string,
      characteristics: Characteristic[],
      advertising: PeripheralData['advertising'] = new ArrayBuffer(0),
    ) => ({ name, characteristics, advertising });

    it('takes the open protocol for Pyxis2, Umbra, Cosmo, Onyx and ACAIAS names', () => {
      for (const [name, model] of [
        ['ACAIAS-P1A2B', 'pyxis_2'],
        ['UMBRA-1A2B', 'umbra'],
        ['cosmo1A2B', 'cosmo'],
        ['ACAIAM-O1A2B', 'onyx'],
        ['ACAIAS1A2B', 'other'],
      ]) {
        expect(acaiaOpenTraits(device(name, ISSC_CHARACTERISTICS))?.model)
          .withContext(name)
          .toBe(model);
      }
    });

    it('takes the open protocol for every Acaia scale in the open protocol mode', () => {
      for (const [name, model] of [
        ['PYXIS89A81F', 'pyxis'],
        ['LUNAR-1A2B', 'lunar'],
        ['PEARLS1A2B', 'pearl_s'],
        ['ACAIAL1279B', 'lunar'],
        ['PROCHBT001', 'pearl_or_lunar'],
        ['CINCO', 'cinco'],
      ]) {
        expect(acaiaOpenTraits(device(name, ISSC_CHARACTERISTICS), 'V3')?.model)
          .withContext(name)
          .toBe(model);
        expect(
          acaiaOpenTraits(device(name, SHORT_1820_CHARACTERISTICS), 'V3')
            ?.model,
        )
          .withContext(name)
          .toBe(model);
      }
      expect(
        acaiaOpenTraits(device('LUNAR1234', SHORT_1820_CHARACTERISTICS), 'V3'),
      ).toEqual(jasmine.objectContaining({ model: null }));
    });

    it('keeps the legacy path for every other name on a legacy service in legacy modes', () => {
      for (const name of [
        'PYXIS89A81F',
        'LUNAR-1A2B',
        'LUNAR1234',
        'PEARLS1A2B',
        'ACAIAL1279B',
        'PROCHBT001',
        'CINCO',
        'INFOS1A2B',
      ]) {
        expect(acaiaOpenTraits(device(name, ISSC_CHARACTERISTICS), 'V2'))
          .withContext(name)
          .toBeNull();
        expect(acaiaOpenTraits(device(name, SHORT_1820_CHARACTERISTICS), 'V1'))
          .withContext(name)
          .toBeNull();
      }
    });

    it('takes the open protocol for any scale that offers only the FE40 service', () => {
      expect(
        acaiaOpenTraits(device('LUNAR-1A2B', FE40_CHARACTERISTICS))?.model,
      ).toBe('lunar');
      expect(acaiaOpenTraits(device('ACAIA', FE40_CHARACTERISTICS))).toEqual(
        jasmine.objectContaining({ model: null, hasTimer: false }),
      );
    });

    it('keeps the legacy path when a legacy service is offered beside FE40', () => {
      expect(
        acaiaOpenTraits(
          device('LUNAR-1A2B', [
            ...FE40_CHARACTERISTICS,
            ...SHORT_1820_CHARACTERISTICS,
          ]),
        ),
      ).toBeNull();
    });

    it('prefers the local name iOS advertises', () => {
      const pyxis2 = device('CINCO', ISSC_CHARACTERISTICS, {
        kCBAdvDataLocalName: 'ACAIAS-P1A2B',
      });
      const pyxis = device('ACAIAS-P1A2B', ISSC_CHARACTERISTICS, {
        kCBAdvDataLocalName: 'PYXIS89A81F',
      });

      expect(acaiaOpenTraits(pyxis2)?.model).toBe('pyxis_2');
      expect(acaiaOpenTraits(pyxis)).toBeNull();
    });

    it('falls back to the name when the local name identifies no model', () => {
      expect(
        acaiaScaleName({
          name: 'UMBRA-1',
          advertising: { kCBAdvDataLocalName: 'Scale' },
        }),
      ).toBe('UMBRA-1');
      expect(
        acaiaScaleName({ advertising: { kCBAdvDataLocalName: 'Scale' } }),
      ).toBe('Scale');
      expect(acaiaScaleName({})).toBe('');
    });
  });

  describe('findChannel', () => {
    it('finds the service of each row of section 2.2, as the plugin reported it', () => {
      expect(findChannel(SHORT_1820_CHARACTERISTICS)).toEqual({
        service: '1820',
        notify: '2a80',
        write: '2a80',
      });
      expect(findChannel(ISSC_CHARACTERISTICS)).toEqual({
        service: ISSC.toLowerCase(),
        notify: '49535343-1e4d-4bd9-ba61-23c647249616',
        write: '49535343-8841-43f4-a8d4-ecbe34729bb3',
      });
      expect(findChannel(FE40_CHARACTERISTICS)).toEqual({
        service: FE40.toLowerCase(),
        notify: '0000fe42-8e22-4541-9d4c-21edae82ed19',
        write: '0000fe41-8e22-4541-9d4c-21edae82ed19',
      });
    });

    it('takes the first row of the table that the scale offers', () => {
      expect(
        findChannel([...FE40_CHARACTERISTICS, ...ISSC_CHARACTERISTICS])
          ?.service,
      ).toBe(ISSC.toLowerCase());
    });

    it('finds nothing without a complete pair or with unknown UUIDs', () => {
      expect(findChannel([FE40_CHARACTERISTICS[0]])).toBeNull();
      expect(
        findChannel([{ service: 'x', characteristic: 'y' } as Characteristic]),
      ).toBeNull();
      expect(findChannel()).toBeNull();
    });

    it('lets the scale fail to construct without a channel', () => {
      expect(
        () => new AcaiaOpenScale('AA:BB', [], acaiaTraits('UMBRA-1')),
      ).toThrowError(/Cannot find weight service/);
    });
  });

  describe('connected', () => {
    let ble: FakeBle;
    let api: Record<string, Callback>;
    let writes: { at: number; hex: string }[];
    let events: [EventType, number | undefined][];
    let scale: AcaiaOpenScale;

    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 11, 10));
      ble = new FakeBle();
      ble.install();
      api = (window as unknown as { ble: Record<string, Callback> }).ble;
      writes = [];
      events = [];
      spyOn(api, 'write').and.callThrough();
      spyOn(api, 'writeWithoutResponse').and.callFake((...args) => {
        writes.push({
          at: Date.now(),
          hex: hex(new Uint8Array(args[3] as ArrayBuffer)),
        });
        (args[4] as Callback)();
      });
    });

    afterEach(() => {
      scale?.disconnectTriggered();
      ble.uninstall();
      jasmine.clock().uninstall();
    });

    function start(name: string, characteristics = FE40_CHARACTERISTICS) {
      scale = new AcaiaOpenScale('AA:BB', characteristics, acaiaTraits(name));
      void scale.connect((type, data) => events.push([type, data]));
    }
    async function connect(
      name: string,
      characteristics = FE40_CHARACTERISTICS,
    ) {
      start(name, characteristics);
      await settle(300);
      writes = [];
    }
    const sent = () => writes.map((write) => write.hex);
    const commands = () =>
      writes.filter((write) => /^EF DD (04|0D)/.test(write.hex));
    async function receive(bytes: number[]) {
      ble.notify(bytes);
      await settle(0);
    }

    describe('weight of a Pyxis or Cinco, whose decimals depend on the unit', () => {
      // 0.3625 oz with the wrong decimals these models send.
      const OUNCES = event(weightOf(3625, 1));
      const status = (unit: number) =>
        frame(0x08, [0x05, 0x50, unit, 0x00, 0x00]);
      const weights = () =>
        events.filter(([type]) => type === EventType.WEIGHT).map(([, g]) => g);

      for (const name of ['PYXIS89A81F', 'CINCO1A2B']) {
        it(`waits for the unit (${name})`, async () => {
          await connect(name);
          await receive(OUNCES);
          expect(weights()).toEqual([]);

          await receive(status(5));
          await receive(OUNCES);

          expect(weights().length).toBe(1);
          expect(weights()[0]).toBeCloseTo(10.277, 3);
        });
      }

      it('asks for the status every 500 ms until the unit is known', async () => {
        await connect('PYXIS89A81F');
        const asked = () => sent().filter((w) => w === STATUS_REQUEST).length;
        for (let i = 0; i < 3; i++) {
          await receive(OUNCES);
          await settle(450);
        }
        expect(asked()).toBeGreaterThanOrEqual(2);

        await receive(status(2));
        writes = [];
        for (let i = 0; i < 3; i++) {
          await receive(OUNCES);
          await settle(450);
        }
        expect(asked()).toBe(0);
      });

      it('reads grams after 3 s without a status', async () => {
        await connect('PYXIS89A81F');
        for (let i = 0; i < 5; i++) {
          await receive(event(weightOf(1000, 2)));
          await settle(450);
        }
        expect(weights()).toEqual([]);

        await settle(700);
        await receive(event(weightOf(1000, 2)));
        expect(weights()).toEqual([10]);
      });

      it('holds no weight back of a model that sends its decimals', async () => {
        await connect('ACAIAS-P1A2B');
        await receive(event(weightOf(1000, 2)));

        expect(weights()).toEqual([10]);
      });
    });

    describe('connection sequence', () => {
      it('subscribes, identifies and asks for notifications and the status 150 ms later', async () => {
        const subscribe = spyOn(api, 'startNotification').and.callThrough();
        start('ACAIAS-P1A2B');
        await settle(300);

        expect(subscribe.calls.argsFor(0).slice(0, 3)).toEqual([
          'AA:BB',
          FE40.toLowerCase(),
          '0000fe42-8e22-4541-9d4c-21edae82ed19',
        ]);
        expect(sent()).toEqual([
          IDENTIFY,
          NOTIFICATION_REQUEST,
          STATUS_REQUEST,
        ]);
        expect(writes[1].at - writes[0].at).toBe(150);
        expect(writes[2].at).toBe(writes[1].at);
        expect(api.write).not.toHaveBeenCalled();
      });

      it('identifies again every second until a valid frame arrives', async () => {
        await connect('ACAIAS-P1A2B');

        await receive([0xef, 0xdd, 0x0c, 0x03, 0x06, 0x50, 0x00, 0x00]);
        await settle(1000);

        expect(sent()).toEqual([
          IDENTIFY,
          NOTIFICATION_REQUEST,
          STATUS_REQUEST,
        ]);
        expect(events).toEqual([]);
      });

      it('stays quiet while frames arrive and identifies again after a second of silence', async () => {
        await connect('ACAIAS-P1A2B');
        for (let i = 0; i < 20; i++) {
          await receive(event(weightOf(10, 1)));
        }
        expect(sent()).toEqual([]);

        await settle(1200);

        expect(sent()).toEqual([
          IDENTIFY,
          NOTIFICATION_REQUEST,
          STATUS_REQUEST,
        ]);
      });

      const lost = () =>
        events.filter(([type]) => type === EventType.CONNECTION_LOST).length;

      it('reports the connection as lost once after 5 s without a valid frame', async () => {
        await connect('ACAIAS-P1A2B');
        await receive(event(weightOf(10, 1)));

        await settle(4500);
        expect(lost()).toBe(0);

        await settle(1500);
        expect(lost()).toBe(1);

        await settle(20000);
        expect(lost()).toBe(1);
      });

      it('counts the silence anew after every valid frame', async () => {
        await connect('ACAIAS-P1A2B');
        for (let i = 0; i < 4; i++) {
          await receive(event(weightOf(10, 1)));
          await settle(3500);
        }

        expect(lost()).toBe(0);
      });

      it('reports a scale as lost once that never sends anything', async () => {
        await connect('ACAIAS-P1A2B');

        await settle(4000);
        expect(lost()).toBe(0);

        await settle(20000);
        expect(lost()).toBe(1);
      });

      it('takes no scale as lost because the app was asleep', async () => {
        await connect('ACAIAS-P1A2B');
        await receive(event(weightOf(10, 1)));

        // The clock went on while no timer ran.
        jasmine.clock().mockDate(new Date(Date.now() + 60_000));
        await settle(1200);
        expect(lost()).toBe(0);

        await receive(event(weightOf(10, 1)));
        await settle(3500);
        expect(lost()).toBe(0);
      });

      it('sends no heartbeat to a Pyxis2', async () => {
        start('ACAIAS-P1A2B');
        await settle(5000);

        expect(sent()).not.toContain(HEARTBEAT);
      });

      it('sends the heartbeat every 2 s to a PROCHBT scale, before the first identify', async () => {
        start('PROCHBT001');
        await settle(2200);

        expect(sent().slice(0, 2)).toEqual([HEARTBEAT, IDENTIFY]);
        const heartbeats = writes.filter((write) => write.hex === HEARTBEAT);
        expect(heartbeats.length).toBe(2);
        expect(heartbeats[1].at - heartbeats[0].at).toBe(2000);
      });

      it('connects only once', async () => {
        await connect('ACAIAS-P1A2B');
        const subscribe = spyOn(api, 'startNotification');

        await scale.connect(() => undefined);

        expect(subscribe).not.toHaveBeenCalled();
      });

      it('asks for a larger MTU on Android before subscribing, and goes on when that fails', async () => {
        spyOn(Capacitor, 'getPlatform').and.returnValue('android');
        const order: string[] = [];
        api.requestMtu = jasmine
          .createSpy('requestMtu')
          .and.callFake((...args: unknown[]) => {
            order.push(`mtu ${args[1] as number}`);
            (args[3] as Callback)('not supported');
          });
        spyOn(api, 'startNotification').and.callFake(() =>
          order.push('subscribe'),
        );

        start('ACAIAS-P1A2B');
        await settle(300);

        expect(order).toEqual(['mtu 247', 'subscribe']);
        expect(sent()).toEqual([
          IDENTIFY,
          NOTIFICATION_REQUEST,
          STATUS_REQUEST,
        ]);
      });

      it('goes on when requesting the MTU throws', async () => {
        spyOn(Capacitor, 'getPlatform').and.returnValue('android');
        api.requestMtu = () => {
          throw new Error('no plugin');
        };

        start('ACAIAS-P1A2B');
        await settle(300);

        expect(sent()).toEqual([
          IDENTIFY,
          NOTIFICATION_REQUEST,
          STATUS_REQUEST,
        ]);
      });

      it('disconnects when subscribing fails', async () => {
        spyOn(api, 'startNotification').and.callFake((...args: unknown[]) =>
          (args[4] as Callback)('no service'),
        );

        start('ACAIAS-P1A2B');
        await settle(2000);

        expect(scale.isConnected()).toBeFalse();
        expect(sent()).toEqual([]);
        expect(lost()).toBe(0);

        await settle(20000);
        expect(lost()).toBe(1);
      });

      it('disconnects when subscribing throws', async () => {
        spyOn(api, 'startNotification').and.throwError('gone');

        start('ACAIAS-P1A2B');
        await settle(2000);

        expect(scale.isConnected()).toBeFalse();
        expect(sent()).toEqual([]);

        await settle(5000);
        expect(lost()).toBe(1);
      });

      it('reports nothing lost when the ended notifications belong to a disconnect', async () => {
        await connect('ACAIAS-P1A2B');

        // As on iOS: the notifications end just before the disconnect is told.
        ble.endNotifications();
        scale.disconnectTriggered();
        await settle(20000);

        expect(lost()).toBe(0);
      });

      it('goes on when Android never answers the MTU request', async () => {
        spyOn(Capacitor, 'getPlatform').and.returnValue('android');
        api.requestMtu = () => undefined;

        start('ACAIAS-P1A2B');
        await settle(1500);
        expect(sent()).toEqual([]);

        await settle(1000);
        expect(sent()).toEqual([
          IDENTIFY,
          NOTIFICATION_REQUEST,
          STATUS_REQUEST,
        ]);
      });

      it('logs a failing write and goes on', async () => {
        let calls = 0;
        api.writeWithoutResponse = (...args: unknown[]) => {
          calls++;
          if (calls === 1) {
            throw new Error('gone');
          }
          (args[5] as Callback)('not permitted');
        };

        start('ACAIAS-P1A2B');
        await settle(300);

        expect(calls).toBe(3);
        expect(scale.isConnected()).toBeTrue();
      });

      it('retries a write that Android rejects as busy and delivers it once accepted', async () => {
        let busy = 2;
        let attempts = 0;
        api.writeWithoutResponse = (...args: unknown[]) => {
          attempts++;
          const data = hex(new Uint8Array(args[3] as ArrayBuffer));
          if (data === TARE && busy > 0) {
            busy--;
            (args[5] as Callback)(
              busy === 1 ? 'Write failed with status code 201' : 'Write failed',
            );
            return;
          }
          writes.push({ at: Date.now(), hex: data });
          (args[4] as Callback)();
        };

        await connect('PEARLS1A2B', ISSC_CHARACTERISTICS);
        attempts = 0;
        scale.tare();
        await settle(150);

        expect(attempts).toBe(3);
        expect(commands().map((write) => write.hex)).toEqual([TARE]);
      });

      it('gives up after repeated busy rejections and continues with the next command', async () => {
        const errorLog = spyOn(Logger.prototype, 'error');
        let tareAttempts = 0;
        api.writeWithoutResponse = (...args: unknown[]) => {
          const data = hex(new Uint8Array(args[3] as ArrayBuffer));
          if (data === TARE) {
            tareAttempts++;
            (args[5] as Callback)('Write failed with status code 201');
            return;
          }
          writes.push({ at: Date.now(), hex: data });
          (args[4] as Callback)();
        };

        await connect('PEARLS1A2B', ISSC_CHARACTERISTICS);
        scale.tare();
        scale.startTimer();
        await settle(600);

        expect(tareAttempts).toBe(11);
        expect(errorLog).toHaveBeenCalledWith(
          'Failed to write to the scale',
          'Write failed with status code 201',
        );
        expect(commands().map((write) => write.hex)).toEqual([
          'EF DD 0D 00 00 00 00',
        ]);
      });

      it('unblocks the queue when a write never confirms', async () => {
        let dropFirst = true;
        api.writeWithoutResponse = (...args: unknown[]) => {
          const data = hex(new Uint8Array(args[3] as ArrayBuffer));
          if (data === TARE && dropFirst) {
            dropFirst = false;
            return;
          }
          writes.push({ at: Date.now(), hex: data });
          (args[4] as Callback)();
        };

        await connect('PEARLS1A2B', ISSC_CHARACTERISTICS);
        scale.tare();
        scale.startTimer();
        await settle(2300);

        expect(commands().map((write) => write.hex)).toEqual([
          'EF DD 0D 00 00 00 00',
        ]);
      });

      it('drops a late busy error after disconnect without retrying or logging', async () => {
        const errorLog = spyOn(Logger.prototype, 'error');
        let failTare: Callback | undefined;
        let tareCalls = 0;
        api.writeWithoutResponse = (...args: unknown[]) => {
          const data = hex(new Uint8Array(args[3] as ArrayBuffer));
          if (data === TARE) {
            tareCalls++;
            failTare = args[5] as Callback;
            return;
          }
          writes.push({ at: Date.now(), hex: data });
          (args[4] as Callback)();
        };

        await connect('PEARLS1A2B', ISSC_CHARACTERISTICS);
        scale.tare();
        await settle(0);
        expect(tareCalls).toBe(1);

        scale.disconnectTriggered();
        failTare?.('Write failed with status code 201');
        await settle(200);

        expect(tareCalls).toBe(1);
        expect(errorLog).not.toHaveBeenCalled();
      });
    });

    describe('commands', () => {
      it('counts the timer commands and spaces them 250 ms apart', async () => {
        await connect('ACAIAS-P1A2B');

        expect(scale.startTimer()).toBeTrue();
        expect(scale.stopTimer()).toBeTrue();
        await settle(500);

        expect(commands().map((write) => write.hex)).toEqual([
          'EF DD 0D 00 00 00 00',
          'EF DD 0D 01 02 01 02',
        ]);
        expect(commands()[1].at - commands()[0].at).toBe(250);
      });

      it('sends tare, stop and reset of a brew in order', async () => {
        await connect('ACAIAS-P1A2B');

        expect(scale.tare()).toBeTrue();
        await settle(0);
        scale.stopTimer();
        await settle(0);
        scale.resetTimer();
        await settle(500);

        const [tare, stop, reset] = commands();
        expect([tare.hex, stop.hex, reset.hex]).toEqual([
          TARE,
          'EF DD 0D 00 02 00 02',
          'EF DD 0D 01 01 01 01',
        ]);
        expect(reset.at - stop.at).toBeGreaterThanOrEqual(250);
      });

      it('spaces the next timer command from the end of one Android first rejected as busy', async () => {
        const stopTimer = 'EF DD 0D 00 02 00 02';
        let busy = 5;
        api.writeWithoutResponse = (...args: unknown[]) => {
          const data = hex(new Uint8Array(args[3] as ArrayBuffer));
          if (data === stopTimer && busy > 0) {
            busy--;
            (args[5] as Callback)('Write failed with status code 201');
            return;
          }
          writes.push({ at: Date.now(), hex: data });
          (args[4] as Callback)();
        };
        await connect('PEARLS1A2B', ISSC_CHARACTERISTICS);

        scale.stopTimer();
        scale.resetTimer();
        await settle(1000);

        const [stop, reset] = commands();
        expect([stop.hex, reset.hex]).toEqual([
          stopTimer,
          'EF DD 0D 01 01 01 01',
        ]);
        expect(reset.at - stop.at).toBeGreaterThanOrEqual(250);
      });

      it('sends no timer command to a scale of unknown model (section 5.5)', async () => {
        await connect('ACAIA');

        expect(scale.startTimer()).toBeFalse();
        expect(scale.tare()).toBeTrue();
        await settle(500);

        expect(commands().map((write) => write.hex)).toEqual([TARE]);
      });

      it('sends no timer command to an Umbra', async () => {
        await connect('UMBRA-1A2B');

        expect(scale.startTimer()).toBeFalse();
        expect(scale.stopTimer()).toBeFalse();
        expect(scale.resetTimer()).toBeFalse();
        expect(scale.tare()).toBeTrue();
        await settle(500);

        expect(commands().map((write) => write.hex)).toEqual([TARE]);
      });

      it('writes nothing more after the disconnect', async () => {
        await connect('ACAIAS-P1A2B');
        scale.startTimer();
        scale.stopTimer();
        await Promise.resolve();

        scale.disconnectTriggered();
        await settle(3000);

        expect(commands().length).toBeLessThanOrEqual(1);
        expect(sent()).not.toContain(IDENTIFY);
        expect(scale.isConnected()).toBeFalse();
        expect(scale.tare()).toBeFalse();
        expect(scale.startTimer()).toBeFalse();
      });
    });

    describe('events', () => {
      it('reports the weight in grams', async () => {
        await connect('ACAIAS-P1A2B');

        await receive(event(weightOf(1263, 1)));
        await receive(event(weightOf(1000, 3)));

        expect(events[0]).toEqual([EventType.WEIGHT, 126.3]);
        expect(events[1][0]).toBe(EventType.WEIGHT);
        expect(events[1][1]).toBeCloseTo(28.349523125, 9);
      });

      it('takes the decimals of a Pyxis on FE40 from the unit of its status', async () => {
        await connect('PYXIS-1A2B');

        await receive(frame(0x08, [0x03, 0x5a, 0x05]));
        await receive(event([0x05, 0xd2, 0x04, 0x00, 0x00, 0x01, 0x00]));

        expect(events.at(-1)[1]).toBeCloseTo(0.1234 * 28.349523125, 9);
      });

      it('reads the weight and the 4-byte timer item of an Onyx', async () => {
        await connect('ACAIAM-O1A2B');

        await receive(
          event(
            weightOf(1263, 1),
            [0x07, 0x00, 0x01, 0x00, 0x01],
            [0x06, 0x50],
          ),
        );

        expect(events).toEqual([
          [EventType.WEIGHT, 126.3],
          [EventType.BATTERY, 80],
        ]);
      });

      it('reads the battery of an Onyx from its status message', async () => {
        await connect('ACAIAM-O1A2B');

        await receive(
          frame(
            0x08,
            [
              0x17, 0x64, 0x01, 0x04, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x05,
              0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x03,
              0x01,
            ],
          ),
        );

        expect(events).toEqual([[EventType.BATTERY, 100]]);
      });

      it('asks a Pyxis2 for its status every 20 s and reports the battery of the answer', async () => {
        await connect('ACAIAS-P1A2B');
        const keepTalking = async (ms: number) => {
          for (let t = 0; t < ms; t += 500) {
            await receive(event(weightOf(10, 1)));
            await settle(500);
          }
        };

        await keepTalking(20000);
        expect(sent()).toEqual([STATUS_REQUEST]);
        await receive(frame(0x08, [0x05, 0x4b, 0x00, 0x01, 0x02]));
        await keepTalking(20000);

        expect(sent()).toEqual([STATUS_REQUEST, STATUS_REQUEST]);
        expect(events.filter(([type]) => type === EventType.BATTERY)).toEqual([
          [EventType.BATTERY, 75],
        ]);
      });

      it('logs the bytes of the first message of each kind, also of an unknown one', async () => {
        await connect('ACAIAS-P1A2B');
        const logged: number[][] = [];
        const log = Logger.attachOnLog().subscribe(({ log: line }) => {
          const bytes = /"First message",(\[.*\])\]/.exec(line)?.[1];
          if (bytes) {
            logged.push(JSON.parse(bytes) as number[]);
          }
        });
        const weight = event(weightOf(10, 1));
        const unknownItem = event([0x7e, 1, 2, 3, 4, 5, 6]);
        const status = frame(0x08, [0x05, 0x4b, 0x00, 0x01, 0x02]);
        const unknownType = frame(0x22, [0x01, 0x02]);

        for (const message of [
          weight,
          event(weightOf(11, 1)),
          unknownItem,
          status,
          status,
          unknownType,
        ]) {
          await receive(message);
        }
        log.unsubscribe();

        expect(logged).toEqual([weight, unknownItem, status, unknownType]);
      });

      it('asks for the status no more after the disconnect', async () => {
        await connect('ACAIAS-P1A2B');
        scale.disconnect();

        await settle(60000);

        expect(sent()).toEqual([]);
      });

      it('reports the battery from items and status, at most 100 and only when it changes', async () => {
        await connect('COSMO-1A2B');

        await receive(event([0x06, 0x50]));
        await receive(event([0x06, 0x50]));
        await receive(event([0x06, 0x7f]));
        await receive(frame(0x08, [0x05, 0xe4, 0x00, 0x01, 0x02]));
        await receive(frame(0x08, [0x05, 0x5a, 0x00, 0x01, 0x02]));
        await receive(frame(0x08, [0x01]));

        expect(events).toEqual([
          [EventType.BATTERY, 80],
          [EventType.BATTERY, 100],
          [EventType.BATTERY, 90],
        ]);
      });

      it('reports the keys of the scale', async () => {
        await connect('ACAIAL1A2B');

        await receive(key(0));
        await receive(key(8));
        await receive(key(10));
        await settle(500);
        await receive(key(9));

        expect(events.map(([type]) => type)).toEqual([
          EventType.TARE,
          EventType.TIMER_START,
          EventType.TIMER_STOP,
          EventType.TIMER_RESET,
        ]);
      });

      it('takes an unknown key as stop while running and as reset while stopped (#336)', async () => {
        await connect('ACAIAL1A2B');

        await receive(key(0x0f));
        scale.startTimer();
        await receive(key(0x0f));
        await receive(key(0x0f));
        await receive(key(0x0f));

        expect(events.map(([type]) => type)).toEqual([
          EventType.TIMER_STOP,
          EventType.TIMER_RESET,
        ]);
      });

      it('reports only the tare key of an Umbra', async () => {
        await connect('UMBRA-1A2B');

        await receive(key(8));
        await receive(key(0x0f));
        await receive(key(0));

        expect(events).toEqual([[EventType.TARE, 0]]);
      });

      it('reports the timer messages of a Pyxis2', async () => {
        await connect('ACAIAS-P1A2B');

        await receive(frame(0x0d, [0x00, 0x00]));
        await receive(frame(0x0d, [0x00, 0x02]));
        await receive(frame(0x0d, [0x00, 0x01]));
        await receive(frame(0x0d, [0x00, 0x07]));

        expect(events.map(([type]) => type)).toEqual([
          EventType.TIMER_START,
          EventType.TIMER_STOP,
          EventType.TIMER_RESET,
        ]);
      });

      it('ignores a Pyxis2 timer message for a second after an own timer command', async () => {
        await connect('ACAIAS-P1A2B');
        scale.startTimer();
        await settle(0);

        await receive(frame(0x0d, [0x00, 0x00]));
        await settle(900);
        await receive(frame(0x0d, [0x00, 0x02]));

        expect(events.map(([type]) => type)).toEqual([EventType.TIMER_STOP]);
      });

      it('ignores the answer of a Pyxis2 to a timer command whose write is not confirmed yet', async () => {
        await connect('ACAIAS-P1A2B');
        api.writeWithoutResponse = () => undefined;

        scale.startTimer();
        await settle(0);
        await receive(frame(0x0d, [0x00, 0x00]));

        expect(events).toEqual([]);
      });

      it('reports a press once when a key item and a timer message tell of it', async () => {
        await connect('ACAIAS-P1A2B');

        await receive(key(8));
        await receive(frame(0x0d, [0x00, 0x00]));
        await settle(500);
        await receive(frame(0x0d, [0x00, 0x00]));

        expect(events.map(([type]) => type)).toEqual([
          EventType.TIMER_START,
          EventType.TIMER_START,
        ]);
      });

      it('ignores timer messages of other models', async () => {
        await connect('COSMO-1A2B');

        await receive(frame(0x0d, [0x00, 0x00]));

        expect(events).toEqual([]);
      });

      it('reads a notification after the disconnect no more', async () => {
        await connect('ACAIAS-P1A2B');
        scale.disconnectTriggered();

        await receive(event(weightOf(10, 1)));

        expect(events).toEqual([]);
      });
    });
  });
});
