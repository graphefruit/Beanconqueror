/**
 * The silent-scale rule of the Acaia driver (spec section 4): no valid frame for 5 s,
 * counted from t0 until the first frame, is a stall. Checked every 250 ms, so a stall is
 * reported at most 250 ms late; a check that runs more than 3 s after the previous one
 * (the app was in the background) is skipped, and the link then gets about 1 s more, plus
 * any time the checks are held up until its next frame.
 * A stall, disconnect() and disconnectTriggered() clear every timer and the queue.
 */
import {
  advance,
  discardPendingTimers,
  drainMicrotasks,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { Logger } from '../../common/logger';
import { AcaiaScale } from '../acaia';
import {
  AcaiaHarness,
  characteristicsOf,
  corrupted,
  DEVICE_ID,
  LEGACY_SERVICE,
  NAMES,
  weightFrame,
} from './acaia-test-kit';

/** How often the driver checks for a stall. */
const CHECK_MS = 250;
/** No valid frame for this long is a stall. */
const TIMEOUT_MS = 5000;
/** How long a link gets after a skipped late check before it counts as stalled. */
const LATE_CHECK_GRACE_MS = 1000;

describe('AcaiaScale silent scale', () => {
  let h: AcaiaHarness;

  beforeEach(() => installFakeClock());

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  async function connected(name: string = NAMES.LUNAR): Promise<AcaiaHarness> {
    h = new AcaiaHarness({
      name,
      characteristics: characteristicsOf(LEGACY_SERVICE),
    });
    return h.connect();
  }

  /** Fails when a timer is still pending, then puts a fresh fake clock back. */
  function expectNoPendingTimer(): void {
    expect(() => uninstallFakeClock()).not.toThrow();
    installFakeClock();
  }

  it('reports a stall 5 s after t0 when the scale never answers, and only once', async () => {
    // Arrange
    const scale = await connected();

    // Act & Assert
    await scale.at(4999);
    expect(scale.stalls).withContext('before 5 s').toBe(0);
    await scale.at(5250);
    expect(scale.stalls).withContext('by 5.25 s').toBe(1);
    await scale.at(20_000);
    expect(scale.stalls).withContext('later').toBe(1);
  });

  it('reports a stall 5 s after the last valid frame', async () => {
    // Arrange
    const scale = await connected();
    await scale.keepAliveUntil(1500);

    // Act & Assert
    await scale.at(1500 + 4999);
    expect(scale.stalls).withContext('before 5 s').toBe(0);
    await scale.at(1500 + 5250);
    expect(scale.stalls).withContext('by 5.25 s').toBe(1);
  });

  it('tells the stall handler whether the connection had sent a valid frame', async () => {
    // Arrange
    const silent = await connected();
    const silentStalls: boolean[] = [];
    silent.scale.setStallHandler((receivedData) =>
      silentStalls.push(receivedData),
    );

    // Act
    await silent.at(5250);

    // Assert
    expect(silentStalls).withContext('never a valid frame').toEqual([false]);

    // Arrange
    silent.dispose();
    discardPendingTimers();
    const talking = await connected();
    const talkingStalls: boolean[] = [];
    talking.scale.setStallHandler((receivedData) =>
      talkingStalls.push(receivedData),
    );
    await talking.keepAliveUntil(1000);

    // Act
    await talking.at(1000 + 5250);

    // Assert
    expect(talkingStalls)
      .withContext('valid frames, then silence')
      .toEqual([true]);
  });

  it('counts the 5 s from t0 also when the MTU answer came late', async () => {
    // Arrange: notifications start 1.5 s after connect().
    h = new AcaiaHarness({ name: NAMES.PYXIS2, platform: 'android' });
    h.ble.mtuDelayMs = 1500;
    await h.connectAndWait(1500);

    // Act & Assert
    await h.at(4999);
    expect(h.stalls).withContext('before t0 + 5 s').toBe(0);
    await h.at(5250);
    expect(h.stalls).withContext('by t0 + 5.25 s').toBe(1);
  });

  it('counts the first check from t0, not from when the scale was built', async () => {
    // Arrange: built long before it is connected.
    const logs: string[] = [];
    const subscription = Logger.attachOnLog().subscribe((entry) =>
      logs.push(entry.log),
    );
    h = new AcaiaHarness({ name: NAMES.LUNAR, platform: 'ios' });
    const scale = new AcaiaScale(
      DEVICE_ID,
      characteristicsOf(LEGACY_SERVICE),
      NAMES.LUNAR,
    );
    await advance(10_000);

    // Act
    void scale.connect(() => undefined);
    await advance(CHECK_MS);
    subscription.unsubscribe();
    scale.disconnectTriggered();

    // Assert
    expect(logs.filter((log) => log.includes('Late connection check'))).toEqual(
      [],
    );
  });

  it('reports nothing while valid frames keep coming', async () => {
    // Act
    const scale = await connected();
    await scale.keepAliveUntil(20_000, 900);

    // Assert
    expect(scale.stalls).toBe(0);
  });

  it('does not count frames with a bad checksum', async () => {
    // Arrange
    const scale = await connected();

    // Act
    for (let at = 500; at <= 6000; at += 500) {
      await scale.at(at);
      await scale.send(corrupted(weightFrame(100)));
    }

    // Assert
    expect(scale.stalls).toBe(1);
  });

  it('stops every write and timer at a stall', async () => {
    // Arrange: a PROCHBT scale, with its 2 s heartbeat.
    const scale = await connected(NAMES.PEARL_PROCHBT);
    await scale.at(6000);
    expect(scale.stalls).toBe(1);
    const written = scale.ble.writes.length;

    // Act
    await scale.at(20_000);

    // Assert
    expect(scale.ble.writes.length).toBe(written);
    expectNoPendingTimer();
  });

  it('drops the queued commands at a stall', async () => {
    // Arrange
    const scale = await connected();
    await scale.at(100);
    scale.scale.tare();
    scale.scale.startTimer();
    await scale.at(6000);
    expect(scale.stalls).toBe(1);

    // Act: a frame arrives after all.
    await scale.sendIfListening(weightFrame(0));
    await scale.at(7000);

    // Assert
    expect(scale.writeNames()).not.toContain('tare');
    expect(scale.timerWrites()).toEqual([]);
  });

  for (const how of ['disconnect', 'disconnectTriggered'] as const) {
    describe(`after ${how}()`, () => {
      async function endConnection(scale: AcaiaHarness): Promise<void> {
        if (how === 'disconnect') {
          await scale.scale.disconnect();
        } else {
          scale.scale.disconnectTriggered();
        }
      }

      it('writes nothing more, reports no stall and leaves no timer', async () => {
        // Arrange
        const scale = await connected(NAMES.PEARL_PROCHBT);
        await scale.at(300);
        const written = scale.ble.writes.length;

        // Act
        await endConnection(scale);
        await scale.at(20_000);

        // Assert
        expect(scale.ble.writes.length).toBe(written);
        expect(scale.stalls).toBe(0);
        expectNoPendingTimer();
      });

      it('drops the queued commands', async () => {
        // Arrange
        const scale = await connected();
        await scale.at(100);
        scale.scale.tare();
        scale.scale.startTimer();

        // Act
        await endConnection(scale);
        await scale.sendIfListening(weightFrame(0));
        await scale.at(2000);

        // Assert
        expect(scale.writeNames()).not.toContain('tare');
        expect(scale.timerWrites()).toEqual([]);
      });
    });
  }

  describe('a late check, after the app was in the background', () => {
    /**
     * Frames until t0 + 3 s, then the wall clock jumps 20 s while no timer runs, as when
     * the app was in the background. Only jasmine's own tick is used from here on: the
     * pending timers' due times no longer match the jumped clock.
     */
    async function backgrounded(): Promise<AcaiaHarness> {
      const scale = await connected();
      await scale.keepAliveUntil(3000);
      jasmine.clock().mockDate(new Date(Date.now() + 20_000));
      return scale;
    }

    async function tick(ms: number): Promise<void> {
      jasmine.clock().tick(ms);
      await drainMicrotasks();
    }

    it('is skipped, so the notifications queued meanwhile arrive first', async () => {
      // Arrange
      const scale = await backgrounded();

      // Act: the first check runs late; then a frame arrives; then the next check.
      await tick(CHECK_MS);
      scale.ble.notify(weightFrame(0));
      await tick(0);
      await tick(CHECK_MS);

      // Assert
      expect(scale.stalls).toBe(0);
    });

    /**
     * One frame at t0 + 1 s and checks up to t0 + 3.25 s; then the wall clock jumps so that
     * the next check runs `gap` ms after the previous one, 5 s or more after the frame.
     */
    async function nextCheckAfter(gap: number): Promise<AcaiaHarness> {
      const scale = await connected();
      await scale.at(1000);
      await scale.send(weightFrame(0));
      await scale.at(3250);
      jasmine.clock().mockDate(new Date(Date.now() + gap - CHECK_MS));
      await tick(CHECK_MS);
      return scale;
    }

    it('runs a check exactly 3 s after the previous one', async () => {
      // Act
      const scale = await nextCheckAfter(3000);

      // Assert
      expect(scale.stalls).toBe(1);
    });

    it('skips a check 3001 ms after the previous one', async () => {
      // Act
      const scale = await nextCheckAfter(3001);

      // Assert
      expect(scale.stalls).toBe(0);
    });

    it('does not drop a healthy link whose frames resume within 1 s of the skipped check', async () => {
      // Arrange
      const scale = await backgrounded();

      // Act: the late check, no frame for 0.75 s, then frames again every 500 ms.
      await tick(CHECK_MS);
      await tick(LATE_CHECK_GRACE_MS - CHECK_MS);
      for (let elapsed = 0; elapsed < 2 * TIMEOUT_MS; elapsed += 500) {
        scale.ble.notify(weightFrame(0));
        await tick(500);
      }

      // Assert
      expect(scale.stalls).toBe(0);
    });

    it('reports the stall about 1 s after the skipped check when no frame came', async () => {
      // Arrange
      const scale = await backgrounded();

      // Act
      await tick(CHECK_MS);
      await tick(LATE_CHECK_GRACE_MS - CHECK_MS);
      expect(scale.stalls).withContext('0.75 s after the late check').toBe(0);
      await tick(CHECK_MS);

      // Assert
      expect(scale.stalls).toBe(1);
    });

    it('does not drop a healthy link when the check after the skipped one is held up', async () => {
      // Arrange
      const scale = await backgrounded();
      await tick(CHECK_MS);

      // Act: right after the resume the JS thread is busy for 1.2 s, so the next check
      // runs 1.45 s after the skipped one, before the notification queued meanwhile.
      jasmine.clock().mockDate(new Date(Date.now() + 1200));
      await tick(CHECK_MS);
      scale.ble.notify(weightFrame(0));
      await tick(0);

      // Assert
      expect(scale.stalls).toBe(0);
    });

    it('reports a dead link 1 s after the skipped check, plus the time its checks were held up', async () => {
      // Arrange
      const scale = await backgrounded();
      await tick(CHECK_MS);

      // Act: the next check is held up 1.2 s; then no frame comes.
      jasmine.clock().mockDate(new Date(Date.now() + 1200));
      await tick(CHECK_MS);
      await tick(LATE_CHECK_GRACE_MS - 2 * CHECK_MS);
      expect(scale.stalls)
        .withContext('0.75 s of checks after the skipped one')
        .toBe(0);
      await tick(CHECK_MS);

      // Assert
      expect(scale.stalls).toBe(1);
    });

    it('measures a link from its frame again once one came after the skipped check', async () => {
      // Arrange: the late check, then a frame 0.5 s later.
      const scale = await backgrounded();
      await tick(CHECK_MS);
      await tick(2 * CHECK_MS);
      scale.ble.notify(weightFrame(0));
      await tick(0);
      await tick(13 * CHECK_MS);

      // Act: silence; the next check is held up 1.75 s, and runs 5.25 s after the frame.
      jasmine.clock().mockDate(new Date(Date.now() + 1750));
      await tick(CHECK_MS);

      // Assert
      expect(scale.stalls).toBe(1);
    });

    it('counts the grace from t0 when a late check comes before any frame', async () => {
      // Arrange: no frame; checks until t0 + 500.
      const scale = await connected();
      await scale.at(500);

      // Act: the next check runs 3.25 s later, at t0 + 3.75 s, and is skipped.
      jasmine.clock().mockDate(new Date(Date.now() + 3000));
      await tick(CHECK_MS);
      await tick(4 * CHECK_MS);
      expect(scale.stalls).withContext('t0 + 4.75 s').toBe(0);
      await tick(CHECK_MS);

      // Assert: 5 s after t0, as the 1 s of grace ends earlier.
      expect(scale.stalls).toBe(1);
    });

    it('keeps the window of a frame that came after the background began', async () => {
      // Arrange: a frame at t0 + 3 s, then the clock jumps only 3.5 s, so the late check
      // runs 3.75 s after that frame, with 1.25 s of its window left.
      const scale = await connected();
      await scale.keepAliveUntil(3000);
      jasmine.clock().mockDate(new Date(Date.now() + 3500));

      // Act
      await tick(CHECK_MS);
      await tick(TIMEOUT_MS - 3750 - CHECK_MS);
      expect(scale.stalls)
        .withContext('5 s minus 250 ms after the frame')
        .toBe(0);
      await tick(CHECK_MS);

      // Assert: the grace does not shorten that window, nor lengthen it.
      expect(scale.stalls).toBe(1);
    });
  });
});
