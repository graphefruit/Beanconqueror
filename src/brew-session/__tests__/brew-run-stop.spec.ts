import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { BrewEvent } from '../brew-session';
import type { FormerForm } from '../former-form';
import { RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

/**
 * How a brew stops: what counts, and who hears of it when. What its devices are told and what is
 * in its shot is in the specs of whole brews.
 */
describe('A brew session that stops its brew', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  /** What happens, in turn, with the time that the brew has by then. */
  let happened: string[];
  let told: BrewEvent[];

  useFakeClock();

  beforeEach(() => open());

  afterEach(() => hand.run.dispose());

  function open(settings: Partial<ISettings> = {}): void {
    hand?.run.dispose();
    [happened, told] = [[], []];
    hand = new SessionByHand({
      settings,
      clockChanged: () => note('the form takes the time'),
    });
    scale = new RecordedScale();
    hand.connect(scale);
    spyOn(scale, 'setTimer').and.callFake((command) => {
      note(`the scale gets ${command}`);
      return Promise.resolve();
    });
    hand.run.follow({
      stops: () => note('the form says that it is over'),
    } as FormerForm);
    hand.run.events$.subscribe((event) => {
      told.push(event);
      note(event.kind);
    });
  }

  function note(what: string): void {
    const { seconds, milliseconds } = hand.run.clock.now();
    happened.push(`${what}, ${seconds}.${milliseconds} s`);
  }

  /** It runs for that long. */
  async function brew(ms: number): Promise<void> {
    hand.run.progress.begins('button');
    hand.run.parts.readingPath.recordScale();
    hand.run.clock.start();
    await advance(ms);
    happened.length = 0;
  }

  const stops = () =>
    told
      .filter((event) => event.kind === 'stopped')
      .map(({ shot }) => shot.stoppedBy);

  it('stops it once, for what has ended it first, however often its end is reported', async () => {
    await brew(2000);

    hand.run.stop('button');
    // The machine reports its end after the tap, and goes on doing so.
    hand.run.stop('machineEnded');
    hand.run.stop('machineEnded');

    expect(stops()).toEqual(['button']);
    expect(
      happened.filter((what) => what.includes(SCALE_TIMER_COMMAND.STOP)).length,
    ).toBe(1);
  });

  it('has the time of that very moment before anybody hears of it, and a view hears of it last', async () => {
    open({ brew_milliseconds: true });
    await brew(2345);

    hand.run.stop('button');

    expect(happened).toEqual([
      'the form says that it is over, 2.345 s',
      `the scale gets ${SCALE_TIMER_COMMAND.STOP}, 2.345 s`,
      'the form takes the time, 2.345 s',
      'stopped, 2.345 s',
    ]);
  });

  it('ends a brew that is to be saved and gives its shot, as that of one that is over', async () => {
    await brew(3000);

    const shot = hand.run.endForSaving();

    expect(shot).toEqual(
      jasmine.objectContaining({
        stoppedBy: 'saving',
        measured: { time: { seconds: 3, milliseconds: 0 } },
      }),
    );
    expect(stops()).toEqual(['saving']);
    expect(hand.run.endForSaving()).toBe(shot);
    expect(stops().length).toBe(1);
  });

  it('has nothing to save before a brew', () => {
    expect(hand.run.endForSaving()).toBeUndefined();
    expect(told).toEqual([]);
  });
});
