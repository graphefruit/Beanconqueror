import { Subject } from 'rxjs';

import { Passes } from '../passes';

/**
 * The order in which a brew is done and told of. What a brew does in it is in the specs of
 * whole brews; here each step only notes that it was its turn.
 */
describe('A pass of a brew', () => {
  let passes: Passes;
  /** What has happened, in turn. */
  let happened: string[];

  beforeEach(() => {
    passes = new Passes();
    happened = [];
  });

  const does = (what: string) => happened.push(what);
  const tells = (what: string) => passes.tell(() => does(`told: ${what}`));

  describe('is told of', () => {
    it('once it is done, in the order in which things have happened', () => {
      const amount = passes.run(() => {
        tells('the first drip');
        does('the weight is recorded');
        tells('the stop');
        does('the scale is stopped');
        return 36;
      });

      expect(happened).toEqual([
        'the weight is recorded',
        'the scale is stopped',
        'told: the first drip',
        'told: the stop',
      ]);
      expect(amount).toBe(36);
    });

    it('at its outermost end, however deep one thing sets off the next', () => {
      const stop = () =>
        passes.run(() => {
          does('the brew stops');
          tells('the stop');
        });
      const tick = () =>
        passes.run(() => {
          stop();
          does('the second is over');
        });

      passes.run(() => {
        tick();
        does('the reading is shown');
      });

      expect(happened).toEqual([
        'the brew stops',
        'the second is over',
        'the reading is shown',
        'told: the stop',
      ]);
    });

    it('at once where nothing else goes on', () => {
      tells('a silent scale');

      expect(happened).toEqual(['told: a silent scale']);
    });

    it('in its middle where that must not wait for the devices, but not before what has happened by then', () => {
      passes.run(() => {
        tells('the reset');
        does('the scale is held');
        passes.tellNow(() => does('told: the start'));
        does('the machine is started');
        tells('the first tick');
      });

      expect(happened).toEqual([
        'the scale is held',
        'told: the reset',
        'told: the start',
        'the machine is started',
        'told: the first tick',
      ]);
    });

    it('all the same when something in it fails, and so is the next one', () => {
      const failing = () =>
        passes.run(() => {
          tells('the stop');
          throw new Error('no answer');
        });

      expect(failing).toThrowError('no answer');
      expect(happened).toEqual(['told: the stop']);

      passes.run(() => tells('the reset'));
      expect(happened).toEqual(['told: the stop', 'told: the reset']);
    });
  });

  describe('that somebody listens to', () => {
    let events: Subject<string>;
    const happens = (event: string) => passes.tell(() => events.next(event));
    /** Does it when the event is told, before the next one who listens hears of that. */
    const at = (event: string, answer: () => void) =>
      events.subscribe((told) => {
        if (told === event) {
          answer();
        }
      });

    beforeEach(() => (events = new Subject()));

    it('is through before what they ask for then is done, which is told of by itself', () => {
      at('started', () => passes.next(reset));
      events.subscribe((event) => does(`told: ${event}`));
      const reset = () => {
        does('the brew is reset');
        happens('reset');
        does('the machine is stopped');
      };

      passes.run(() => {
        does('the brew begins');
        passes.tellNow(() => events.next('started'));
        does('the machine is started');
        happens('marked');
      });

      expect(happened).toEqual([
        'the brew begins',
        'told: started',
        'the machine is started',
        'told: marked',
        'the brew is reset',
        'the machine is stopped',
        'told: reset',
      ]);
    });

    it('is told to all of them before what comes in with it', () => {
      // As a scale that answers a tare at once.
      at('stopped', () =>
        passes.run(() => {
          does('a weight is recorded');
          happens('tared');
        }),
      );
      events.subscribe((event) => does(`told: ${event}`));

      passes.run(() => {
        happens('stopped');
        happens('marked');
      });

      expect(happened).toEqual([
        'a weight is recorded',
        'told: stopped',
        'told: marked',
        'told: tared',
      ]);
    });

    it('is told to the end before what comes in with the start of it', () => {
      at('started', () =>
        passes.run(() => {
          does('a weight is recorded');
          happens('tared');
        }),
      );
      events.subscribe((event) => does(`told: ${event}`));

      passes.run(() => {
        passes.tellNow(() => events.next('started'));
        does('the machine is started');
      });

      expect(happened).toEqual([
        'a weight is recorded',
        'told: started',
        'the machine is started',
        'told: tared',
      ]);
    });

    it('is followed by all that they ask for, one after the other, also where one of that fails', () => {
      at('stopped', () => {
        passes.next(() => {
          does('the first');
          passes.next(() => does('what the first one asks for'));
          throw new Error('no answer');
        });
        passes.next(() => does('the second'));
      });

      expect(() => passes.run(() => happens('stopped'))).toThrowError(
        'no answer',
      );
      expect(happened).toEqual([
        'the first',
        'the second',
        'what the first one asks for',
      ]);
    });
  });

  it('is what somebody asks for while nothing goes on', () => {
    passes.next(() => {
      tells('the start');
      does('the machine is started');
    });

    expect(happened).toEqual(['the machine is started', 'told: the start']);
  });

  it('is told of no more once the brew is left, and what waits is not done', () => {
    passes.run(() => {
      tells('the stop');
      passes.next(() => does('the reset'));
      passes.end();
      tells('the start');
      passes.tellNow(() => does('told: the start'));
      passes.next(() => does('the start'));
    });
    passes.run(() => tells('a reading'));

    expect(happened).toEqual([]);
  });

  it('leaves the rest untold where a listener leaves the brew', () => {
    passes.run(() => {
      passes.tell(() => passes.end());
      tells('the stop');
    });

    expect(happened).toEqual([]);
  });
});
