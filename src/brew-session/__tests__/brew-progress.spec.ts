import { BrewFlow } from '../../classes/brew/brewFlow';
import type { StopProgram } from '../../stores/preparations/stop-weight-rules';
import { BrewProgress } from '../brew-progress';
import type { BrewEvent, Shot } from '../brew-session';
import type { StopCause } from '../rules/machine-stop-rules';

const shotWith = (beverage: number, stoppedBy: StopCause): Shot => ({
  measured: { beverage },
  flow: new BrewFlow(),
  averageFlow: 0,
  stoppedBy,
  machineNotes: [],
});

/** Where a brew stands and what is told of it. How a pass is told of is in passes.spec. */
describe('The progress of a brew', () => {
  let progress: BrewProgress;
  /** What the brew has by now. */
  let brew: {
    ignored: boolean;
    program: StopProgram | undefined;
    beverage: number;
  };
  /** Each event with the phase that a view sees by then, and what was done in between. */
  let happened: (readonly [string, unknown?] | string)[];
  let events: BrewEvent[];

  beforeEach(() => {
    brew = { ignored: false, program: undefined, beverage: 0 };
    progress = new BrewProgress({
      ignored: () => brew.ignored,
      program: () => brew.program,
      endedShot: () => shotWith(brew.beverage, 'weightReached'),
      shot: (stoppedBy) => shotWith(brew.beverage, stoppedBy),
    });
    happened = [];
    events = [];
    progress.events$.subscribe((event) => {
      events.push(event);
      happened.push([event.kind, progress.state().phase]);
    });
  });

  it('is what the brew goes by at once, and a view only once the pass is through', () => {
    progress.pass(() => {
      progress.begins('scaleButton');
      expect(progress.phase()).toBe('running');
      expect(progress.records()).toBeTrue();
      expect(progress.state()).toEqual({ phase: 'before' });
      expect(happened).toEqual([]);
    });

    expect(progress.state()).toEqual({
      phase: 'running',
      startedBy: 'scaleButton',
      weightIgnored: false,
    });
    expect(happened).toEqual([['started', 'running']]);
  });

  it('is told of a start before the devices are, in the middle of its pass', () => {
    progress.pass(() => {
      progress.begins('button');
      progress.tellNow();
      happened.push('the machine is started');
      progress.tell({ kind: 'tared', by: 'app' });
    });

    expect(happened).toEqual([
      ['started', 'running'],
      'the machine is started',
      ['tared', 'running'],
    ]);
  });

  it('shows with each event of a pass where the brew stood by then', () => {
    progress.pass(() => {
      progress.resets();
      progress.waits('machine');
      progress.begins('machine');
      progress.stops();
    });

    expect(happened).toEqual([
      ['reset', 'before'],
      ['waiting', 'waiting'],
      ['started', 'running'],
      ['stopped', 'done'],
    ]);
  });

  describe('names with the start', () => {
    it('who has asked for it, and nothing that it has waited for', () => {
      progress.starts();
      progress.begins('pressure');

      expect(events).toEqual([{ kind: 'started', by: 'pressure' }]);
    });

    it('what the brew has waited for, also where it had to get ready after that', () => {
      progress.waits('scale');
      progress.starts();
      expect(progress.state()).toEqual({ phase: 'starting' });
      progress.begins('scaleWeight');

      expect(events).toEqual([
        { kind: 'waiting', for: 'scale' },
        { kind: 'started', by: 'scaleWeight', waitedFor: 'scale' },
      ]);
    });

    it('who has asked for it before the wait, where no machine has begun it', () => {
      progress.waits('machine', 'startNow');
      expect(progress.awaitsShot()).toBeTrue();
      progress.begins();

      expect(events.at(-1)).toEqual({
        kind: 'started',
        by: 'startNow',
        waitedFor: 'machine',
      });
    });

    it('no wait of a brew before', () => {
      progress.waits('machine');
      progress.begins('machine');
      progress.stops();
      progress.resets();
      progress.begins('button');

      expect(events.at(-1)).toEqual({ kind: 'started', by: 'button' });
    });
  });

  it('is over with all that has come in until the end of that pass', () => {
    progress.begins('button');

    progress.pass(() => {
      progress.stops();
      brew.beverage = 36.4;
    });

    const shot = shotWith(36.4, 'weightReached');
    expect(progress.state()).toEqual({ phase: 'done', shot });
    expect(events.at(-1)).toEqual({ kind: 'stopped', shot });
    const [state, stopped] = [progress.state(), events.at(-1)];
    expect((state as { shot: Shot }).shot)
      .withContext('one object, whoever asks for it')
      .toBe((stopped as { shot: Shot }).shot);
  });

  it('goes on after that, begun by whoever has begun it', () => {
    progress.begins('scaleWeight');
    progress.stops();
    progress.goesOn();

    expect(events.at(-1)).toEqual({ kind: 'resumed' });
    expect(progress.state()).toEqual({
      phase: 'running',
      startedBy: 'scaleWeight',
      weightIgnored: false,
    });
  });

  describe('is thrown away', () => {
    /** The reset, and what is empty by the time that somebody hears of it. */
    const reset = () =>
      progress.pass(() => {
        progress.resets();
        brew.beverage = 0;
      });

    it('with the very shot of a brew that is over', () => {
      progress.begins('button');
      brew.beverage = 36.4;
      progress.stops();
      const state = progress.state();

      reset();

      expect(state).toEqual(
        jasmine.objectContaining({ shot: shotWith(36.4, 'weightReached') }),
      );
      expect(events.at(-1)).toEqual({
        kind: 'reset',
        shot: shotWith(36.4, 'weightReached'),
      });
      expect(progress.state()).toEqual({ phase: 'before' });
    });

    it('with what it had also where it is stopped in the same pass', () => {
      progress.begins('button');
      brew.beverage = 36.4;

      progress.pass(() => {
        progress.stops();
        reset();
      });

      const shot = shotWith(36.4, 'weightReached');
      expect(events.slice(1)).toEqual([
        { kind: 'stopped', shot },
        { kind: 'reset', shot },
      ]);
    });

    it('with what a brew that runs has had, as if somebody had ended it', () => {
      progress.begins('button');
      brew.beverage = 12.5;

      reset();

      expect(events.at(-1)).toEqual({
        kind: 'reset',
        shot: shotWith(12.5, 'button'),
      });
    });

    it('without a shot before it has run, also out of a wait', () => {
      reset();
      progress.waits('machine');
      reset();

      expect(events).toEqual([
        { kind: 'reset' },
        { kind: 'waiting', for: 'machine' },
        { kind: 'reset' },
      ]);
    });
  });

  it('leaves a wait for the first weight without a word, but nothing that has begun by then', () => {
    progress.waits('scale');
    progress.givesUpWait();
    expect(progress.state()).toEqual({ phase: 'before' });
    expect(events).toEqual([{ kind: 'waiting', for: 'scale' }]);

    for (const goesOn of [
      () => progress.waits('machine'),
      () => progress.starts(),
      () => progress.begins('scaleWeight'),
    ]) {
      goesOn();
      const state = progress.state();
      progress.givesUpWait();
      expect(progress.state()).toBe(state);
    }
  });

  it('names what else there is to say of a brew that runs, and only of that', () => {
    brew = { ...brew, ignored: true, program: 'P2' };
    progress.changes();
    expect(progress.state()).toEqual({ phase: 'before' });

    progress.begins('machine');
    brew = { ...brew, ignored: false };
    progress.changes();

    expect(progress.state()).toEqual({
      phase: 'running',
      startedBy: 'machine',
      weightIgnored: false,
      program: 'P2',
    });
    expect(events).toEqual([{ kind: 'started', by: 'machine' }]);
  });

  it('does what a listener asks for once the pass is through', () => {
    progress.events$.subscribe(({ kind }) => {
      if (kind === 'started') {
        progress.next(() => {
          happened.push('the brew is thrown away');
          progress.resets();
        });
      }
    });

    progress.pass(() => {
      progress.begins('button');
      progress.tellNow();
      happened.push('the machine is started');
    });

    expect(happened).toEqual([
      ['started', 'running'],
      'the machine is started',
      'the brew is thrown away',
      ['reset', 'before'],
    ]);
  });

  it('is as it was opened until something begins, and getting ready is none of that', () => {
    expect(progress.isUntouched()).toBeTrue();
    progress.starts();
    expect(progress.isUntouched()).toBeTrue();

    progress.resets();
    expect(progress.isUntouched()).toBeFalse();
  });

  it('tells nobody anything any more once the brew was left', () => {
    let isTold = true;
    progress.events$.subscribe({ complete: () => (isTold = false) });

    progress.pass(() => {
      progress.begins('button');
      progress.end();
    });
    progress.resets();

    expect(happened).toEqual([]);
    expect(progress.state()).toEqual({ phase: 'before' });
    expect(isTold).toBeFalse();
  });
});
