import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { ScaleType } from '../../classes/devices/types';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { ScaleLink } from '../scale-link';
import {
  answerOf,
  DELAY,
  linkScale,
  listenersOf,
  NOBODY,
  OTHER_DELAY,
  SayingScale,
} from './linked-scale';
import { SET_BACK } from './recorded-devices';

const { START, STOP, RESET } = SCALE_TIMER_COMMAND;

/** What the link tells its scale, and what a brew waits for there before it starts. */
describe('ScaleLink', () => {
  useFakeClock();

  let scale: SayingScale;
  let link: ScaleLink;
  let app: ReturnType<typeof linkScale>['app'];
  let connect: ReturnType<typeof linkScale>['connect'];

  const begin = (first: SayingScale) => {
    scale = first;
    ({ link, app, connect } = linkScale(first));
  };

  beforeEach(() => begin(new SayingScale()));

  afterEach(() => link.dispose());

  describe('sends a command', () => {
    it('at once, and waits until this scale takes the next one', async () => {
      const taring = answerOf(link.tare());
      expect(scale.commands).toEqual(['TARE']);
      await advance(DELAY - 1);
      expect(taring.given).toBeUndefined();
      await advance(1);
      expect(taring.given).toBeTrue();

      const other = new SayingScale('other');
      connect(other);
      const starting = answerOf(link.timer(START));
      expect(other.commands).toEqual([START]);
      await advance(OTHER_DELAY - 1);
      expect(starting.given).toBeUndefined();
      await advance(1);
      expect(starting.given).toBeTrue();
    });

    it('to nobody without a scale', async () => {
      connect(null);
      const all = answerOf(link.setBack());
      await advance(3 * DELAY);
      expect(all.given).toBeTrue();
      expect(link.taredWithLoad).toBeFalse();
      expect(scale.commands).toEqual([]);
    });

    it('to no other scale than that of the recording, until its release', async () => {
      app.twoScales = true;
      link.holdForRecording();
      const other = new SayingScale('other');
      connect(other);
      void link.timer(START);
      void link.timer(STOP);
      void link.timer(RESET);
      void link.tare();
      expect(other.commands).toEqual([]);
      expect(link.canTare()).toBeFalse();

      link.releaseRecording();
      expect(link.canTare()).toBeTrue();
      void link.tare();
      expect(other.commands).toEqual(['TARE']);
      await advance(OTHER_DELAY);
    });
  });

  describe('beside a machine that weighs the brew itself', () => {
    beforeEach(() => {
      app.isSource = false;
      scale.weigh(120);
    });

    it('tells the scale nothing, and waits for nothing', async () => {
      const all = answerOf(link.setBack());
      void link.timer(START);
      void link.tare();
      await advance(0);
      expect(all.given).toBeTrue();
      expect(scale.commands).toEqual([]);
      expect(link.canTare()).toBeFalse();
      expect(link.taredWithLoad).toBeFalse();
    });

    it('sets the scale back after a brew that it has weighed in the place of that', async () => {
      const all = answerOf(link.setBackAfterBrew());
      await advance(3 * DELAY);
      expect([all.given, scale.commands]).toEqual([true, SET_BACK]);
    });

    describe('leaves out to set the scale back', () => {
      beforeEach(async () => {
        const steps = { tare: true, stopTimer: false, resetTimer: true };
        link.followScale();
        void link.setBack(steps);
        expect(link.needsSetBack()).toBeFalse();
        void link.sourcesChanged();
        await advance(0);
        expect(scale.commands).toEqual([]);
        app.isSource = true;
      });

      it('and makes up for it once, as soon as the brew takes its weight from it', async () => {
        scale.weigh(0);
        expect(link.needsSetBack()).toBeTrue();
        const madeUp = answerOf(link.sourcesChanged());
        await advance(2 * DELAY);
        expect([madeUp.given, scale.commands]).toEqual([true, ['TARE', RESET]]);
        expect(link.needsSetBack()).toBeFalse();
        void link.sourcesChanged();
        expect(scale.commands.length).toBe(2);
      });

      it('and leaves to the start of the brew then to tare what lies on it', async () => {
        const madeUp = answerOf(link.sourcesChanged());
        await advance(DELAY);
        expect([madeUp.given, scale.commands]).toEqual([true, [RESET]]);
        expect([link.weight(), link.taredWithLoad]).toEqual([120, false]);
      });

      it('for good where a brew has begun since, whose reset does that', async () => {
        link.holdForRecording();
        link.releaseRecording();
        void link.sourcesChanged();
        await advance(0);
        expect(scale.commands).toEqual([]);
      });

      it('for good where another scale has come by then, which is left as it is', async () => {
        const other = new SayingScale('other');
        connect(other);
        void link.sourcesChanged();
        await advance(0);
        expect([scale.commands, other.commands]).toEqual([[], []]);
      });
    });

    it('goes on reading the scale, on which beans are weighed', () => {
      const weights: number[] = [];
      link.read({ weight: ({ actual }) => weights.push(actual) });
      scale.weigh(18.4);
      expect([weights, link.weight(), link.weighs()]).toEqual([
        [18.4],
        18.4,
        true,
      ]);
    });
  });

  it('remembers for the rest of the brew that it tared something', async () => {
    for (const nothing of [0, -3]) {
      scale.weigh(nothing);
      void link.tare();
    }
    expect(link.taredWithLoad).toBeFalse();

    scale.weigh(0.1);
    void link.tare();
    expect(link.taredWithLoad).toBeTrue();
    void link.tare();
    expect(link.taredWithLoad).toBeTrue();
    await advance(DELAY);
  });

  it('remembers no such thing of a scale that cannot be tared', async () => {
    scale.supportsTaring = false;
    scale.weigh(120);
    void link.tare();
    expect(link.taredWithLoad).toBeFalse();
    await advance(DELAY);
  });

  describe('sets a scale back', () => {
    it('with one command after the other', async () => {
      const all = answerOf(link.setBack());
      for (const sent of [1, 2, 3]) {
        expect(scale.commands).toEqual(SET_BACK.slice(0, sent));
        expect(all.given).toBeUndefined();
        await advance(DELAY);
      }
      expect(all.given).toBeTrue();
    });

    it('without a gap for what is not wanted', async () => {
      const steps = { tare: false, stopTimer: true, resetTimer: false };
      const all = answerOf(link.setBack(steps));
      await advance(DELAY);
      expect(scale.commands).toEqual([STOP]);
      expect(all.given).toBeTrue();
      void link.setBack({ tare: true, stopTimer: false, resetTimer: true });
      await advance(2 * DELAY);
      expect(scale.commands).toEqual([STOP, 'TARE', RESET]);
    });

    it('only until a recording begins, and not at all while one runs', async () => {
      const all = answerOf(link.setBack());
      link.holdForRecording();
      await advance(DELAY);
      expect(all.given).toBeTrue();
      void link.setBack();
      expect(scale.commands).toEqual(['TARE']);

      link.releaseRecording();
      void link.setBack({ tare: false, stopTimer: false, resetTimer: true });
      expect(scale.commands).toEqual(['TARE', RESET]);
      await advance(DELAY);
    });

    it('and no other one that connects meanwhile', async () => {
      const all = answerOf(link.setBack());
      const other = new SayingScale('other');
      connect(other);
      await advance(3 * OTHER_DELAY);
      expect(all.given).toBeTrue();
      expect(other.commands).toEqual([]);
    });
  });

  describe('lets a brew start at 0 g', () => {
    /** Tares a cup of 250 g; the readings count once the scale has taken the command. */
    const settle = async () => {
      scale.weigh(250);
      const settling = answerOf(link.settleAtZero());
      expect(scale.commands).toEqual(['TARE']);
      scale.weigh(0, 0, 0);
      await advance(DELAY);
      expect(settling.given).toBeUndefined();
      return settling;
    };

    it('once three readings show the tare, to a tenth of a gram', async () => {
      const settling = await settle();
      scale.weigh(250, 0.04, 0.05, -2, 3);
      await advance();
      expect(settling.given).toBeUndefined();

      scale.weigh(0);
      await advance();
      expect(settling.given).toBeTrue();
      expect(listenersOf(scale)).toEqual(NOBODY);
    });

    it('or after 21 readings that do not show it', async () => {
      const settling = await settle();
      scale.weigh(...Array<number>(20).fill(250));
      await advance();
      expect(settling.given).toBeUndefined();

      scale.weigh(250);
      await advance();
      expect(settling.given).toBeTrue();
    });

    it('or after three seconds without a reading', async () => {
      const settling = await settle();
      await advance(2999);
      expect(settling.given).toBeUndefined();
      await advance(1);
      expect(settling.given).toBeTrue();
    });

    it('or three seconds after the last one when the scale falls silent', async () => {
      const settling = await settle();
      await advance(2500);
      scale.weigh(0, 0);
      await advance(2999);
      expect(settling.given).toBeUndefined();
      await advance(1);
      expect(settling.given).toBeTrue();
    });

    it('without the word of a scale that connects while it waits', async () => {
      const settling = await settle();
      const again = new SayingScale();
      connect(again);
      await advance(1000);
      again.weigh(0, 0, 0);
      await advance(1999);
      expect(settling.given).toBeUndefined();
      await advance(1);
      expect(settling.given).toBeTrue();
    });
  });

  describe('waits until the tare shows', () => {
    const showTare = async (type: ScaleType) => {
      begin(new SayingScale('scale', { type }));
      void link.tare();
      await advance(DELAY);
      const showing = answerOf(link.untilTareShows());
      await advance();
      return showing;
    };

    it('half a second longer with a Varia AKU', async () => {
      const showing = await showTare(ScaleType.VARIA_AKU);
      await advance(DELAY + 499);
      expect(showing.given).toBeUndefined();
      await advance(1);
      expect(showing.given).toBeTrue();
    });

    it('no longer with other scales', async () => {
      expect((await showTare(ScaleType.DECENT)).given).toBeTrue();
    });
  });

  describe('waits for the first weight', () => {
    let threshold: number;
    let starts: number;
    let end: () => void;

    beforeEach(() => {
      threshold = 0.5;
      starts = 0;
      end = link.waitFor(
        () => threshold,
        () => starts++,
      );
    });

    it('and starts once with it, to a tenth of a gram', () => {
      scale.weigh(0, 0.44);
      expect(starts).toBe(0);
      scale.weigh(0.45, 10);
      expect(starts).toBe(1);
      expect(listenersOf(scale)).toEqual(NOBODY);
    });

    it('that is enough at the moment, and for none while nothing is', () => {
      for (const none of [0, undefined]) {
        threshold = none;
        scale.weigh(10);
      }
      threshold = 12;
      scale.weigh(11.9);
      expect(starts).toBe(0);
      scale.weigh(12);
      expect(starts).toBe(1);
    });

    it('which it says as long as it does', () => {
      expect(link.waits()).toBeTrue();
      scale.weigh(10);
      expect(link.waits()).toBeFalse();
    });

    it('until the wait is ended', () => {
      end();
      expect(link.waits()).toBeFalse();
      scale.weigh(10);
      expect(starts).toBe(0);
    });

    it('until the next wait begins, so that none is left which nobody can end', () => {
      const waitAgain = () =>
        link.waitFor(
          () => threshold,
          () => (starts += 10),
        );
      const endAgain = waitAgain();
      endAgain();
      scale.weigh(10);
      expect(starts).withContext('both are over').toBe(0);

      waitAgain();
      end();
      scale.weigh(10);
      expect(starts).withContext('the first one ends no other').toBe(10);
    });

    it('until the connection ends, also when the scale is back', () => {
      connect(null);
      expect(link.waits()).toBeFalse();
      const again = new SayingScale();
      connect(again);
      again.weigh(10);
      expect(starts).toBe(0);
    });

    for (const [whatEndsIt, happen] of [
      ['something else starts the brew', () => link.holdForRecording()],
      ['the brew is reset', () => link.releaseRecording()],
    ] as const) {
      it(`until ${whatEndsIt}`, () => {
        happen();
        expect(link.waits()).toBeFalse();
        scale.weigh(10);
        expect(starts).toBe(0);
      });
    }
  });

  describe('once it is disposed of', () => {
    it('answers that there is no brew any more, and sends no command', async () => {
      begin(new SayingScale('scale', { type: ScaleType.VARIA_AKU }));
      const waits = () =>
        [
          link.tare(),
          link.timer(START),
          link.setBack(),
          link.settleAtZero(),
          link.untilTareShows(),
        ].map(answerOf);
      const before = waits();
      const { length } = scale.commands;

      link.dispose();
      const after = waits();
      await advance();

      expect([...before, ...after].map(({ given }) => given)).toEqual(
        Array<boolean>(10).fill(false),
      );
      expect(scale.commands.length).toBe(length);
    });

    it('also ends the wait for a tare that it only waits to see', async () => {
      const settling = answerOf(link.settleAtZero());
      await advance(DELAY + 1000);
      expect(settling.given).toBeUndefined();
      link.dispose();
      await advance();
      expect(settling.given).toBeFalse();
    });
  });
});
