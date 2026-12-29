import { signal, type WritableSignal } from '@angular/core';

import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { drainMicrotasks } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, BREW_FORM, type BrewMode } from '../brew-modes';
import { MachineLink } from '../machine-link';
import type {
  MachineListener,
  MachineStopResult,
} from '../machines/brew-machine';
import { SanremoBrewMachine } from '../machines/sanremo';
import type { StartCause } from '../rules/start-rules';
import { asksBrew, notedInto, type ToldOfMachine } from './told-of-machine';

const { SANREMO_YOU } = PreparationDeviceType;
const { LISTENING, PROFILE_P1_CONTROLLING } = SanremoYOUMode;

const STARTED = 'the text of a start';
const SOON = 'the text of a shot that starts soon';
const INTERRUPTED = 'PREPARATION_DEVICE.CONNECTION_INTERRUPTED';
const COULD_NOT_CONNECT =
  'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT';

/**
 * What the link makes of the reports of a machine. The cases report in the place of its
 * part; what each part reports is in its own specs, and what becomes of it in a whole brew
 * in those of whole brews.
 */
describe('What a machine reports', () => {
  /** What the brew hears of it. */
  let told: ToldOfMachine;
  /** The part tells it. */
  let machine: MachineListener;
  let selectedMode: WritableSignal<SanremoYOUMode>;
  /** That of the form, until a test makes it that of the barista mode. */
  let mode: BrewMode;
  let awaitsShot: boolean;
  let records: boolean;
  let answerStop: (result: MachineStopResult) => void;
  let seconds: number;
  let logged: string[];
  let link: MachineLink;

  beforeEach(() => {
    told = [];
    selectedMode = signal(PROFILE_P1_CONTROLLING);
    mode = { ...BREW_FORM };
    awaitsShot = false;
    records = false;
    seconds = 0;
    logged = [];
    const part = SanremoBrewMachine.prototype;
    spyOn(part, 'start').and.resolveTo();
    spyOn(part, 'stop').and.returnValue(
      new Promise((resolve) => (answerStop = resolve)),
    );
    spyOn(part, 'listen').and.callFake((listener) => {
      machine = listener;
      return () => undefined;
    });
    link = new MachineLink(
      asksBrew({
        connection: () => ({
          type: SANREMO_YOU,
          connected: true,
          driver: {} as PreparationDevice,
          lag: () => 1,
        }),
        choice: () => ({
          type: SANREMO_YOU,
          params: { selectedMode: selectedMode() } as ISanremoYOUParams,
        }),
        mode,
        awaitsShot: () => awaitsShot,
        records: () => records,
        time: () => `${seconds}`,
        log: (line) => logged.push(line),
      }),
      notedInto(told),
    );
  });

  /** A start of the brew, as whoever runs it goes about it. */
  function begin(cause: StartCause): void {
    records = true;
    awaitsShot = link.prepareStart(cause) === 'awaited';
    link.begin();
    if (mode.shots === 'series') {
      link.listenBetweenShots();
    }
  }

  /** What the brew hears of a report, or of whatever else is done. */
  function heard(does: () => void): ToldOfMachine {
    told.length = 0;
    does();
    return [...told];
  }

  const shot = (profile?: string) => () =>
    machine.shotStarted({ profile }, STARTED);

  describe('of the first shot', () => {
    const begins: readonly [name: string, start: () => void][] = [
      ['that the app has started', () => begin('button')],
      [
        'that it waits for',
        () => {
          selectedMode.set(LISTENING);
          begin('button');
        },
      ],
      [
        'of the barista mode',
        () => {
          Object.assign(mode, BARISTA_SERIES);
          begin('machine');
        },
      ],
    ];
    for (const [name, start] of begins) {
      it(`begins the times of a brew ${name}, and says so before`, () => {
        start();

        expect(heard(shot('Turbo'))).toEqual([
          ['shotStarted', true],
          ['notice', STARTED, 'toast'],
          ['shotBegins', false],
          ['profile', 'Turbo'],
        ]);
      });
    }

    const joins: typeof begins = [
      ['with the button of the scale', () => begin('scaleButton')],
      [
        'in the wait for the machine',
        () => {
          selectedMode.set(LISTENING);
          begin('button');
          awaitsShot = false;
        },
      ],
    ];
    for (const [name, start] of joins) {
      it(`joins a brew that somebody has begun by hand ${name}`, () => {
        start();

        expect(heard(shot('Turbo'))).toEqual([
          ['shotStarted', true],
          ['notice', STARTED, 'toast'],
          ['profile', 'Turbo'],
        ]);
      });
    }

    it('says that it was to come where the machine has told so, and ends the message about that', () => {
      begin('button');
      expect(heard(() => machine.awaitsShot(SOON))).toEqual([['busy', SOON]]);

      expect(heard(shot())).toEqual([
        ['shotStarted', true],
        ['busy', undefined],
        ['notice', STARTED, 'toast'],
        ['shotBegins', true],
      ]);
    });

    it('needs no such message in the wait for it, nor where there is nothing to say', () => {
      begin('button');
      expect(heard(() => machine.awaitsShot())).toEqual([]);

      selectedMode.set(LISTENING);
      begin('button');
      expect(heard(() => machine.awaitsShot(SOON))).toEqual([]);
      expect(heard(shot())).toContain(['shotBegins', true]);
    });
  });

  describe('of another shot in the same brew', () => {
    it('goes into its graph without a word', () => {
      begin('button');
      shot('Turbo')();

      expect(heard(shot('Bloom'))).toEqual([['shotStarted', false]]);
    });

    it('begins no time of a brew that goes on', () => {
      begin('button');
      shot('Turbo')();
      link.leave();
      link.resume();

      expect(heard(shot('Bloom'))).toEqual([['shotStarted', false]]);
    });

    it('is another brew after the next start, with the name of its own shot', () => {
      begin('button');
      shot('Turbo')();
      link.leave();
      begin('button');

      expect(heard(shot('Bloom'))).toEqual([
        ['shotStarted', true],
        ['notice', STARTED, 'toast'],
        ['shotBegins', false],
        ['profile', 'Bloom'],
      ]);
    });
  });

  describe('of the end of a shot', () => {
    const ends = () => machine.shotEnded();

    it('ends it', () => {
      begin('button');
      shot()();

      expect(heard(ends)).toEqual([['shotEnded']]);
    });

    /** "Resume" soon after a stop that the machine has not answered yet. */
    const goOn = () => {
      begin('button');
      link.stopAt(36);
      link.leave();
      link.resume();
    };

    it('is no news to a brew that goes on while its stop from before is under way', () => {
      goOn();
      expect(heard(ends)).toEqual([]);

      // The next one is none of that stop.
      shot()();
      expect(heard(ends)).toEqual([['shotEnded']]);
    });

    it('is news once the machine has answered that stop', async () => {
      goOn();
      answerStop('confirmed');
      await drainMicrotasks();

      expect(heard(ends)).toEqual([['shotEnded']]);
    });
  });

  it('are handed on as they come: its values, a start that comes late, and what the user has to know', async () => {
    begin('button');
    expect(heard(() => machine.frame({ pressure: 9 }))).toEqual([
      ['frame', { pressure: 9 }],
    ]);
    expect(heard(() => machine.notice('a text'))).toEqual([
      ['notice', 'a text', 'toast'],
    ]);

    told.length = 0;
    await machine.startsLate();
    expect(told).toEqual([['startsLate']]);
  });

  it('are awaited from the moment on in which the brew listens until the first that tells what the machine measures', () => {
    expect(link.awaitsReadings()).withContext('before the brew').toBeFalse();
    begin('scaleButton');
    expect(link.awaitsReadings()).toBeTrue();
    machine.shotStarted({}, STARTED);
    expect(link.awaitsReadings()).toBeTrue();
    machine.frame({ pressure: 9 });
    expect(link.awaitsReadings()).toBeFalse();
    machine.lost();
    expect(link.awaitsReadings()).withContext('once lost').toBeFalse();

    link.leave();
    expect(link.awaitsReadings()).withContext('after the brew').toBeFalse();
    link.resume();
    expect(link.awaitsReadings()).withContext('resumed').toBeTrue();
    link.leave();
    expect(link.awaitsReadings()).toBeFalse();
  });

  describe('of its connection', () => {
    const lost = () => machine.lost();
    const unreachable = () => machine.unreachable();

    it('says once in a brew to the user that it is lost, and again after the reset', () => {
      begin('button');
      const first: ToldOfMachine = [['lost'], ['notice', INTERRUPTED, 'toast']];
      expect(heard(lost)).toEqual(first);
      expect(heard(lost)).toEqual([['lost']]);
      link.leave();
      link.resume();
      expect(heard(lost)).toEqual([['lost']]);

      link.forget();
      begin('button');
      expect(heard(lost)).toEqual(first);
    });

    it('says nothing of that between two shots, where the page shows it', () => {
      Object.assign(mode, BARISTA_SERIES);
      begin('machine');
      records = false;

      expect(heard(lost)).toEqual([['lost']]);
    });

    it('lets the brew go on without a machine that it cannot reach, and says so in a dialog', () => {
      begin('button');
      expect(heard(unreachable)).toEqual([
        ['unreachable', SANREMO_YOU],
        ['notice', COULD_NOT_CONNECT, 'dialog'],
        ['lost'],
      ]);
      expect(heard(lost)).toEqual([['lost']]);
    });

    it('lays no dialog over a brew that goes on, which had its machine', () => {
      begin('button');
      link.leave();
      link.resume();

      expect(heard(unreachable)).toEqual([
        ['lost'],
        ['notice', INTERRUPTED, 'toast'],
      ]);
    });

    const later: readonly [name: string, counts: boolean, start: () => void][] =
      [
        ['joins a brew that counts from the tap', false, () => begin('button')],
        [
          'begins a brew that still waits for it',
          true,
          () => {
            selectedMode.set(LISTENING);
            begin('button');
          },
        ],
        [
          'begins a brew whose shot was still to come',
          true,
          () => {
            begin('button');
            machine.awaitsShot();
          },
        ],
        [
          'begins each brew of the barista mode',
          true,
          () => {
            Object.assign(mode, BARISTA_SERIES);
            begin('machine');
          },
        ],
      ];
    for (const [name, counts, start] of later) {
      it(`${name} with a shot that shows only after a loss`, () => {
        start();
        machine.lost();

        const news = heard(shot());
        expect(news[0]).toEqual(['shotStarted', counts]);
        expect(news.some(([what]) => what === 'shotBegins')).toBe(counts);
      });
    }

    it('gives the brew to a machine that answers after all, but not one begun by hand', () => {
      begin('button');
      expect(heard(() => machine.reachable())).toEqual([['reachable']]);

      begin('scaleButton');
      expect(heard(() => machine.reachable())).toEqual([]);
    });
  });

  describe('of a shot that starts soon', () => {
    beforeEach(() => {
      begin('button');
      machine.awaitsShot(SOON);
    });

    const ends: Readonly<Record<string, () => void>> = {
      'the connection is lost': () => machine.lost(),
      'the brew leaves the machine': () => link.leave(),
      'the brew is left': () => link.dispose(),
    };
    for (const [name, does] of Object.entries(ends)) {
      it(`is awaited no more once ${name}, which is told once`, () => {
        const busy = () =>
          heard(does).filter(([what]) => what === 'busy' || what === 'profile');

        expect(busy()).toEqual([['busy', undefined]]);
        expect(busy()).toEqual([]);
      });
    }
  });

  describe('of what it was told', () => {
    it('stands in the note with the time of the brew, and later that it was not taken', async () => {
      begin('button');
      seconds = 2;
      machine.note('Start script', Promise.resolve());
      seconds = 31;
      machine.note('Stop script', Promise.reject(new Error('no answer')));
      expect(link.notes).toEqual(['2: Start script', '31: Stop script']);

      await drainMicrotasks();
      expect(link.notes).toEqual([
        '2: Start script',
        '31: Stop script - failed',
      ]);
      expect(logged.slice(-2)).toEqual([
        'The machine is told: Start script',
        'The machine is told: Stop script',
      ]);
    });

    it('goes with its recording: what is told of it later is in no other', async () => {
      begin('button');
      const { notes: before } = link;
      let refuse: (error: Error) => void;
      machine.note(
        'Stop script',
        new Promise((_, reject) => (refuse = reject)),
      );
      link.forget();
      begin('button');
      expect(link.notes).toEqual([]);

      refuse(new Error('no answer'));
      await drainMicrotasks();
      expect(link.notes).toEqual([]);
      expect(before).toEqual(['0: Stop script - failed']);
    });

    it('goes as well where another shot takes its place, which has its own', () => {
      begin('button');
      machine.note('Start script', Promise.resolve());

      link.takeNotes(['31: Stop script - done']);

      expect(link.notes).toEqual(['31: Stop script - done']);
    });
  });
});
