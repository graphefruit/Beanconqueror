import { Subscription } from 'rxjs';

import { FakeBle, settle } from '../../../test-utils/fake-ble';
import { BookooMotto } from '../bookooMotto';
import { Logger } from '../common/logger';

const NOTIFIED = '4d543830-0003-4b80-8f00-424f4f4b4f4f';
const HEAD = 8;

/** What the grinder tells in rest with no preset chosen, as recorded on a device. */
const PERIOD = {
  feedingRpm: 60,
  feedingRpmDynamicMax: 65,
  bladeGap: 610,
  grindRpm: 800,
  humidity: 0,
  devState: 'IDLE',
  netState: 'CONNECTED',
  totalGrinds: 12,
  cupDetect: true,
  autoStop: true,
  adjustmentPurge: true,
  fastClean: true,
  brightness: 1,
  standbySec: 60,
  selectPreset: -1,
};

function without(left: keyof typeof PERIOD): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(PERIOD).filter(([key]) => key !== left),
  );
}

function bytesOf(message: unknown): number[] {
  const text = typeof message === 'string' ? message : JSON.stringify(message);
  return [...new TextEncoder().encode(text)];
}

/** The frames the grinder sends a message in. */
function framed(message: unknown, sequence = 7, partLength = 100): number[][] {
  const bytes = bytesOf(message);
  const frames: number[][] = [];
  for (let at = 0; at < bytes.length; at += partLength) {
    const head = [sequence, bytes.length, at].flatMap((n) => [
      n % 256,
      Math.floor(n / 256),
    ]);
    frames.push([0xa5, 1, ...head, ...bytes.slice(at, at + partLength)]);
  }
  return frames;
}

/** Lets what follows from a settled promise happen, however many steps it has. */
async function promises(): Promise<void> {
  for (let i = 0; i < 50; i++) {
    await Promise.resolve();
  }
}

