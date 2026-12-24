import { signal } from '@angular/core';

import { BREW_FORM } from '../../brew-session/brew-modes';
import type {
  BrewAction,
  BrewEvent,
  BrewPlan,
  BrewReading,
  Shot,
} from '../../brew-session/brew-session';
import { FlowSeriesBuffer } from '../../components/brews/graph/flow-series-buffer';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { advance, pendingTimers, useFakeClock } from '../fake-clock';
import { PlayedSession } from '../played-brew/played-session';

const ESPRESSO: BrewPlan = {
  style: PREPARATION_STYLE_TYPE.ESPRESSO,
  dose: 18,
  beverage: 0,
  wants: { bloom: true, firstDrip: true },
  oneOfTwoCups: false,
};
const POUR_OVER: BrewPlan = {
  ...ESPRESSO,
  style: PREPARATION_STYLE_TYPE.POUR_OVER,
};

describe('PlayedSession', () => {
  useFakeClock();

  let session: PlayedSession;
  let events: BrewEvent[];
  let chart: FlowSeriesBuffer;

  function open(plan: Partial<BrewPlan> & Pick<BrewPlan, 'style'>): void {
    chart = new FlowSeriesBuffer();
    session = new PlayedSession({
      mode: BREW_FORM,
      plan: () => ({ ...ESPRESSO, ...plan }),
      chart,
    });
    events = [];
    session.events$.subscribe((event) => events.push(event));
  }

  afterEach(() => session.dispose());

  const now = () => session.readings.latest();
  const kinds = () => events.map(({ kind }) => kind);
  /** A device never has a decimal more than its display. */
  const tenths = (grams: number) => Math.round(grams * 10) / 10;
  const shot = () => {
    const state = session.state();
    return state.phase === 'done' ? state.shot : undefined;
  };

  it('has values before the start that count for no brew yet', async () => {
    open(ESPRESSO);
    const changes: BrewReading[] = [];
    session.readings.changes$.subscribe((reading) => changes.push(reading));

    await advance(1000);

    expect(changes.length).toBe(10);
    expect(now()).toEqual(
      jasmine.objectContaining({ seconds: 0, weight: 0, pressure: 0 }),
    );
    expect(now().counted).toBeUndefined();
    expect(session.hasData()).toBeFalse();
    expect([...session.offers()].sort()).toEqual([
      'reset',
      'start',
      'tare',
      'zeroPressure',
    ]);
  });

  describe('with an espresso', () => {
    it('plays its weight and its pressure, and finds the first drip', async () => {
      open(ESPRESSO);

      session.press('start');
      await advance(20_000);

      expect(now()).toEqual(
        jasmine.objectContaining({
          seconds: 20,
          weight: 19.8,
          counted: 19.8,
          pressure: 7.77,
        }),
      );
      expect(tenths(now().flow)).toBe(1.8);
      expect(session.measured()).toEqual({
        beverage: 19.8,
        firstDrip: { seconds: 6, milliseconds: 0 },
      });
      expect(chart.length('weight')).toBe(200);
      expect(chart.length('pressure')).toBe(200);
      expect(session.hasData()).toBeTrue();
      expect(kinds()).toEqual(['started', 'marked']);
      expect([...session.offers()].sort()).toEqual([
        'bloom',
        'finish',
        'ignoreWeight',
        'reset',
        'tare',
        'zeroPressure',
      ]);
    });

    it('changes what it offers only with something new', async () => {
      open(ESPRESSO);
      session.press('start');
      await advance(8000);
      const offers = session.offers();

      await advance(3000);
      expect(session.offers()).toBe(offers);
      session.press('bloom');

      expect(session.offers()).not.toContain('bloom');
    });

    it('ends at the weight that the plan holds', async () => {
      open({ ...ESPRESSO, beverage: 36 });
      expect(session.stopsAt()).toEqual({ grams: 36, by: 'webhook' });

      session.press('start');
      await advance(35_000);

      expect(shot()).toEqual(
        jasmine.objectContaining<Shot>({
          stoppedBy: 'weightReached',
          target: { grams: 36, by: 'webhook' },
          measured: {
            time: { seconds: 29, milliseconds: 0 },
            firstDrip: { seconds: 6, milliseconds: 0 },
            beverage: 36,
          },
        }),
      );
      expect(shot().flow.weight.length).toBe(299);
      expect(tenths(shot().averageFlow)).toBe(1.6);
      expect(kinds()).toEqual(['started', 'marked', 'stopped']);
    });

    it('keeps the last weight it has taken once the cup is lifted', async () => {
      open(ESPRESSO);
      session.press('start');
      await advance(32_000);
      const { counted } = now();
      expect(counted).toBeGreaterThan(30);

      await advance(2000);

      expect(now()).toEqual(
        jasmine.objectContaining({ weight: -180.2, counted }),
      );
    });

    it('keeps the weight it has while the scale is ignored', async () => {
      open(ESPRESSO);
      session.press('start');
      await advance(10_000);

      session.press('ignoreWeight');
      await advance(2000);
      expect(now().counted).toBe(3.4);
      expect(now().weight).toBeGreaterThan(6);

      session.press('countWeight');
      await advance(100);
      expect(now().counted).toBe(now().weight);
    });
  });

  it('plays a pour over of 250 g, which only a tap ends', async () => {
    open({ ...POUR_OVER, beverage: 36 });
    expect(session.stopsAt()).toBeNull();
    session.press('start');
    await advance(30_000);
    session.press('bloom');

    await advance(81_000);
    expect(now()).toEqual(
      jasmine.objectContaining({ seconds: 111, weight: 250, counted: 250 }),
    );
    expect(now().pressure).toBeUndefined();
    session.press('finish');

    expect(shot().stoppedBy).toBe('button');
    expect(shot().measured).toEqual({
      time: { seconds: 111, milliseconds: 0 },
      bloom: { seconds: 30, milliseconds: 0 },
      water: 250,
    });
    expect(session.sources().unused).toEqual([
      { device: 'pressureSensor', why: 'espressoOnly' },
    ]);
  });

  it('lets a tap take the first drip only where the scale does not find it', () => {
    open(ESPRESSO);
    session.press('start');
    expect(session.offers()).toContain('bloom');
    expect(session.offers()).not.toContain('firstDrip');
    session.dispose();

    open(POUR_OVER);
    session.press('start');
    expect(session.offers()).toContain('firstDrip');
    session.press('firstDrip');
    expect(session.offers()).not.toContain('firstDrip');
  });

  it('follows the plan to another method', () => {
    const style = signal(PREPARATION_STYLE_TYPE.ESPRESSO);
    session = new PlayedSession({
      mode: BREW_FORM,
      plan: () => ({ ...ESPRESSO, style: style() }),
    });
    expect(session.sources().pressure).toBe('pressureSensor');

    style.set(PREPARATION_STYLE_TYPE.POUR_OVER);

    expect(session.sources().pressure).toBeNull();
  });

  it('goes on after its end where it stood, in the same recording', async () => {
    open(ESPRESSO);
    session.press('start');
    await advance(10_000);
    session.press('finish');
    await advance(5000);
    expect(now().weight).toBe(3.4);

    session.press('resume');
    await advance(10_000);

    expect(now()).toEqual(
      jasmine.objectContaining({ seconds: 20, counted: 19.8 }),
    );
    expect(session.shotSoFar().measured.beverage).toBe(19.8);
    session.press('finish');
    expect(shot().flow.pauses).toEqual([{ start: 10, duration: 5 }]);
    expect(kinds()).toEqual([
      'started',
      'marked',
      'stopped',
      'resumed',
      'stopped',
    ]);
  });

  it('gives a shot that was thrown away back, which cannot go on', async () => {
    open(ESPRESSO);
    session.press('start');
    await advance(10_000);
    session.press('finish');
    const before = shot();

    session.press('reset');
    await advance(100);
    expect(now().weight).toBe(0);
    expect(chart.length('weight')).toBe(0);
    expect(session.hasData()).toBeFalse();
    expect(before.flow.weight.length).toBe(100);

    session.load(before);

    expect(session.state()).toEqual({ phase: 'done', shot: before });
    expect(chart.length('weight')).toBe(100);
    expect(session.hasData()).toBeTrue();
    await advance(100);
    expect(now().weight).toBe(0);
    const offers: BrewAction[] = ['reset', 'tare', 'zeroPressure'];
    expect([...session.offers()].sort()).toEqual(offers);

    session.enterTime({ seconds: 12, milliseconds: 0 });

    expect([...session.offers()].sort()).toEqual(offers);
  });

  describe('while it runs', () => {
    /** What every shot has of an espresso that has run for 20 seconds. */
    const recorded = () =>
      jasmine.objectContaining<Shot>({
        measured: {
          beverage: 19.8,
          firstDrip: { seconds: 6, milliseconds: 0 },
          time: { seconds: 20, milliseconds: 0 },
        },
        suppliers: session.sources(),
        target: { grams: 36, by: 'webhook' },
      });

    beforeEach(async () => {
      open({ ...ESPRESSO, beverage: 36 });
      session.press('start');
      await advance(20_000);
    });

    it('says what is recorded so far', () => {
      const soFar = session.shotSoFar();

      expect(soFar).toEqual(recorded());
      expect(soFar.stoppedBy).toBeNull();
      expect(soFar.flow.weight.length).toBe(200);
      expect(tenths(soFar.averageFlow)).toBe(1.4);
      expect(session.state().phase).toBe('running');
    });

    it('keeps what a reset throws away, its curve as well', async () => {
      session.press('reset');
      const [last] = events.slice(-1);
      const thrownAway = last.kind === 'reset' ? last.shot : undefined;
      expect(thrownAway).toEqual(recorded());
      expect(thrownAway.stoppedBy).toBe('button');
      expect(thrownAway.endedAt - thrownAway.beganAt).toBe(20_000);
      await advance(100);
      expect(chart.length('weight')).toBe(0);

      session.load(thrownAway);

      expect(chart.length('weight')).toBe(200);
      expect(session.hasData()).toBeTrue();
      expect(session.state()).toEqual({ phase: 'done', shot: thrownAway });
    });

    it('ends for a save with all that is recorded, and can go on after it', async () => {
      const saved = session.endForSaving();

      expect(saved).toEqual(recorded());
      expect(saved.stoppedBy).toBe('saving');
      expect(saved.flow.weight.length).toBe(200);
      expect(tenths(saved.averageFlow)).toBe(1.4);
      expect(events.at(-1)).toEqual({ kind: 'stopped', shot: saved });

      await advance(5000);
      session.press('resume');
      expect(session.shotSoFar().flow.pauses).toEqual([
        { start: 20, duration: 5 },
      ]);
    });
  });

  it('has no amount where it ends before the scale has given one', async () => {
    open(ESPRESSO);
    session.press('start');
    await advance(500);

    session.press('finish');

    expect(shot().measured).toEqual({ time: { seconds: 0, milliseconds: 0 } });
  });

  it('counts the brew after a reset from 0 g again', async () => {
    open(ESPRESSO);
    session.press('start');
    await advance(10_000);
    session.press('reset');

    session.press('start');
    await advance(20_000);

    expect(now()).toEqual(
      jasmine.objectContaining({ seconds: 20, weight: 19.8, counted: 19.8 }),
    );
  });

  it('refuses a start as long as a time stands there, as its devices count from 0', () => {
    open(ESPRESSO);
    session.enterTime({ seconds: 240, milliseconds: 0 });

    session.press('start');
    expect(session.state().phase).toBe('before');
    session.press('reset');
    session.press('start');

    expect(session.state().phase).toBe('running');
    expect(events).toEqual([
      { kind: 'startRefused', why: 'lockedByDevice' },
      { kind: 'reset' },
      { kind: 'started', by: 'button' },
    ]);
  });

  it('does nothing of what it does not offer', async () => {
    open(ESPRESSO);

    session.press('finish');
    session.press('resume');
    await advance(100);

    expect(session.state().phase).toBe('before');
    expect(events).toEqual([]);
  });

  it('answers a press out of an event once all of it is told', () => {
    open(ESPRESSO);
    const order: string[] = [];
    session.events$.subscribe(({ kind }) => {
      if (kind === 'started') {
        session.press('reset');
      }
    });
    session.events$.subscribe(({ kind }) => order.push(kind));

    session.press('start');

    expect(order).toEqual(['started', 'reset']);
    expect(session.state().phase).toBe('before');
    expect(session.clock.status().running).toBeFalse();
  });

  it('tares the scale and says so', async () => {
    open(ESPRESSO);
    session.press('start');
    await advance(20_000);
    session.press('finish');
    events = [];

    session.press('tare');
    await advance(100);

    expect(now().weight).toBe(0);
    expect(events).toEqual([{ kind: 'tared', by: 'app' }]);
  });

  it('sends nothing any more once its screen is gone', async () => {
    open(ESPRESSO);
    session.press('start');
    await advance(1000);

    session.dispose();

    expect(pendingTimers()).toEqual([]);
  });
});
