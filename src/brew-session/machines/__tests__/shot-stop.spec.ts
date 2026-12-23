import type { MachineStopResult } from '../brew-machine';
import { ShotStop } from '../shot-stop';

describe('ShotStop', () => {
  let stop: ShotStop;
  let send: jasmine.Spy<() => Promise<MachineStopResult>>;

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

  it('goes out again after one that failed, but not after one that got through', async () => {
    send.and.returnValues(
      Promise.resolve('failed'),
      Promise.resolve('failed'),
      Promise.resolve('sent'),
    );
    expect(await stop.ask(send)).toBe('failed');
    expect(stop.asked).withContext('although it failed').toBeTrue();
    expect(await stop.ask(send)).toBe('failed');
    expect(await stop.ask(send)).toBe('sent');
    expect(await stop.ask(send)).toBe('sent');
    expect(send).toHaveBeenCalledTimes(3);
  });
});
