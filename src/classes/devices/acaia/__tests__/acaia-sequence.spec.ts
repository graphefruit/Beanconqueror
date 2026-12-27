/**
 * The connection sequence of the Acaia driver (spec sections 2.3 and 4): what is written
 * for each model, in what order, when, where and how. Times are ms after t0, the moment
 * startNotification is called.
 */
import {
  advance,
  discardPendingTimers,
  drainMicrotasks,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { Logger } from '../../common/logger';
import {
  heartbeatCommand,
  identifyCommand,
  REQUESTED_MTU,
  sameUuid,
  ScaleService,
} from '../open-protocol';
import { toHex } from '../open-protocol/__tests__/hex';
import {
  AcaiaHarness,
  characteristicsOf,
  corrupted,
  GRAMS_UNIT,
  HarnessOptions,
  ISSC_SERVICE,
  LEGACY_SERVICE,
  NAMES,
  shortStatusFrame,
  ST_SERVICE,
  statusFrame,
  weightFrame,
} from './acaia-test-kit';

/** Identify and notification request at t0 and t0 + 1 s, the scale first answering at 1100. */
const IDENTIFY_TWICE: [number, string][] = [
  [0, 'identify'],
  [150, 'notification request'],
  [1000, 'identify'],
  [1150, 'notification request'],
];

/**
 * A PROCHBT name or the fallback rules (`needsHeartbeat`): the heartbeat at t0, before
 * identify, and at t0 + 2 s, around IDENTIFY_TWICE.
 */
const HEARTBEAT_AND_IDENTIFY_TWICE: [number, string][] = [
  [0, 'heartbeat'],
  ...IDENTIFY_TWICE,
  [2000, 'heartbeat'],
];

/**
 * Every other name: IDENTIFY_TWICE, with the heartbeat right after the first notification
 * request, at 150, and 2 s later.
 */
const IDENTIFY_TWICE_THEN_HEARTBEAT: [number, string][] = [
  [0, 'identify'],
  [150, 'notification request'],
  [150, 'heartbeat'],
  [1000, 'identify'],
  [1150, 'notification request'],
  [2150, 'heartbeat'],
];

/**
 * Cinco and Pyxis, which send no status in these cases: IDENTIFY_TWICE_THEN_HEARTBEAT with
 * the status request 150 ms after the first frame at 1100, then every 500 ms until a
 * status comes.
 */
const CINCO_PYXIS_WRITES: [number, string][] = [
  [0, 'identify'],
  [150, 'notification request'],
  [150, 'heartbeat'],
  [1000, 'identify'],
  [1150, 'notification request'],
  [1250, 'status request'],
  [1750, 'status request'],
  [2150, 'heartbeat'],
  [2250, 'status request'],
  [2750, 'status request'],
];

interface ModelCase {
  readonly model: string;
  readonly name: string | undefined;
  readonly service: ScaleService;
  /** The writes until t0 + 3 s, when the first frame arrives at t0 + 1100. */
  readonly writes: [number, string][];
}

const MODELS: readonly ModelCase[] = [
  {
    model: 'Pyxis2',
    name: NAMES.PYXIS2,
    service: ST_SERVICE,
    writes: IDENTIFY_TWICE_THEN_HEARTBEAT,
  },
  {
    model: 'Pearl (PROCHBT)',
    name: NAMES.PEARL_PROCHBT,
    service: LEGACY_SERVICE,
    writes: HEARTBEAT_AND_IDENTIFY_TWICE,
  },
  {
    model: 'Lunar',
    name: NAMES.LUNAR,
    service: ISSC_SERVICE,
    writes: IDENTIFY_TWICE_THEN_HEARTBEAT,
  },
  {
    model: 'Onyx',
    name: NAMES.ONYX,
    service: ISSC_SERVICE,
    writes: IDENTIFY_TWICE_THEN_HEARTBEAT,
  },
  {
    model: 'Umbra',
    name: NAMES.UMBRA,
    service: ST_SERVICE,
    writes: IDENTIFY_TWICE_THEN_HEARTBEAT,
  },
  {
    model: 'Cinco',
    name: NAMES.CINCO,
    service: ISSC_SERVICE,
    writes: CINCO_PYXIS_WRITES,
  },
  {
    model: 'Pyxis',
    name: NAMES.PYXIS,
    service: ISSC_SERVICE,
    writes: CINCO_PYXIS_WRITES,
  },
  {
    model: 'an unknown name',
    name: NAMES.UNKNOWN,
    service: LEGACY_SERVICE,
    writes: HEARTBEAT_AND_IDENTIFY_TWICE,
  },
  {
    model: 'no name',
    name: undefined,
    service: LEGACY_SERVICE,
    writes: HEARTBEAT_AND_IDENTIFY_TWICE,
  },
];

describe('AcaiaScale connection sequence', () => {
  let h: AcaiaHarness | null;

  beforeEach(() => {
    installFakeClock();
    h = null;
  });

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  async function connected(options: HarnessOptions): Promise<AcaiaHarness> {
    h = new AcaiaHarness(options);
    return h.connect();
  }

  describe('per model', () => {
    for (const testCase of MODELS) {
      it(`writes the sequence of ${testCase.model}, without response, to its write characteristic`, async () => {
        // Arrange
        const scale = await connected({
          name: testCase.name,
          characteristics: characteristicsOf(testCase.service),
        });

        // Act
        await scale.at(1100);
        await scale.send(weightFrame(0));
        await scale.at(3000);

        // Assert
        expect(scale.writeLog()).toEqual(testCase.writes);
        for (const write of scale.ble.writes) {
          expect(write.method).toBe('writeWithoutResponse');
          expect(sameUuid(write.service, testCase.service.service))
            .withContext(`service ${write.service}`)
            .toBe(true);
          expect(sameUuid(write.characteristic, testCase.service.write))
            .withContext(`characteristic ${write.characteristic}`)
            .toBe(true);
          expect(write.arrayBuffer)
            .withContext('data is an ArrayBuffer')
            .toBe(true);
        }
      });
    }

    it('starts notifications on the notify characteristic of the service', async () => {
      // Act
      const scale = await connected({
        name: NAMES.PYXIS2,
        characteristics: characteristicsOf(ST_SERVICE),
      });

      // Assert
      const starts = scale.ble.calls.filter(
        (call) => call.method === 'startNotification',
      );
      expect(starts.length).toBe(1);
      expect(sameUuid(starts[0].service, ST_SERVICE.service)).toBe(true);
      expect(sameUuid(starts[0].characteristic, ST_SERVICE.notify)).toBe(true);
    });
  });

  describe('MTU', () => {
    it('requests an MTU of 247 on Android before starting notifications', async () => {
      // Act
      const scale = await connected({
        name: NAMES.PYXIS2,
        platform: 'android',
      });

      // Assert
      const methods = scale.ble.calls.map((call) => call.method);
      expect(methods.slice(0, 3)).toEqual([
        'requestMtu',
        'startNotification',
        'writeWithoutResponse',
      ]);
      expect(scale.ble.calls[0].mtu).toBe(247);
      expect(REQUESTED_MTU).toBe(247);
    });

    it('goes on with the sequence when the MTU request fails', async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.PYXIS2, platform: 'android' });
      h.ble.mtuError = 'MTU refused';

      // Act
      await h.connect();
      await h.at(200);

      // Assert
      expect(h.ble.calls.map((call) => call.method).slice(0, 2)).toEqual([
        'requestMtu',
        'startNotification',
      ]);
      expect(h.writeLogWithoutHeartbeats()).toEqual([
        [0, 'identify'],
        [150, 'notification request'],
      ]);
    });

    it('waits for the MTU answer, and starts the sequence when notifications start', async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.PYXIS2, platform: 'android' });
      h.ble.mtuDelayMs = 300;
      const connectAt = Date.now();

      // Act
      await h.connectAndWait(300);
      await h.at(200);

      // Assert
      expect(h.t0 - connectAt).toBe(300);
      expect(h.writeLogWithoutHeartbeats()).toEqual([
        [0, 'identify'],
        [150, 'notification request'],
      ]);
    });

    it('starts notifications 2 s after an MTU request that is never answered', async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.PYXIS2, platform: 'android' });
      h.ble.mtuDelayMs = 60_000;
      const connectAt = Date.now();

      // Act
      await h.connectAndWait(2000);
      await h.at(200);

      // Assert
      expect(h.t0 - connectAt).toBe(2000);
      expect(h.writeLogWithoutHeartbeats()).toEqual([
        [0, 'identify'],
        [150, 'notification request'],
      ]);
    });

    it('stops waiting for the MTU answer once it came', async () => {
      // Arrange
      const logs: string[] = [];
      const subscription = Logger.attachOnLog().subscribe((entry) =>
        logs.push(entry.log),
      );

      // Act
      const scale = await connected({
        name: NAMES.PYXIS2,
        platform: 'android',
      });
      await scale.at(50);
      await scale.send(weightFrame(0));
      await scale.keepAliveUntil(3000);
      subscription.unsubscribe();

      // Assert
      expect(logs.filter((log) => log.includes('MTU'))).toEqual([]);
    });

    it('starts notifications once when the MTU answer comes after the 2 s', async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.PYXIS2, platform: 'android' });
      h.ble.mtuDelayMs = 3000;

      // Act
      await h.connectAndWait(2000);
      await h.at(50);
      await h.send(weightFrame(0));
      await h.keepAliveUntil(2000);

      // Assert
      expect(
        h.ble.calls.filter((call) => call.method === 'startNotification')
          .length,
      ).toBe(1);
      expect(h.writeNames().filter((name) => name === 'identify')).toEqual([
        'identify',
      ]);
    });

    it('requests no MTU on iOS and writes the same sequence', async () => {
      // Act
      const scale = await connected({ name: NAMES.PYXIS2, platform: 'ios' });
      await scale.at(1100);
      await scale.send(weightFrame(0));
      await scale.at(3000);

      // Assert
      expect(scale.ble.calls.some((call) => call.method === 'requestMtu')).toBe(
        false,
      );
      expect(scale.ble.calls[0].method).toBe('startNotification');
      expect(scale.writeLogWithoutHeartbeats()).toEqual(IDENTIFY_TWICE);
    });

    it('never writes the raw [0, 1] of the old driver', async () => {
      // Act
      const scale = await connected({ name: NAMES.LUNAR, platform: 'android' });
      await scale.at(2500);

      // Assert
      expect(
        scale.ble.writes.some(
          (call) => toHex(call.bytes ?? new Uint8Array()) === '00 01',
        ),
      ).toBe(false);
      expect(
        scale.writeNames().every((name) => !name.startsWith('unknown')),
      ).toBe(true);
    });
  });

  describe('identify and heartbeat', () => {
    it('sends identify with the identity 012345678901234 on every model', async () => {
      // The literal is the point: the old driver sent "---------------" to non-Pyxis scales.
      expect(toHex(identifyCommand())).toBe(
        'EF DD 0B 30 31 32 33 34 35 36 37 38 39 30 31 32 33 34 9A 6D',
      );
      for (const name of [NAMES.LUNAR, NAMES.PEARL, NAMES.CINCO, NAMES.UMBRA]) {
        h?.dispose();
        discardPendingTimers();
        const scale = await connected({
          name,
          characteristics: characteristicsOf(LEGACY_SERVICE),
        });
        // The first write: these names get the heartbeat after the notification request.
        expect(toHex(scale.ble.writes[0]?.bytes ?? new Uint8Array()))
          .withContext(name)
          .toBe(toHex(identifyCommand()));
      }
    });

    // Section 5.1 names only PROCHBT; the driver sends it to every scale, as the old
    // driver did, first at t0 to the names whose rules ask for it, and from the first
    // notification request on to every other name (see AcaiaScale.startSequence).
    for (const [name, firstAt] of [
      [NAMES.PEARL_PROCHBT, 0],
      [NAMES.UNKNOWN, 0],
      [undefined, 0],
      [NAMES.PEARL, 150],
      [NAMES.LUNAR, 150],
      ['INFOS1A2B', 150],
      [NAMES.PYXIS2, 150],
      [NAMES.ONYX, 150],
      [NAMES.UMBRA, 150],
      [NAMES.OTHER, 150],
      [NAMES.CINCO, 150],
      [NAMES.PYXIS, 150],
    ] as const) {
      it(`sends the heartbeat to ${String(name)}, first at t0 + ${firstAt} and then every 2 s`, async () => {
        // Arrange
        expect(toHex(heartbeatCommand())).toBe('EF DD 00 02 00 02 00');
        const scale = await connected({
          name,
          characteristics: characteristicsOf(LEGACY_SERVICE),
        });
        await scale.at(100);
        await scale.send(weightFrame(0));

        // Act
        await scale.keepAliveUntil(6500);

        // Assert
        expect(
          scale.writeLog().filter(([, write]) => write === 'heartbeat'),
        ).toEqual([
          [firstAt, 'heartbeat'],
          [firstAt + 2000, 'heartbeat'],
          [firstAt + 4000, 'heartbeat'],
          [firstAt + 6000, 'heartbeat'],
        ]);
      });
    }

    describe('heartbeat order', () => {
      for (const name of [NAMES.PEARL_PROCHBT, NAMES.UNKNOWN, undefined]) {
        it(`${String(name)}: the heartbeat is the first write, before identify`, async () => {
          // Act
          const scale = await connected({ name });
          await scale.at(1000);

          // Assert
          expect(scale.writeLog().slice(0, 3)).toEqual([
            [0, 'heartbeat'],
            [0, 'identify'],
            [150, 'notification request'],
          ]);
        });
      }

      for (const name of [
        NAMES.PEARL,
        NAMES.LUNAR,
        NAMES.PYXIS2,
        NAMES.ONYX,
        NAMES.UMBRA,
        NAMES.CINCO,
        NAMES.PYXIS,
      ]) {
        it(`${name}: no heartbeat until identify and the notification request are written`, async () => {
          // Arrange
          const scale = await connected({ name });

          // Act: the first notification request is due at 150.
          await scale.at(149);
          const beforeRequest = scale.writeNames();
          await scale.at(150);

          // Assert
          expect(beforeRequest).toEqual(['identify']);
          expect(scale.writeLog()).toEqual([
            [0, 'identify'],
            [150, 'notification request'],
            [150, 'heartbeat'],
          ]);
        });

        it(`${name}: starts the heartbeat once, also while the scale is silent and identify is retried`, async () => {
          // Act
          const scale = await connected({ name });
          await scale.at(4500);

          // Assert: one 2 s heartbeat from 150, not one more per notification request.
          expect(
            scale.writeLog().filter(([, write]) => write === 'heartbeat'),
          ).toEqual([
            [150, 'heartbeat'],
            [2150, 'heartbeat'],
            [4150, 'heartbeat'],
          ]);
        });
      }
    });

    it('re-identifies every second while the scale is silent', async () => {
      // Act
      const scale = await connected({ name: NAMES.LUNAR });
      await scale.at(4500);

      // Assert
      expect(scale.writeLogWithoutHeartbeats()).toEqual([
        [0, 'identify'],
        [150, 'notification request'],
        [1000, 'identify'],
        [1150, 'notification request'],
        [2000, 'identify'],
        [2150, 'notification request'],
        [3000, 'identify'],
        [3150, 'notification request'],
        [4000, 'identify'],
        [4150, 'notification request'],
      ]);
    });

    it('re-identifies on each retry also when the wall clock runs 1 ms behind the timers', async () => {
      // Arrange: timers fire a little early against Date.now(), as on a busy device.
      const scale = await connected({ name: NAMES.LUNAR });
      jasmine.clock().mockDate(new Date(Date.now() - 1));

      // Act
      for (let retry = 0; retry < 3; retry++) {
        jasmine.clock().tick(1000);
        await drainMicrotasks();
      }

      // Assert
      expect(scale.writeNames().filter((name) => name === 'identify')).toEqual([
        'identify',
        'identify',
        'identify',
        'identify',
      ]);
    });

    it('stops re-identifying at the first frame, but still sends a notification request already due', async () => {
      // Arrange
      const scale = await connected({ name: NAMES.LUNAR });

      // Act: the first frame arrives before the first notification request.
      await scale.at(50);
      await scale.send(weightFrame(0));
      await scale.keepAliveUntil(3000);

      // Assert
      expect(scale.writeLogWithoutHeartbeats()).toEqual([
        [0, 'identify'],
        [150, 'notification request'],
      ]);
    });

    it('keeps re-identifying after a frame with a bad checksum, which is not a valid frame', async () => {
      // Act
      const scale = await connected({ name: NAMES.LUNAR });
      await scale.at(500);
      await scale.send(corrupted(weightFrame(100)));
      await scale.at(1200);

      // Assert
      expect(scale.writeLogWithoutHeartbeats()).toEqual(IDENTIFY_TWICE);
    });
  });

  describe('status request (Cinco and Pyxis)', () => {
    for (const name of [NAMES.CINCO, NAMES.PYXIS]) {
      it(`${name}: 150 ms after the first notification request when the first frame is earlier`, async () => {
        // Act
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.at(400);
        await scale.send(statusFrame(80, 2, GRAMS_UNIT));
        await scale.keepAliveUntil(1000);

        // Assert
        expect(scale.writeLogWithoutHeartbeats()).toEqual([
          [0, 'identify'],
          [150, 'notification request'],
          [300, 'status request'],
        ]);
      });

      it(`${name}: 150 ms after the first frame when it is later, and only once when the status answers it`, async () => {
        // Act
        const scale = await connected({ name });
        await scale.at(1100);
        await scale.send(weightFrame(0));
        await scale.at(1300);
        await scale.send(statusFrame(80, 2, GRAMS_UNIT));
        await scale.keepAliveUntil(6000);

        // Assert
        expect(
          scale.writeLog().filter(([, write]) => write === 'status request'),
        ).toEqual([[1250, 'status request']]);
      });

      it(`${name}: repeats the status request every 500 ms while no status comes`, async () => {
        // Act
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.keepAliveUntil(2000);

        // Assert
        expect(
          scale.writeLog().filter(([, write]) => write === 'status request'),
        ).toEqual([
          [300, 'status request'],
          [800, 'status request'],
          [1300, 'status request'],
          [1800, 'status request'],
        ]);
      });

      it(`${name}: asks for the status every 5 s from 3 s after the first frame when no status comes`, async () => {
        // Act: the first frame at t0 + 50, then frames but never a status.
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.keepAliveUntil(19_000);

        // Assert: from 3 s after the first frame on, the weights are read without a
        // status, and the scale is asked for one every 5 s, from the 500 ms tick that
        // found the 3 s over (t0 + 3300).
        expect(
          scale.writeLog().filter(([, write]) => write === 'status request'),
        ).toEqual([
          [300, 'status request'],
          [800, 'status request'],
          [1300, 'status request'],
          [1800, 'status request'],
          [2300, 'status request'],
          [2800, 'status request'],
          [8300, 'status request'],
          [13_300, 'status request'],
          [18_300, 'status request'],
        ]);
      });

      it(`${name}: stops the 5 s status requests at the first status`, async () => {
        // Arrange: no status until after the first slow request.
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.keepAliveUntil(8400);

        // Act
        await scale.send(statusFrame(80, 2, GRAMS_UNIT));
        await scale.keepAliveUntil(20_000);

        // Assert
        expect(
          scale
            .writeLog()
            .filter(([at, write]) => write === 'status request' && at > 3000),
        ).toEqual([[8300, 'status request']]);
      });

      it(`${name}: stops the 5 s status requests when the scale disconnects`, async () => {
        // Arrange
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.keepAliveUntil(8400);

        // Act
        await scale.scale.disconnect();
        await scale.at(20_000);

        // Assert
        expect(
          scale
            .writeLog()
            .filter(([at, write]) => write === 'status request' && at > 3000),
        ).toEqual([[8300, 'status request']]);
      });

      it(`${name}: goes on asking for the status after a status too short to hold the unit`, async () => {
        // Arrange
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.at(400);

        // Act
        await scale.send(shortStatusFrame(80));
        await scale.keepAliveUntil(2000);

        // Assert
        expect(
          scale.writeLog().filter(([, write]) => write === 'status request'),
        ).toEqual([
          [300, 'status request'],
          [800, 'status request'],
          [1300, 'status request'],
          [1800, 'status request'],
        ]);
      });

      it(`${name}: writes no status request when a status came before the first one was due`, async () => {
        // Act: the scale's first frame, at t0 + 100, is a status.
        const scale = await connected({ name });
        await scale.at(100);
        await scale.send(statusFrame(80, 2, GRAMS_UNIT));
        await scale.keepAliveUntil(4000);

        // Assert
        expect(scale.writeNames()).not.toContain('status request');
      });

      it(`${name}: stops repeating the status request after the first status`, async () => {
        // Arrange
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.at(900);

        // Act
        await scale.send(statusFrame(80, 2, GRAMS_UNIT));
        await scale.keepAliveUntil(4000);

        // Assert
        expect(
          scale.writeLog().filter(([, write]) => write === 'status request'),
        ).toEqual([
          [300, 'status request'],
          [800, 'status request'],
        ]);
      });

      it(`${name}: stops repeating the status request when the scale disconnects`, async () => {
        // Arrange
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.at(900);

        // Act
        await scale.scale.disconnect();
        await scale.at(4000);

        // Assert
        expect(
          scale.writeLog().filter(([, write]) => write === 'status request'),
        ).toEqual([
          [300, 'status request'],
          [800, 'status request'],
        ]);
      });
    }

    for (const name of [
      NAMES.PYXIS2,
      NAMES.LUNAR,
      NAMES.PEARL,
      NAMES.ONYX,
      NAMES.UMBRA,
      NAMES.UNKNOWN,
    ]) {
      it(`is not sent to ${name}`, async () => {
        // Act
        const scale = await connected({ name });
        await scale.at(50);
        await scale.send(weightFrame(0));
        await scale.keepAliveUntil(2000);

        // Assert
        expect(scale.writeNames()).not.toContain('status request');
      });
    }
  });

  describe('commands before the first frame', () => {
    it('queues tare and timer commands and sends them, in order, when the first frame arrives', async () => {
      // Arrange
      const scale = await connected({ name: NAMES.LUNAR });
      await scale.at(10);
      scale.scale.tare();
      await scale.at(20);
      scale.scale.startTimer();
      await scale.at(1099);
      const beforeFrame = scale.writeNames();

      // Act
      await scale.at(1100);
      await scale.send(weightFrame(0));

      // Assert
      expect(beforeFrame).not.toContain('tare');
      expect(beforeFrame.some((name) => name.startsWith('timer'))).toBe(false);
      expect(scale.writeLog().filter(([at]) => at === 1100)).toEqual([
        [1100, 'tare'],
        [1100, 'timer start #0'],
      ]);
    });

    it('holds commands after a first frame that came before the notification request, until that request is written', async () => {
      // Arrange
      const scale = await connected({ name: NAMES.LUNAR });
      await scale.at(50);
      await scale.send(weightFrame(0));

      // Act
      await scale.at(60);
      scale.scale.tare();
      scale.scale.startTimer();
      await scale.at(149);
      const beforeRequest = scale.writeNames();
      await scale.at(150);

      // Assert
      expect(beforeRequest).toEqual(['identify']);
      expect(scale.writeLogWithoutHeartbeats()).toEqual([
        [0, 'identify'],
        [150, 'notification request'],
        [150, 'tare'],
        [150, 'timer start #0'],
      ]);
    });

    it('writes a tare at once after the first frame', async () => {
      // Arrange
      const scale = await connected({ name: NAMES.LUNAR });
      await scale.at(100);
      await scale.send(weightFrame(0));
      await scale.at(400);

      // Act
      scale.scale.tare();
      await scale.at(400);

      // Assert
      expect(scale.writeLog()).toContain([400, 'tare']);
    });

    it('ignores connect() on a scale that is already connected', async () => {
      // Arrange
      const scale = await connected({
        name: NAMES.PYXIS2,
        platform: 'android',
      });

      // Act
      void scale.scale.connect(() => undefined);
      await advance(0);
      await scale.at(500);

      // Assert
      expect(scale.ble.calls.map((call) => call.method).slice(0, 2)).toEqual([
        'requestMtu',
        'startNotification',
      ]);
      expect(
        scale.ble.calls.filter((call) =>
          ['requestMtu', 'startNotification'].includes(call.method),
        ).length,
      ).toBe(2);
      expect(scale.writeLogWithoutHeartbeats()).toEqual([
        [0, 'identify'],
        [150, 'notification request'],
      ]);
    });

    it('counts as connected from connect on, before the first frame', async () => {
      // Act
      const scale = await connected({ name: NAMES.LUNAR });

      // Assert
      expect(scale.scale.isConnected()).toBe(true);
    });
  });
});
