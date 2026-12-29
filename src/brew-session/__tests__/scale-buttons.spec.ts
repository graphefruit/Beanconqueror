import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { BrewEvent } from '../brew-session';
import { SayingScale } from './linked-scale';
import { SessionByHand } from './session-by-hand';

const { RESET, START, STOP } = SCALE_TIMER_COMMAND;

/** The whole brews are in scale-buttons*. */
describe('A button of the scale in a brew session', () => {
  let hand: SessionByHand;
  let scale: SayingScale;
  let told: BrewEvent['kind'][];

  useFakeClock();

  beforeEach(() => open());

  afterEach(() => hand.run.dispose());

  function open(options: ConstructorParameters<typeof SessionByHand>[0] = {}) {
    hand?.run.dispose();
    hand = new SessionByHand(options);
    scale = new SayingScale();
    hand.connect(scale);
    told = [];
    hand.run.events$.subscribe(({ kind }) => told.push(kind));
  }

  const press = async (command: SCALE_TIMER_COMMAND | null) => {
    scale.pressButton(command);
    await advance();
  };

  it('starts, stops and goes on with the brew, also where one button does all', async () => {
    await press(START);
    await press(STOP);
    await press(null);
    await press(null);

    expect(told).toEqual(['started', 'stopped', 'resumed', 'stopped']);
  });

  it('that sets its timer back only asks: nobody has said yes by then', async () => {
    await press(START);
    await press(RESET);

    expect(told).toEqual(['started', 'resetAtScale']);
    expect(hand.run.state().phase).toBe('running');
  });

  it('starts and stops nothing in a form that does not show the time', async () => {
    open({ showsTime: () => false });
    for (const command of [START, STOP, RESET, null]) {
      await press(command);
    }

    expect(told).toEqual(['resetAtScale']);
  });

  it('that starts it says in the log if that fails', async () => {
    spyOn(hand.run.parts.clock, 'start').and.throwError('broken');
    await press(START);

    expect(hand.happened).toContain('Brew - Start from the scale failed');
  });

  it('does nothing any more once the session has ended', async () => {
    hand.run.dispose();

    expect(scale.timerEvent.observed).toBeFalse();
    expect(scale.tareEvent.observed).toBeFalse();
    await press(START);
    expect(told).toEqual([]);
  });
});
