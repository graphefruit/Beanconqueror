/**
 * A connection that ends while it is being set up: no stall may be reported for it later,
 * and nothing more is written.
 */
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { EventType } from '../acaia';
import { AcaiaHarness, NAMES, weightFrame } from './acaia-test-kit';

describe('AcaiaScale disconnected while connecting', () => {
  let h: AcaiaHarness;

  beforeEach(() => installFakeClock());

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  for (const how of ['disconnect', 'disconnectTriggered'] as const) {
    async function endConnection(scale: AcaiaHarness): Promise<void> {
      if (how === 'disconnect') {
        await scale.scale.disconnect();
      } else {
        scale.scale.disconnectTriggered();
      }
    }

    it(`${how}() while the MTU request runs: no notifications, no writes, no stall`, async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.PYXIS2, platform: 'android' });
      h.ble.mtuDelayMs = 300;
      await h.connect();

      // Act
      await endConnection(h);
      await h.at(20_000);

      // Assert
      expect(h.ble.calls.map((call) => call.method)).toEqual(['requestMtu']);
      expect(h.stalls).toBe(0);
      expect(h.scale.isConnected()).toBe(false);
    });

    it(`${how}() after the first frame, before the stall check would fire: no stall`, async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.PYXIS2 });
      await h.connect();
      await h.at(50);
      await h.send(weightFrame(0));
      await h.at(3000);
      const written = h.ble.writes.length;

      // Act
      await endConnection(h);
      await h.sendIfListening(weightFrame(0));
      await h.at(20_000);

      // Assert
      expect(h.stalls).toBe(0);
      expect(h.ble.writes.length).toBe(written);
      expect(() => uninstallFakeClock())
        .withContext('no timer left')
        .not.toThrow();
      installFakeClock();
    });

    it(`${how}(): reports nothing for a notification that still arrives`, async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.LUNAR });
      await h.connect();
      await h.at(50);
      await h.send(weightFrame(0));
      h.events.length = 0;

      // Act
      await endConnection(h);
      await h.send(weightFrame(100));

      // Assert
      expect(h.events).toEqual([]);
    });
  }

  describe('connected again on the same instance', () => {
    async function reconnect(scale: AcaiaHarness): Promise<void> {
      scale.scale.disconnectTriggered();
      void scale.scale.connect((type: EventType) =>
        scale.events.push({ type, data: undefined, at: scale.now }),
      );
      await advance(0);
    }

    it('drops the commands queued on the connection before', async () => {
      // Arrange: tare and start asked for before the first frame.
      h = new AcaiaHarness({ name: NAMES.LUNAR });
      await h.connect();
      await h.at(100);
      h.scale.tare();
      h.scale.startTimer();

      // Act
      await reconnect(h);
      await h.send(weightFrame(0));
      await advance(1000);

      // Assert
      expect(h.writeNames()).not.toContain('tare');
      expect(h.timerWrites()).toEqual([]);
    });

    it('refuses a tare asked for while disconnected, and writes none once connected again', async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.LUNAR });
      await h.connect();
      h.scale.disconnectTriggered();

      // Act
      const accepted = h.scale.tare();
      void h.scale.connect((type: EventType) =>
        h.events.push({ type, data: undefined, at: h.now }),
      );
      await advance(0);
      await h.send(weightFrame(0));
      await advance(1000);

      // Assert
      expect(accepted).toBeFalse();
      expect(h.writeNames()).not.toContain('tare');
    });

    it('starts notifications once when the first MTU request answers after the second connect', async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.PYXIS2, platform: 'android' });
      h.ble.mtuDelayMs = 300;
      await h.connect();
      await advance(100);

      // Act
      await reconnect(h);
      await advance(1000);

      // Assert
      expect(
        h.ble.calls.filter((call) => call.method === 'startNotification')
          .length,
      ).toBe(1);
      expect(h.writeNames().filter((name) => name === 'identify')).toEqual([
        'identify',
      ]);
    });

    it('counts timer commands from 0 again', async () => {
      // Arrange
      h = new AcaiaHarness({ name: NAMES.LUNAR });
      await h.connect();
      await h.at(200);
      await h.send(weightFrame(0));
      h.scale.startTimer();

      // Act
      await reconnect(h);
      await h.send(weightFrame(0));
      h.scale.startTimer();
      await advance(200);

      // Assert
      expect(h.timerWrites().map(([, write]) => write)).toEqual([
        'timer start #0',
        'timer start #0',
      ]);
    });
  });
});
