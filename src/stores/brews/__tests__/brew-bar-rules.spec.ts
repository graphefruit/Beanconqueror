import { BREW_BAR_CASES } from '../../../test-utils/brew-bar-cases';
import {
  barOf,
  brewBarButtons,
  brewBarClock,
  BrewBarInput,
  brewBarPhase,
  savesInHead,
  sessionActionOf,
} from '../brew-bar-rules';

const NEW_BREW: BrewBarInput = {
  started: false,
  canResume: false,
  running: false,
  hasTime: false,
  listening: false,
  awaitsShot: false,
  scale: false,
  canTare: false,
  waitsForScale: false,
  ignoreOffered: false,
  bloom: false,
  drip: false,
  rating: false,
  importOffered: false,
  imported: false,
};

const SCALE = { scale: true, canTare: true } as const;
const RUNNING = { started: true, running: true, hasTime: true } as const;
const DONE = {
  started: true,
  canResume: true,
  running: false,
  hasTime: true,
} as const;

describe('brew bar rules', () => {
  describe('brewBarPhase', () => {
    it('is before the start, waiting for scale or machine, running and done', () => {
      expect(brewBarPhase(NEW_BREW)).toBe('before');
      expect(brewBarPhase({ ...NEW_BREW, listening: true })).toBe('waiting');
      expect(brewBarPhase({ ...NEW_BREW, ...RUNNING, awaitsShot: true })).toBe(
        'waiting',
      );
      expect(brewBarPhase({ ...NEW_BREW, ...RUNNING })).toBe('running');
      expect(brewBarPhase({ ...NEW_BREW, ...DONE })).toBe('done');
    });
  });

  describe('savesInHead', () => {
    const states: readonly [
      name: string,
      input: Partial<BrewBarInput>,
      saves: boolean,
    ][] = [
      ['before the brew', {}, true],
      [
        'in the wait for the scale, while the timer stands',
        { ...SCALE, waitsForScale: true, listening: true },
        true,
      ],
      [
        'in the wait for the machine, through which the timer runs',
        { ...RUNNING, waitsForMachine: 'Meticulous', awaitsShot: true },
        false,
      ],
      ['in the brew', RUNNING, false],
      ['after it, as the bar saves then', DONE, false],
      ['after an import, as the bar saves then', { imported: true }, false],
    ];
    for (const [name, input, saves] of states) {
      it(`is ${saves} ${name}`, () => {
        expect(savesInHead(brewBarButtons({ ...NEW_BREW, ...input }))).toBe(
          saves,
        );
      });
    }

    it('is true until the form is there', () => {
      expect(savesInHead(undefined)).toBeTrue();
    });
  });

  describe('brewBarButtons before the start', () => {
    it('offers only "Start" without a device', () => {
      expect(brewBarButtons(NEW_BREW)).toEqual({
        phase: 'before',
        side: [],
        main: 'start',
      });
    });

    it('offers "Tare" beside "Start" with a scale that tares', () => {
      expect(brewBarButtons({ ...NEW_BREW, ...SCALE }).side).toEqual(['tare']);
      expect(
        brewBarButtons({ ...NEW_BREW, scale: true, canTare: false }).side,
      ).toEqual([]);
    });

    it('waits for the scale where the first weight starts the brew', () => {
      const input = { ...NEW_BREW, ...SCALE, waitsForScale: true };
      expect(brewBarButtons(input).main).toBe('waitForScale');
      expect(brewBarButtons({ ...input, listening: true })).toEqual({
        phase: 'waiting',
        side: ['tare', 'stopWaiting'],
        main: 'startNow',
      });
    });

    it('waits for a machine by its name where the shot is started at it', () => {
      const input = { ...NEW_BREW, ...SCALE, waitsForMachine: 'Meticulous' };
      expect(brewBarButtons(input)).toEqual({
        phase: 'before',
        side: ['tare'],
        main: 'waitForMachine',
        mainLabel: { params: { machine: 'Meticulous' } },
      });
    });

    it('can stop waiting for the machine, or start the timer by hand', () => {
      const input = {
        ...NEW_BREW,
        ...SCALE,
        ...RUNNING,
        waitsForMachine: 'Meticulous',
        awaitsShot: true,
        ignoreOffered: true,
        bloom: true,
      };
      expect(brewBarButtons(input)).toEqual({
        phase: 'waiting',
        side: ['tare', 'timer'],
        main: 'stopWaiting',
      });
    });

    it('hands on what "Start" is called, and only for "Start"', () => {
      const startLabel = {
        key: 'START_PLACE',
        spokenKey: 'START_PLACE_SPOKEN',
        params: { place: 12 },
      };
      const input = { ...NEW_BREW, startLabel };
      expect(brewBarButtons(input).mainLabel).toBe(startLabel);
      for (const other of [RUNNING, { waitsForScale: true }]) {
        expect(
          brewBarButtons({ ...input, ...other }).mainLabel,
        ).toBeUndefined();
      }
    });

    it('offers to reset a time the timer holds already', () => {
      expect(brewBarButtons({ ...NEW_BREW, hasTime: true }).side).toEqual([
        'reset',
      ]);
    });
  });

  describe('brewBarButtons while the timer runs', () => {
    it('offers "Done" with the open bloom and first drip times', () => {
      expect(
        brewBarButtons({ ...NEW_BREW, ...RUNNING, bloom: true, drip: true }),
      ).toEqual({ phase: 'running', side: ['bloom', 'drip'], main: 'finish' });
    });

    it('drops a time once it is taken', () => {
      expect(
        brewBarButtons({ ...NEW_BREW, ...RUNNING, bloom: false, drip: true })
          .side,
      ).toEqual(['drip']);
    });

    it('offers tare and ignoring the weight with a scale', () => {
      expect(
        brewBarButtons({
          ...NEW_BREW,
          ...SCALE,
          ...RUNNING,
          ignoreOffered: true,
          bloom: true,
        }).side,
      ).toEqual(['tare', 'ignore', 'bloom']);
    });

    it('offers ignoring the weight only with the setting and a scale', () => {
      expect(
        brewBarButtons({ ...NEW_BREW, ...RUNNING, ignoreOffered: true }).side,
      ).toEqual([]);
      expect(
        brewBarButtons({ ...NEW_BREW, ...SCALE, ...RUNNING }).side,
      ).toEqual(['tare']);
    });
  });

  describe('brewBarButtons after "Done"', () => {
    it('saves, with tare, reset, resume and the rating beside it', () => {
      expect(
        brewBarButtons({ ...NEW_BREW, ...SCALE, ...DONE, rating: true }),
      ).toEqual({
        phase: 'done',
        side: ['tare', 'reset', 'resume', 'rate'],
        main: 'save',
      });
    });

    it('does not go on with a brew that cannot', () => {
      expect(
        brewBarButtons({ ...NEW_BREW, ...DONE, canResume: false }).side,
      ).toEqual(['reset']);
    });

    it('leaves out the rating when its field is hidden', () => {
      expect(brewBarButtons({ ...NEW_BREW, ...DONE }).side).toEqual([
        'reset',
        'resume',
      ]);
    });
  });

  describe('brewBarButtons of a machine whose shots are imported', () => {
    it('imports as the main button, starting the timer beside it', () => {
      expect(brewBarButtons({ ...NEW_BREW, importOffered: true })).toEqual({
        phase: 'before',
        side: ['timer'],
        main: 'import',
      });
      expect(
        brewBarButtons({ ...NEW_BREW, ...SCALE, importOffered: true }).side,
      ).toEqual(['tare', 'timer']);
    });

    it('waits for the scale beside the import where the first weight starts the brew', () => {
      const input = {
        ...NEW_BREW,
        ...SCALE,
        importOffered: true,
        waitsForScale: true,
        hasTime: true,
      };
      expect(brewBarButtons(input)).toEqual({
        phase: 'before',
        side: ['tare', 'waitForScale', 'reset'],
        main: 'import',
      });
      expect(brewBarButtons({ ...input, listening: true }).main).toBe(
        'startNow',
      );
    });

    it('times by hand as usual once the timer was started', () => {
      expect(
        brewBarButtons({ ...NEW_BREW, ...RUNNING, importOffered: true }).main,
      ).toBe('finish');
    });

    it('saves an imported shot, never starting it again', () => {
      expect(
        brewBarButtons({
          ...NEW_BREW,
          hasTime: true,
          imported: true,
          importOffered: true,
          rating: true,
        }),
      ).toEqual({ phase: 'done', side: ['rate'], main: 'save' });
      expect(
        brewBarButtons({ ...NEW_BREW, hasTime: true, imported: true }).side,
      ).toEqual([]);
    });
  });

  describe('barOf', () => {
    for (const { name, state, offers, facts, bar } of BREW_BAR_CASES) {
      it(name, () => {
        expect(barOf(state, new Set(offers), facts)).toEqual(bar);
      });
    }

    it('has no button in this table to press that the session does not offer', () => {
      for (const { name, state, offers, facts } of BREW_BAR_CASES) {
        const bar = barOf(state, new Set(offers), facts);
        const { main, held, blocked = [], times = {} } = bar;
        const asked = [
          ...bar.side.filter(
            (key) => !blocked.includes(key) && !(key in times),
          ),
          ...(held ? [] : [main]),
        ].map(sessionActionOf);
        expect(asked.filter((action) => action && !offers.includes(action)))
          .withContext(name)
          .toEqual([]);
      }
    });
  });

  describe('sessionActionOf', () => {
    it('tells what the session is asked for, by its name for it', () => {
      expect(sessionActionOf('drip')).toBe('firstDrip');
      expect(sessionActionOf('timer')).toBe('start');
      expect(sessionActionOf('finish')).toBe('finish');
    });

    it('knows none for what the form does itself', () => {
      expect(sessionActionOf('save')).toBeUndefined();
      expect(sessionActionOf('import')).toBeUndefined();
    });
  });

  describe('brewBarClock', () => {
    it('shows whole seconds with minutes and, from an hour on, hours', () => {
      expect(brewBarClock(0)).toBe('0:00');
      expect(brewBarClock(24.9)).toBe('0:24');
      expect(brewBarClock(725)).toBe('12:05');
      expect(brewBarClock(3723)).toBe('1:02:03');
    });

    it('shows 0:00 for no time', () => {
      expect(brewBarClock(undefined)).toBe('0:00');
      expect(brewBarClock(-3)).toBe('0:00');
    });
  });
});
