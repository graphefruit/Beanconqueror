/**
 * Timer commands of the Acaia driver (spec section 5.5): the per-connection counter, at
 * least 250 ms between timer commands (queued; a start still waiting is dropped by a
 * stop or reset after it), reset before start on Onyx and Pyxis2 when the timer is
 * stopped, at most once per start, and no timer commands to scales without a timer.
 */
import {
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import {
  AcaiaHarness,
  eventFrame,
  NAMES,
  timerItem,
  timerMessage,
  weightFrame,
} from './acaia-test-kit';

describe('AcaiaScale timer commands', () => {
  let h: AcaiaHarness;

  beforeEach(() => installFakeClock());

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  /**
   * A connected scale that sent its first frame at t0 + 50. Commands go out from t0 + 150
   * on, once the notification request was written.
   */
  async function live(name: string): Promise<AcaiaHarness> {
    h = new AcaiaHarness({ name });
    await h.connect();
    await h.at(50);
    await h.send(weightFrame(0));
    return h;
  }

  const names = (scale: AcaiaHarness) =>
    scale.timerWrites().map(([, write]) => write);

  describe('elapsed time', () => {
    it('counts from startTimer(), 200 ms ahead for the transit to the scale', async () => {
      // Arrange
      const scale = await live(NAMES.LUNAR);

      // Act
      scale.scale.startTimer();
      await scale.at(scale.now + 1000);

      // Assert
      expect(scale.scale.getElapsedTime()).toBe(1200);
    });
  });

  describe('counter', () => {
    it('starts at 0 and goes up by one for each timer command', async () => {
      // Arrange
      const scale = await live(NAMES.LUNAR);

      // Act
      await scale.at(200);
      scale.scale.startTimer();
      await scale.at(1000);
      scale.scale.stopTimer();
      await scale.at(2000);
      scale.scale.resetTimer();
      await scale.at(2500);

      // Assert
      expect(scale.timerWrites()).toEqual([
        [200, 'timer start #0'],
        [1000, 'timer stop #1'],
        [2000, 'timer reset #2'],
      ]);
    });

    it('wraps to 0 after 255, without dropping a command', async () => {
      // Arrange
      const scale = await live(NAMES.LUNAR);
      await scale.at(100);

      // Act
      for (let i = 0; i < 257; i++) {
        scale.scale.resetTimer();
      }
      await scale.keepAliveUntil(70_000);

      // Assert
      const counters = scale
        .timerWrites()
        .map(([, write]) => Number(write.split('#')[1]));
      expect(counters.length).toBe(257);
      expect(counters.slice(0, 3)).toEqual([0, 1, 2]);
      expect(counters.slice(254)).toEqual([254, 255, 0]);
    });

    it('starts again at 0 on a new connection', async () => {
      // Arrange
      let scale = await live(NAMES.LUNAR);
      scale.scale.startTimer();
      await scale.at(500);
      scale.dispose();
      discardPendingTimers();

      // Act
      scale = await live(NAMES.LUNAR);
      scale.scale.startTimer();
      await scale.at(500);

      // Assert
      expect(names(scale)).toEqual(['timer start #0']);
    });
  });

  describe('spacing', () => {
    it('keeps at least 250 ms between timer commands, queued in order, none dropped', async () => {
      // Arrange
      const scale = await live(NAMES.LUNAR);
      await scale.at(200);

      // Act
      scale.scale.startTimer();
      scale.scale.stopTimer();
      scale.scale.resetTimer();
      scale.scale.startTimer();
      await scale.at(1500);

      // Assert
      const writes = scale.timerWrites();
      expect(writes.map(([, write]) => write)).toEqual([
        'timer start #0',
        'timer stop #1',
        'timer reset #2',
        'timer start #3',
      ]);
      expect(writes[0][0]).toBe(200);
      for (let i = 1; i < writes.length; i++) {
        expect(writes[i][0] - writes[i - 1][0])
          .withContext(`gap before ${writes[i][1]}`)
          .toBeGreaterThanOrEqual(250);
      }
    });

    it('holds a timer command issued 100 ms after the previous one', async () => {
      // Arrange
      const scale = await live(NAMES.LUNAR);
      await scale.at(200);
      scale.scale.startTimer();

      // Act
      await scale.at(300);
      scale.scale.stopTimer();
      await scale.at(1000);

      // Assert
      const writes = scale.timerWrites();
      expect(writes.map(([, write]) => write)).toEqual([
        'timer start #0',
        'timer stop #1',
      ]);
      expect(writes[0]?.[0]).toBe(200);
      expect(writes[1]?.[0]).toBeGreaterThanOrEqual(450);
    });

    it('drops a start still waiting in the queue when a stop or reset comes after it', async () => {
      // Arrange
      const scale = await live(NAMES.LUNAR);
      await scale.at(200);
      scale.scale.startTimer();

      // Act: within the 250 ms after the first start.
      scale.scale.stopTimer();
      scale.scale.startTimer();
      scale.scale.resetTimer();
      await scale.at(1500);

      // Assert
      expect(names(scale)).toEqual([
        'timer start #0',
        'timer stop #1',
        'timer reset #2',
      ]);
    });
  });

  describe('reset before start', () => {
    for (const name of [NAMES.PYXIS2, NAMES.ONYX]) {
      it(`${name}: after stopTimer(), a start writes reset, then start 250 ms later`, async () => {
        // Arrange
        const scale = await live(name);
        await scale.at(200);
        scale.scale.stopTimer();

        // Act
        await scale.at(1000);
        scale.scale.startTimer();
        await scale.at(2000);

        // Assert
        expect(scale.timerWrites()).toEqual([
          [200, 'timer stop #0'],
          [1000, 'timer reset #1'],
          [1250, 'timer start #2'],
        ]);
      });

      it(`${name}: stop, reset and start queued together give exactly three timer writes`, async () => {
        // Arrange
        const scale = await live(name);
        await scale.at(100);

        // Act
        scale.scale.stopTimer();
        scale.scale.resetTimer();
        scale.scale.startTimer();
        await scale.at(2000);

        // Assert
        expect(names(scale)).toEqual([
          'timer stop #0',
          'timer reset #1',
          'timer start #2',
        ]);
      });

      it(`${name}: a first start, with no state known, writes no reset`, async () => {
        // Arrange
        const scale = await live(name);
        await scale.at(100);

        // Act
        scale.scale.startTimer();
        await scale.at(1000);

        // Assert
        expect(names(scale)).toEqual(['timer start #0']);
      });
    }

    it('Pyxis2: stopped by a 0D 00 02 timer message, a start writes reset, then start', async () => {
      // Arrange
      const scale = await live(NAMES.PYXIS2);
      await scale.at(100);
      await scale.send(timerMessage('stopped'));

      // Act
      await scale.at(500);
      scale.scale.startTimer();
      await scale.at(1500);

      // Assert
      expect(scale.timerWrites()).toEqual([
        [500, 'timer reset #0'],
        [750, 'timer start #1'],
      ]);
    });

    it('Pyxis2: reported running, a start writes no reset', async () => {
      // Arrange
      const scale = await live(NAMES.PYXIS2);
      await scale.at(100);
      await scale.send(timerMessage('running'));

      // Act
      await scale.at(500);
      scale.scale.startTimer();
      await scale.at(1500);

      // Assert
      expect(names(scale)).toEqual(['timer start #0']);
    });

    it('Pyxis2: reported stopped, then reset by the app, a start writes no second reset', async () => {
      // Arrange
      const scale = await live(NAMES.PYXIS2);
      await scale.at(100);
      await scale.send(timerMessage('stopped'));

      // Act
      scale.scale.resetTimer();
      scale.scale.startTimer();
      await scale.at(1500);

      // Assert
      expect(names(scale)).toEqual(['timer reset #0', 'timer start #1']);
    });

    it('Onyx: stopped by a timer item with state byte 2, a start writes reset, then start', async () => {
      // Arrange
      const scale = await live(NAMES.ONYX);
      await scale.at(100);
      await scale.send(eventFrame(timerItem(0, 5, 3, 2)));

      // Act
      await scale.at(500);
      scale.scale.startTimer();
      await scale.at(1500);

      // Assert
      expect(scale.timerWrites()).toEqual([
        [500, 'timer reset #0'],
        [750, 'timer start #1'],
      ]);
    });

    it('Onyx: still reporting stopped after the reset, writes the start anyway, and the stop after it', async () => {
      // Arrange: the scale keeps sending a stopped timer item, whatever it is sent.
      const scale = await live(NAMES.ONYX);
      const stopped = eventFrame(timerItem(0, 5, 3, 2));
      await scale.at(100);
      await scale.send(stopped);
      await scale.at(500);

      // Act
      scale.scale.startTimer();
      for (let at = 600; at <= 3500; at += 100) {
        await scale.at(at);
        await scale.send(stopped);
      }
      scale.scale.stopTimer();
      for (let at = 3600; at <= 6000; at += 100) {
        await scale.at(at);
        await scale.send(stopped);
      }

      // Assert
      expect(scale.timerWrites()).toEqual([
        [500, 'timer reset #0'],
        [750, 'timer start #1'],
        [3500, 'timer stop #2'],
      ]);
    });

    it('Onyx: a stop while the start waits for its reset drops the start; a later start resets again', async () => {
      // Arrange
      const scale = await live(NAMES.ONYX);
      const stopped = eventFrame(timerItem(0, 5, 3, 2));
      await scale.at(100);
      await scale.send(stopped);
      await scale.at(500);
      scale.scale.startTimer();

      // Act
      await scale.at(600);
      await scale.send(stopped);
      scale.scale.stopTimer();
      await scale.at(1000);
      await scale.send(stopped);
      scale.scale.startTimer();
      await scale.at(1100);
      await scale.send(stopped);
      await scale.at(2000);

      // Assert
      expect(scale.timerWrites()).toEqual([
        [500, 'timer reset #0'],
        [750, 'timer stop #1'],
        [1000, 'timer reset #2'],
        [1250, 'timer start #3'],
      ]);
    });

    for (const name of [NAMES.PYXIS2, NAMES.ONYX]) {
      it(`${name}: resets before the start of every pause and resume, not only the first`, async () => {
        // Arrange: a first pause and resume.
        const scale = await live(name);
        await scale.at(200);
        scale.scale.stopTimer();
        await scale.at(1000);
        scale.scale.startTimer();

        // Act: a second pause and resume.
        await scale.at(2000);
        scale.scale.stopTimer();
        await scale.at(3000);
        scale.scale.startTimer();
        await scale.at(4000);

        // Assert: the second start gets its own reset, as the first did.
        expect(scale.timerWrites()).toEqual([
          [200, 'timer stop #0'],
          [1000, 'timer reset #1'],
          [1250, 'timer start #2'],
          [2000, 'timer stop #3'],
          [3000, 'timer reset #4'],
          [3250, 'timer start #5'],
        ]);
      });
    }

    it('decides when the start is written, not when it is queued', async () => {
      // Arrange: both commands are queued before the first frame, when nothing is known.
      h = new AcaiaHarness({ name: NAMES.PYXIS2 });
      await h.connect();
      await h.at(100);
      h.scale.stopTimer();
      h.scale.startTimer();

      // Act
      await h.at(500);
      await h.send(weightFrame(0));
      await h.at(2000);

      // Assert
      expect(names(h)).toEqual([
        'timer stop #0',
        'timer reset #1',
        'timer start #2',
      ]);
    });

    for (const name of [NAMES.LUNAR, NAMES.PEARL, NAMES.CINCO]) {
      it(`${name}: a start after a stop writes no reset`, async () => {
        // Arrange
        const scale = await live(name);
        await scale.at(100);
        scale.scale.stopTimer();

        // Act
        await scale.at(1000);
        scale.scale.startTimer();
        await scale.at(2000);

        // Assert
        expect(names(scale)).toEqual(['timer stop #0', 'timer start #1']);
      });
    }
  });

  describe('scales without a timer', () => {
    for (const name of [NAMES.UMBRA, NAMES.OTHER]) {
      it(`${name}: writes no timer command, but still tares`, async () => {
        // Arrange
        const scale = await live(name);
        await scale.at(200);

        // Act
        scale.scale.startTimer();
        scale.scale.stopTimer();
        scale.scale.resetTimer();
        scale.scale.startTimer();
        scale.scale.tare();
        await scale.keepAliveUntil(3000);

        // Assert
        expect(scale.timerWrites()).toEqual([]);
        expect(scale.writeLog()).toContain([200, 'tare']);
      });

      it(`${name}: runs no timer of its own when asked to start or stop one`, async () => {
        // Arrange
        const scale = await live(name);
        await scale.at(200);

        // Act
        const started = scale.scale.startTimer();
        await scale.at(1200);
        const stopped = scale.scale.stopTimer();

        // Assert
        expect([started, stopped]).toEqual([false, false]);
        expect(scale.scale.getElapsedTime()).toBe(0);
      });
    }
  });
});
