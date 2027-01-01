import { IGrindScale, IMillBurr } from '../../../interfaces/mill/iMill';
import { BurrUse } from '../burr-rules';
import { GrindStatRow } from '../grind-stats';
import {
  beanState,
  detailBurrs,
  preparationChips,
  RowState,
  shortened,
  statSections,
  visibleRows,
} from '../mill-detail-rules';

const CLICKS: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 40,
  rc: false,
};
const NUMBER: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 90 };

function burr(uuid: string, values: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: 10 },
    name: uuid,
    archived: false,
    ...values,
  };
}

/** Burrs of a test build, which still carry a scale of their own. */
function withOwnScale(one: IMillBurr, grind_scale: IGrindScale): IMillBurr {
  return { ...one, grind_scale } as IMillBurr;
}

function mill(burrs?: IMillBurr[], scale: IGrindScale = CLICKS) {
  return {
    config: { uuid: 'df64', unix_timestamp: 1 },
    grind_scale: scale,
    burrs,
  };
}

function row(values: Partial<GrindStatRow>): GrindStatRow {
  return {
    bean: 'guji',
    preparation: 'v60',
    burr: 'df64',
    brews: 1,
    fitting: 1,
    min: 20,
    max: 24,
    mostFrequent: 22,
    last: { text: '22', at: 5, grind: 22 },
    lastAt: 5,
    best: undefined,
    ...values,
  };
}

/** Beans named "frozen" and "gone" are that; any other is in stock. */
const byName = ({ bean }: GrindStatRow): RowState =>
  bean === 'frozen' || bean === 'gone' ? bean : 'open';

