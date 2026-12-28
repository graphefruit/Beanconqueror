import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { BrewEvent, Shot } from '../brew-session';
import { RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

/** Bloom time and first drip of a brew. What the form makes of them is in the specs of whole brews. */
describe('A time that is taken while a brew session runs', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  let told: BrewEvent[];

  useFakeClock();

  beforeEach(async () => {
    hand = new SessionByHand();
    hand.choose({ wants: { bloom: true, firstDrip: true } });
    scale = new RecordedScale();
    hand.connect(scale);
    told = [];
    await hand.run.start('button');
    hand.run.events$.subscribe((event) => told.push(event));
  });

  afterEach(() => hand.run.dispose());

  const drip = async (ms: number, grams: number) => {
    await advance(ms);
    scale.put({ brew: grams });
    scale.report();
  };
  const at = (seconds: number) => ({ seconds, milliseconds: 0 });

  it('is measured at once, and no other value comes sooner by that', async () => {
    await drip(2000, 10);
    scale.put({ brew: 10.4 });
    scale.report();
    const { beverage } = hand.run.measured();

    hand.run.press('bloom');

    expect(hand.run.measured().bloom).toEqual(at(2));
    expect(hand.run.measured().beverage).toBe(beverage);
    expect(told.at(-1)).toEqual({
      kind: 'marked',
      mark: 'bloom',
      at: at(2),
      by: 'user',
    });
  });

  it('is taken once by the scale', async () => {
    await drip(3000, 1);
    await drip(1000, 2);
    expect(hand.run.measured().firstDrip).toEqual(at(3));
    expect(told.filter(({ kind }) => kind === 'marked').length).toBe(1);
  });

  it('is found anew by the scale once somebody has taken the first drip back', async () => {
    await drip(3000, 1);
    hand.run.clearFirstDrip();
    expect(hand.run.measured().firstDrip).toBeUndefined();
    await drip(2000, 2);
    expect(hand.run.measured().firstDrip).toEqual(at(5));
  });

  /** A filter brew runs in place of the espresso. */
  const brewFilter = async () => {
    const wants = { bloom: false, firstDrip: true };
    void hand.run.reset();
    scale.put({ brew: 0 });
    await advance(2000);
    hand.choose({ style: PREPARATION_STYLE_TYPE.POUR_OVER, wants });
    await hand.run.start('button');
    return wants;
  };

  it('is offered for a tap in a filter brew, also once an espresso is chosen, as the scale looks for none', async () => {
    const wants = await brewFilter();
    hand.choose({ wants });
    await drip(3000, 1);
    expect(hand.run.offers().has('firstDrip')).toBeTrue();

    hand.run.press('firstDrip');
    expect(hand.run.measured().firstDrip).toEqual(at(3));
  });

  it('is found by the scale in an espresso, also once a filter method is chosen', async () => {
    hand.choose({
      style: PREPARATION_STYLE_TYPE.POUR_OVER,
      wants: { bloom: false, firstDrip: true },
    });
    expect(hand.run.offers().has('firstDrip')).toBeFalse();
    await drip(3000, 1);
    expect(hand.run.measured().firstDrip).toEqual(at(3));
  });

  it('stays taken where only a tap takes it, and is not offered again', async () => {
    await brewFilter();
    await advance(3000);
    hand.run.press('firstDrip');
    hand.run.clearFirstDrip();
    expect(hand.run.measured().firstDrip).toEqual(at(3));
    expect(hand.run.offers().has('firstDrip')).toBeFalse();
  });

  it('is in the shot, goes with its reset and is back once that shot is', async () => {
    await advance(2000);
    hand.run.press('bloom');
    await drip(3000, 1);
    hand.run.stop('button');
    const shot: Shot = hand.run.shotSoFar();
    expect(shot.measured).toEqual(
      jasmine.objectContaining({ bloom: at(2), firstDrip: at(5) }),
    );

    void hand.run.reset();
    expect(hand.run.measured()).toEqual({});
    hand.run.load(shot);
    expect(hand.run.measured()).toEqual(
      jasmine.objectContaining({ bloom: at(2), firstDrip: at(5) }),
    );
  });

  it('stands before the pause that begins in its second, where the clock counts no milliseconds', async () => {
    const pauseAfter = async (mark: boolean) => {
      void hand.run.reset();
      await advance(1000);
      await hand.run.start('button');
      await advance(2000);
      if (mark) {
        hand.run.press('bloom');
      }
      hand.run.stop('button');
      hand.run.resume('button');
      return hand.run.parts.recorder.flow.pauses.at(-1).start;
    };

    expect(await pauseAfter(false)).toBeLessThan(2);
    expect(await pauseAfter(true)).toBe(2);
  });
});