describe('The Bookoo Motto 80', () => {
  let ble: FakeBle;
  let grinder: BookooMotto;
  let log: string[];
  let logged: Subscription;

  beforeEach(() => {
    jasmine
      .clock()
      .install()
      .mockDate(new Date(2026, 0, 5, 8));
    ble = new FakeBle();
    ble.install();
    log = [];
    logged = Logger.attachOnLog().subscribe((line) => log.push(line.log));
    grinder = new BookooMotto({
      id: 'AA:BB',
      name: 'BOOKOO MT80 0A1B2C3D',
      rssi: -50,
      advertising: new ArrayBuffer(0),
      characteristics: [],
    });
  });

  afterEach(() => {
    logged.unsubscribe();
    ble.uninstall();
    jasmine.clock().uninstall();
  });

  function hears(message: unknown): void {
    framed(message).forEach((frame) => ble.notify(frame, NOTIFIED));
  }

  function tells(period: Record<string, unknown>): void {
    hears({ broadcast: { periodInfo: period } });
  }

  async function started(period: Record<string, unknown> = PERIOD) {
    const start = grinder.start();
    await settle(50);
    tells(period);
    expect(await start).toBeTrue();
    ble.written.length = 0;
  }

  /** What `promise` resolves with once `ms` are over; undefined while it is open. */
  async function after<T>(promise: Promise<T>, ms: number) {
    let result: T | undefined;
    void promise.then((value) => (result = value));
    await promises();
    await settle(ms);
    await promises();
    return result;
  }

  /** The messages that reached the grinder, each put together from its frames. */
  function requests(): unknown[] {
    const messages: unknown[] = [];
    let bytes: number[] = [];
    let sequence: number | undefined;
    for (const frame of ble.written) {
      expect(frame.length).toBeLessThanOrEqual(20);
      expect([frame[0], frame[1]]).toEqual([0xa5, 1]);
      const at = (index: number) => frame[index] + 256 * frame[index + 1];
      if (at(6) === 0) {
        bytes = [];
        sequence = at(2);
      }
      expect(at(2)).toBe(sequence);
      expect(at(6)).toBe(bytes.length);
      bytes.push(...frame.slice(HEAD));
      if (bytes.length === at(4)) {
        const text = new TextDecoder().decode(new Uint8Array(bytes));
        messages.push((JSON.parse(text) as { request: unknown }).request);
      }
    }
    return messages;
  }

  const setting = (data: Record<string, number>) => ({
    geneSetting: { op: 'set', data },
  });

  describe('when it is started', () => {
    it('says hello and is connected once the grinder has told its values', async () => {
      const start = grinder.start();

      expect(await after(start, 3_000)).toBeUndefined();
      expect(requests()).toEqual([{ appHello: { op: 'handshake' } }]);
      tells(PERIOD);
      expect(await after(start, 50)).toBeTrue();
      expect(grinder.device_name).toBe('BOOKOO MT80 0A1B2C3D');
      expect(grinder.reading()).toEqual({ grind: 610, speed: 800, feed: 60 });
    });

    it('is not connected without values for five seconds', async () => {
      const start = grinder.start();
      await settle(50);
      // An answer to the hello is no value.
      hears({ response: { appHello: { result: 'success' } } });

      expect(await after(start, 4_800)).toBeUndefined();
      expect(await after(start, 300)).toBeFalse();
      expect(ble.hears(NOTIFIED)).toBeFalse();
    });

    it('is given up after five seconds, also when listening never begins', async () => {
      ble.listeningTakes = 60_000;
      const start = grinder.start();

      expect(await after(start, 4_800)).toBeUndefined();
      expect(await after(start, 300)).toBeFalse();
    });

    it('is given up after five seconds, also while the last stop is open', async () => {
      ble.listeningTakes = 60_000;
      void grinder.start();
      await settle(50);
      void grinder.stop();
      const again = grinder.start();

      expect(await after(again, 4_800)).toBeUndefined();
      expect(await after(again, 300)).toBeFalse();
    });

    it('is not connected when the hello cannot be written', async () => {
      ble.refuses = () => true;

      expect(await after(grinder.start(), 100)).toBeFalse();
      expect(ble.hears(NOTIFIED)).toBeFalse();
    });

    it('is not connected without Bluetooth', async () => {
      ble.uninstall();

      expect(await after(grinder.start(), 100)).toBeFalse();
    });

    it('starts once, however often it is asked', async () => {
      void grinder.start();
      void grinder.start();
      await settle(100);

      expect(requests().length).toBe(1);
    });

    it('leaves nothing listening when it is stopped meanwhile', async () => {
      ble.listeningTakes = 500;
      const start = grinder.start();
      await settle(100);
      const stop = grinder.stop();

      expect(await after(start, 1_000)).toBeFalse();
      await stop;
      expect(ble.hears(NOTIFIED)).toBeFalse();
      expect(ble.written).toEqual([]);
    });

    it('forgets the values of before when it is started again', async () => {
      await started();
      await grinder.stop();
      expect(ble.hears(NOTIFIED)).toBeFalse();
      expect(await grinder.write({ speed: 900 })).toBeFalse();

      const start = grinder.start();
      expect(grinder.reading()).toEqual({});
      expect(grinder.takesValues()).toBeUndefined();
      await settle(50);
      tells({ bladeGap: 300 });

      expect(await after(start, 50)).toBeTrue();
      expect(grinder.reading()).toEqual({ grind: 300 });
    });
  });

  describe('what it tells', () => {
    it('counts every message, also two within 100 ms', async () => {
      await started();

      tells({ ...PERIOD, bladeGap: 615 });
      jasmine.clock().tick(50);
      tells({ ...PERIOD, bladeGap: 620 });

      expect(grinder.reading().grind).toBe(620);
    });

    it('leaves out a value it never told', async () => {
      await started(without('feedingRpm'));

      expect(grinder.reading()).toEqual({ grind: 610, speed: 800 });
      expect('feed' in grinder.reading()).toBeFalse();
    });

    it('takes only a number for a value, also one in a text', async () => {
      await started({ grindRpm: 800 });

      for (const none of ['abc', null, '', ' ', true, [], NaN, {}]) {
        tells({ bladeGap: none, grindRpm: 800 });
        expect('grind' in grinder.reading())
          .withContext(JSON.stringify(none))
          .toBeFalse();
      }
      tells({ bladeGap: '262' });
      expect(grinder.reading().grind).toBe(262);
      tells({ bladeGap: 0 });
      expect(grinder.reading().grind).toBe(0);
    });

    it('keeps the same reading while no value changes', async () => {
      await started();
      const before = grinder.reading();

      tells({ ...PERIOD, humidity: 3 });

      expect(grinder.reading()).toBe(before);
    });

    it('does not take the answer to a write for where it stands', async () => {
      await started();

      hears({
        response: {
          geneSetting: { result: 'success', data: { bladeGap: 300 } },
        },
      });

      expect(grinder.reading().grind).toBe(610);
    });

    it('takes values only while no preset is chosen', async () => {
      await started(without('selectPreset'));
      expect(grinder.takesValues()).toBeUndefined();

      for (const preset of [0, 1, 2]) {
        tells({ ...PERIOD, selectPreset: preset });
        expect(grinder.takesValues()).toBeFalse();
      }
      tells(PERIOD);
      expect(grinder.takesValues()).toBeTrue();
    });

    it('does not say whether it takes values on a preset nobody knows', async () => {
      await started();
      const unknown = [
        { ...PERIOD, selectPreset: 7 },
        { ...PERIOD, selectPreset: null },
        without('selectPreset'),
      ];

      for (const period of unknown) {
        tells({ ...PERIOD, selectPreset: 1 });
        expect(grinder.takesValues()).toBeFalse();
        tells(period);
        expect(grinder.takesValues())
          .withContext(String(period['selectPreset']))
          .toBeUndefined();
      }
    });

    it('sets the highest feed by its speed', async () => {
      await started();
      const step = 1;
      expect(grinder.limits()).toEqual({
        speed: { min: 500, max: 1500, step },
        feed: { min: 10, max: 65, step },
      });

      tells({ ...PERIOD, grindRpm: 500, feedingRpmDynamicMax: 40 });

      expect(grinder.limits().feed).toEqual({ min: 10, max: 40, step });
    });

    it('is turning while the burrs are moved', async () => {
      await started();

      tells({ ...PERIOD, devState: 'ADJUSTMENTPURGE' });
      expect(grinder.isTurning()).toBeTrue();
      tells(without('devState'));
      expect(grinder.isTurning()).toBeTrue();
      tells(PERIOD);
      expect(grinder.isTurning()).toBeFalse();
    });
  });

  describe('its messages', () => {
    const MESSAGE = {
      note: 'Mühle',
      broadcast: { periodInfo: { bladeGap: 1 } },
    };

    beforeEach(() => started({ grindRpm: 800 }));

    function send(frames: readonly number[][]): void {
      frames.forEach((frame) => ble.notify(frame, NOTIFIED));
    }

    it('are put together from frames of any length, also through a letter', () => {
      for (let partLength = 1; partLength <= 60; partLength++) {
        const message = {
          ...MESSAGE,
          broadcast: { periodInfo: { bladeGap: partLength } },
        };
        send(framed(message, partLength, partLength));
        expect(grinder.reading().grind).toBe(partLength);
      }
    });

    it('are dropped when a frame does not fit, and the next one counts', () => {
      const [first, second, ...rest] = framed(MESSAGE, 3, 12);
      const changed = (frame: number[], at: number, value: number) =>
        frame.map((byte, index) => (index === at ? value : byte));
      const broken: Record<string, number[][]> = {
        'wrong order': [first, rest[0], second, ...rest.slice(1)],
        'no beginning': [second, ...rest],
        'wrong mark': [changed(first, 0, 0), second, ...rest],
        'wrong version': [changed(first, 1, 2), second, ...rest],
        'another message': [first, changed(second, 2, 4), ...rest],
        'another length': [first, changed(second, 4, 9), ...rest],
        'too long': [changed(first, 4, 5), second, ...rest],
        'far too long': [changed(first, 5, 255), second, ...rest],
        'no part': [first, second.slice(0, HEAD), second, ...rest],
        'not even a head': [first, [0xa5], second, ...rest],
      };

      for (const [what, frames] of Object.entries(broken)) {
        send(frames);
        expect(grinder.reading().grind).withContext(what).toBeUndefined();
      }
      send(framed(MESSAGE, 4, 12));
      expect(grinder.reading().grind).toBe(1);
    });

    it('are dropped after a gap of more than two seconds', () => {
      const [first, ...rest] = framed(MESSAGE, 3, 12);

      send([first]);
      jasmine.clock().tick(2_001);
      send(rest);
      expect(grinder.reading().grind).toBeUndefined();

      send([first]);
      jasmine.clock().tick(1_900);
      send(rest);
      expect(grinder.reading().grind).toBe(1);
    });

    it('are left alone when there is no value in them', () => {
      for (const other of [null, 3, [], {}, { broadcast: null }]) {
        hears(other);
      }

      expect(grinder.reading()).toEqual({ speed: 800 });
    });
  });

  describe('what it is sent', () => {
    it('is speed and feed, the feed once the speed is told', async () => {
      await started({
        ...PERIOD,
        grindRpm: 500,
        feedingRpm: 40,
        feedingRpmDynamicMax: 40,
      });
      const write = grinder.write({ speed: 800, feed: 60 });

      expect(await after(write, 1_000)).toBeUndefined();
      expect(requests()).toEqual([setting({ grindRpm: 800 })]);
      tells({ ...PERIOD, feedingRpm: 40 });

      expect(await after(write, 50)).toBeTrue();
      expect(requests()).toEqual([
        setting({ grindRpm: 800 }),
        setting({ feedingRpm: 60 }),
      ]);
    });

    it('is no feed when the speed is never told', async () => {
      await started();
      const write = grinder.write({ speed: 900, feed: 50 });
      await settle(50);
      hears({
        response: {
          geneSetting: { result: 'success', data: { grindRpm: 900 } },
        },
      });

      expect(await after(write, 5_100)).toBeFalse();
      expect(requests()).toEqual([setting({ grindRpm: 900 })]);
      expect(grinder.reading().speed).toBe(800);
    });

    it('is never a grind size', async () => {
      await started();
      const values = { grind: 300, speed: 900 };

      expect(await grinder.write(values)).toBeTrue();
      expect(requests()).toEqual([setting({ grindRpm: 900 })]);
    });

    it('is nothing outside its limits, on a preset or without a value', async () => {
      await started();
      const values = [
        { speed: 499 },
        { speed: 1501 },
        { speed: NaN },
        { feed: 9 },
        { feed: 66 },
        {},
      ];
      for (const value of values) {
        expect(await grinder.write(value))
          .withContext(JSON.stringify(value))
          .toBeFalse();
      }
      tells({ ...PERIOD, selectPreset: 1 });
      expect(await grinder.write({ speed: 900 })).toBeFalse();

      expect(ble.written).toEqual([]);
    });

    it('is a value also on a preset nobody knows', async () => {
      await started({ ...PERIOD, selectPreset: 7 });

      expect(await grinder.write({ speed: 900 })).toBeTrue();
      expect(requests()).toEqual([setting({ grindRpm: 900 })]);
    });

    it('is no feed before the highest one is told', async () => {
      await started(without('feedingRpmDynamicMax'));

      expect(grinder.limits().feed).toBeUndefined();
      expect(await grinder.write({ feed: 50 })).toBeFalse();
      expect(ble.written).toEqual([]);
    });

    it('is one whole message after the other', async () => {
      await started();
      ble.writesTake = 30;

      const writes = Promise.all([
        grinder.write({ speed: 900 }),
        grinder.write({ feed: 50 }),
      ]);

      expect(await after(writes, 2_000)).toEqual([true, true]);
      expect(requests()).toEqual([
        setting({ grindRpm: 900 }),
        setting({ feedingRpm: 50 }),
      ]);
    });

    it('is given up after five seconds without an answer, and the next goes out', async () => {
      await started();
      let isFirst = true;
      ble.ignores = () => isFirst;
      const lost = grinder.write({ speed: 900 });
      const next = grinder.write({ speed: 1000 });

      expect(await after(lost, 4_800)).toBeUndefined();
      isFirst = false;
      expect(await after(lost, 300)).toBeFalse();
      expect(await after(next, 50)).toBeTrue();
      expect(requests()).toEqual([setting({ grindRpm: 1000 })]);
      expect(grinder.isStuck()).toBeFalse();
    });

    it('is stuck after two without an answer', async () => {
      await started();
      ble.ignores = () => true;

      await after(grinder.write({ speed: 900 }), 5_100);
      expect(grinder.isStuck()).toBeFalse();
      await after(grinder.write({ speed: 900 }), 5_100);
      expect(grinder.isStuck()).toBeTrue();
      expect(ble.written).toEqual([]);
    });

    it('is not stuck by writes that fail', async () => {
      await started();
      ble.refuses = () => true;

      expect(await grinder.write({ speed: 900 })).toBeFalse();
      expect(await grinder.write({ speed: 900 })).toBeFalse();
      expect(grinder.isStuck()).toBeFalse();
    });
  });

  describe('in the log', () => {
    it('is no serial number and no Wi-Fi, not even of a broken message', async () => {
      const baseInfo = { snCode: 'SN-INVENTED', wifiName: 'Invented Wi-Fi' };
      await started();
      const message = { broadcast: { baseInfo, periodInfo: PERIOD } };

      hears(message);
      const text = JSON.stringify(message);
      hears(text.replace('"snCode"', 'snCode'));
      hears(text.replace('"Invented Wi-Fi"', 'Invented Wi-Fi'));

      expect(log.filter((line) => line.includes('not be read')).length).toBe(2);
      expect(log.join()).not.toMatch(/snCode|SN-|wifiName|Invented/);
    });

    it('are the values when they change, once a second at most', async () => {
      await started();
      const values = () => log.filter((line) => line.includes('It tells'));
      jasmine.clock().tick(1_000);
      log.length = 0;

      tells(PERIOD);
      expect(values()).toEqual([]);
      for (let grind = 615; grind <= 660; grind += 5) {
        tells({ ...PERIOD, bladeGap: grind });
        jasmine.clock().tick(100);
      }
      tells({ ...PERIOD, bladeGap: 660 });

      expect(values().length).toBe(2);
      expect(values()[0]).toContain('{"grind":615,"speed":800,"feed":60}');
      expect(values()[1]).toContain('{"grind":660,"speed":800,"feed":60}');
    });
  });
});
