import { advance, useFakeClock } from '../../../test-utils/fake-clock';
import type { MachineStopResult } from '../brew-machine';
import { ShotStop } from '../shot-stop';

describe('ShotStop', () => {
  let stop: ShotStop;
  let send: jasmine.Spy<() => Promise<MachineStopResult>>;

  useFakeClock();

  beforeEach(() => {
    stop = new ShotStop();
    send = jasmine.createSpy<() => Promise<MachineStopResult>>('send');
  });

  it('is asked for from the first call on, before anything has come of it', () => {
    send.and.returnValue(new Promise(() => undefined));
    expect(stop.asked).toBeFalse();
    void stop.ask(send);
    expect(stop.asked).toBeTrue();
  });

  it('goes out once, and whoever asks hears what becomes of it', async () => {
    let answer: (result: MachineStopResult) => void;
    send.and.returnValue(new Promise((resolve) => (answer = resolve)));
    const first = stop.ask(send);
    const second = stop.ask(send);
    answer('sent');
    expect(await Promise.all([first, second, stop.ask(send)])).toEqual([
      'sent',
      'sent',
      'sent',
    ]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  for (const result of ['failed', 'notConnected', 'connectionLost'] as const) {
    it(`goes out again after "${result}", as the machine may brew on`, async () => {
      send.and.returnValues(
        Promise.resolve(result),
        Promise.resolve(result),
        Promise.resolve('sent'),
      );
      expect(await stop.ask(send)).toBe(result);
      expect(stop.asked).withContext('although it failed').toBeTrue();
      expect(await stop.ask(send)).toBe(result);
      expect(await stop.ask(send)).toBe('sent');
      expect(await stop.ask(send)).toBe('sent');
      expect(send).toHaveBeenCalledTimes(3);
    });
  }

  for (const result of [
    'confirmed',
    'sent',
    'notRunning',
    'aborted',
  ] as const) {
    it(`does not go out again after "${result}"`, async () => {
      send.and.resolveTo(result);
      expect(await stop.ask(send)).toBe(result);
      expect(await stop.ask(send)).toBe(result);
      expect(send).toHaveBeenCalledTimes(1);
    });
  }

  describe('that somebody insists on', () => {
    /** Tells what became of each one that went out, in turn. */
    let answers: ((result: MachineStopResult) => void)[];

    beforeEach(() => {
      answers = [];
      send.and.callFake(() => new Promise((resolve) => answers.push(resolve)));
    });
    const answer = async (result: MachineStopResult) => {
      answers.shift()(result);
      await advance();
    };

    it('goes out at once where none is under way, also after one that failed', async () => {
      const first = stop.insist(send);
      expect(stop.asked).toBeTrue();
      await answer('failed');
      expect(await first).toBe('failed');
      const second = stop.insist(send);
      await answer('sent');
      expect(await second).toBe('sent');
      expect(send).toHaveBeenCalledTimes(2);
    });

    it('goes out once more when the one under way fails, once for all who insist', async () => {
      const first = stop.ask(send);
      const insisted = [stop.insist(send), stop.insist(send)];
      await answer('failed');
      expect(await first).toBe('failed');
      expect(send).toHaveBeenCalledTimes(2);
      await answer('sent');
      expect(await Promise.all(insisted)).toEqual(['sent', 'sent']);
      expect(send).toHaveBeenCalledTimes(2);
    });

    it('goes out no second time when the one under way gets through', async () => {
      void stop.ask(send);
      const insisted = stop.insist(send);
      await answer('sent');
      expect(await insisted).toBe('sent');
      expect(await stop.insist(send)).toBe('sent');
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('goes out no second time once the next one has taken its place', async () => {
      void stop.ask(send);
      const insisted = stop.insist(send);
      const next = stop.next();
      expect(next.asked).toBeFalse();
      await answer('failed');
      expect(await insisted).toBe('failed');
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('goes out no second time when the first fails ten seconds later or more', async () => {
      void stop.ask(send);
      const insisted = stop.insist(send);
      await advance(10_000);
      await answer('failed');
      expect(await insisted).toBe('failed');
      expect(send).toHaveBeenCalledTimes(1);
    });
  });
});
