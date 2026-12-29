import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, BREW_FORM } from '../brew-modes';
import { SayingScale } from './linked-scale';
import { SessionByHand } from './session-by-hand';

/** When a cup is tared anew is held as whole shots in barista-cup*. */
describe('The watch over the cup of a brew session', () => {
  let hand: SessionByHand;
  let scale: SayingScale;

  useFakeClock();

  afterEach(() => hand.run.dispose());

  const open = async (mode = BARISTA_SERIES) => {
    hand = new SessionByHand({ mode });
    scale = new SayingScale();
    hand.connect(scale);
    hand.run.clock.start();
    await advance(1000);
  };
  const tares = () =>
    scale.commands.filter((command) => command === 'TARE').length;

  it('tares one that was lifted, but no second time within the same second', async () => {
    await open();
    scale.weigh(-50, -50, -50);
    expect(tares()).toBe(0);
    scale.weigh(-50);
    expect(tares()).toBe(1);

    scale.weigh(-50, -50, -50, -50);
    expect(tares()).toBe(1);

    await advance(1000);
    scale.weigh(-50, -50, -50, -50);
    expect(tares()).toBe(2);
  });

  it('asks anew after a tare whether the scale stands still', async () => {
    await open();
    scale.weigh(-50, -50, -50, -50);
    await advance(1000);
    scale.weigh(-50, -50, -50);
    expect(tares()).toBe(1);
  });

  it('knows nothing of the cup before a scale has come', async () => {
    await open();
    scale.weigh(-50, -50, -50);
    hand.deviceChanges$.next({ device: 'scale', came: true });
    scale.weigh(-50);

    expect(tares()).toBe(0);
  });

  it('is there for a series alone', async () => {
    await open(BREW_FORM);
    scale.weigh(-50, -50, -50, -50);

    expect(tares()).toBe(0);
  });
});