describe('mill-detail-rules', () => {
  describe('detailBurrs', () => {
    it('shows no burrs section for a grinder with none or one', () => {
      expect(detailBurrs(mill(), new Map(), undefined)).toEqual([]);
      expect(detailBurrs(mill([burr('df64')]), new Map(), 'df64')).toEqual([]);
    });

    it('lists the burrs from the second on, active ones first, with their use', () => {
      const uses = new Map<string, BurrUse>([
        ['df64', { brews: 328, lastAt: 5, lastGrind: '14', grams: 5400 }],
        ['ssp', { brews: 84, lastAt: 9, lastGrind: '38.5', grams: 1500 }],
      ]);
      const burrs = [
        burr('old', { name: 'Gen 1', archived: true }),
        burr('df64', { name: 'Original' }),
        withOwnScale(burr('ssp', { name: 'SSP MP' }), NUMBER),
      ];

      const rows = detailBurrs(mill(burrs), uses, 'ssp');

      expect(rows.map((one) => one.uuid)).toEqual(['df64', 'ssp', 'old']);
      expect(rows[1]).toEqual({
        uuid: 'ssp',
        name: 'SSP MP',
        installed: true,
        archived: false,
        brews: 84,
        lastGrind: '38.5',
        grams: 1500,
      });
      expect(rows[0].installed).toBeFalse();
      expect(rows[2]).toEqual(
        jasmine.objectContaining({ archived: true, brews: 0, grams: 0 }),
      );
      expect(rows[2].lastGrind).toBeUndefined();
    });
  });

  describe('beanState', () => {
    const bean = (values: object) => ({
      finished: false,
      frozenDate: '',
      unfrozenDate: '',
      ...values,
    });
    const DAY = '2026-01-01T08:00:00.000Z';
    const LATER = '2026-02-01T08:00:00.000Z';

    it('tells beans in stock, thawed, frozen, archived and deleted apart', () => {
      expect(beanState(bean({}))).toBe('open');
      expect(beanState(bean({ frozenDate: DAY }))).toBe('frozen');
      expect(beanState(bean({ frozenDate: DAY, unfrozenDate: LATER }))).toBe(
        'open',
      );
      expect(beanState(bean({ finished: true }))).toBe('gone');
      expect(beanState(bean({ finished: true, frozenDate: DAY }))).toBe('gone');
      expect(beanState(undefined)).toBe('gone');
    });
  });

  describe('visibleRows', () => {
    it('leaves out only the rows of archived and deleted beans', () => {
      const rows = [
        row({ bean: 'open' }),
        row({ bean: 'gone' }),
        row({ bean: 'frozen' }),
      ];
      expect(visibleRows(rows, byName).map((one) => one.bean)).toEqual([
        'open',
        'frozen',
      ]);
    });
  });

  describe('shortened', () => {
    const rows = (count: number) =>
      Array.from({ length: count }, (_, at) => row({ bean: `bean${at}` }));

    it('shows six rows, and of seven the first five', () => {
      expect(shortened(rows(6)).shown.length).toBe(6);
      expect(shortened(rows(6)).more).toEqual([]);
      const seven = rows(7);
      expect(shortened(seven)).toEqual({
        shown: seven.slice(0, 5),
        more: seven.slice(5),
      });
    });
  });

  describe('preparationChips', () => {
    it('counts the rows per preparation, most first, then in order of the rows', () => {
      expect(
        preparationChips([
          row({ preparation: 'aero', brews: 40 }),
          row({ preparation: 'v60' }),
          row({ preparation: 'chemex' }),
          row({ preparation: 'v60', bean: 'b' }),
        ]),
      ).toEqual([
        { preparation: 'v60', rows: 2 },
        { preparation: 'aero', rows: 1 },
        { preparation: 'chemex', rows: 1 },
      ]);
    });
  });

  describe('statSections', () => {
    const sectionsOf = (
      rows: GrindStatRow[],
      burrs?: IMillBurr[],
      options: { preparation?: string; installed?: string } = {},
    ) =>
      statSections({ rows }, mill(burrs), {
        preparation: undefined,
        installed: undefined,
        stateOf: byName,
        ...options,
      });

    it('gives a grinder without burrs one section without a name, filtered by preparation', () => {
      const v60 = row({ preparation: 'v60' });
      const aero = row({ preparation: 'aero' });

      const [all] = sectionsOf([v60, aero]);
      const [only] = sectionsOf([v60, aero], undefined, {
        preparation: 'aero',
      });

      expect(all).toEqual({
        burr: 'df64',
        name: undefined,
        archived: false,
        installed: true,
        startsOpen: true,
        hasBrews: true,
        open: [v60, aero],
        more: [],
        frozen: [],
      });
      expect(only.open).toEqual([aero]);
    });

    it('puts more than six beans in stock under "more" and the frozen ones apart', () => {
      const open = Array.from({ length: 7 }, (_, at) =>
        row({ bean: `bean${at}` }),
      );
      const frozen = row({ bean: 'frozen' });

      const [section] = sectionsOf([frozen, ...open, row({ bean: 'gone' })]);

      expect(section.open).toEqual(open.slice(0, 5));
      expect(section.more).toEqual(open.slice(5));
      expect(section.frozen).toEqual([frozen]);
    });

    it('gives each burr its own section, the installed ones first, never mixing them', () => {
      const burrs = [
        burr('df64', { name: 'Original' }),
        burr('ssp', { name: 'SSP MP' }),
        burr('old', { name: 'Gen 1', archived: true }),
        burr('unused', { name: 'Spare', archived: true }),
        burr('past', { name: 'Past', archived: true }),
      ];
      const ssp = row({ burr: 'ssp', min: 38, max: 40 });

      const sections = sectionsOf(
        [
          row({ burr: 'df64' }),
          ssp,
          row({ burr: 'old' }),
          row({ burr: 'past', bean: 'gone' }),
        ],
        burrs,
        { installed: 'ssp' },
      );

      // Archived burrs only with rows to show.
      expect(sections.map((one) => one.name)).toEqual([
        'SSP MP',
        'Original',
        'Gen 1',
      ]);
      expect(sections[0].open).toEqual([ssp]);
      expect(sections[2].archived).toBeTrue();
      expect(sections.map((one) => one.installed)).toEqual([
        true,
        false,
        false,
      ]);
      expect(sections.map((one) => one.startsOpen)).toEqual([
        true,
        false,
        false,
      ]);
    });

    it('filters by brews that name no preparation as by any other', () => {
      const unnamed = row({ preparation: '' });
      const [section] = sectionsOf([row({}), unnamed], undefined, {
        preparation: '',
      });
      expect(section.open).toEqual([unnamed]);
    });

    it('keeps active burrs without rows and tells whether they have brews', () => {
      const [first, second] = sectionsOf(
        [row({ burr: 'df64', bean: 'gone' })],
        [burr('df64'), burr('ssp')],
        { installed: 'df64' },
      );
      expect([first.open, first.hasBrews]).toEqual([[], true]);
      expect([second.open, second.hasBrews]).toEqual([[], false]);
    });

    it('leaves out burrs without a row of the chosen preparation and opens the first where the installed ones are among them', () => {
      const sections = sectionsOf(
        [
          row({ burr: 'df64', preparation: 'v60' }),
          row({ burr: 'ssp', preparation: 'aero', bean: 'frozen' }),
          row({ burr: 'third', preparation: 'aero' }),
        ],
        [burr('df64'), burr('ssp'), burr('third')],
        { preparation: 'aero', installed: 'df64' },
      );
      expect(sections.map((one) => [one.burr, one.startsOpen])).toEqual([
        ['ssp', true],
        ['third', false],
      ]);
    });
  });
});
