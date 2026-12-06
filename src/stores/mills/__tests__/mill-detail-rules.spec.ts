import { IGrindScale, IMillBurr } from '../../../interfaces/mill/iMill';
import { BurrUse } from '../burr-rules';
import { GrindStatRow, MillGrindStats } from '../grind-stats';
import {
  axisPercent,
  detailBurrs,
  preparationChips,
  statSections,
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
    best: undefined,
    ...values,
  };
}

function stats(rows: GrindStatRow[]): MillGrindStats {
  return { rows, bestBrews: [] };
}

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

  describe('preparationChips', () => {
    it('counts the brews per preparation, most first, then in order of the rows', () => {
      expect(
        preparationChips([
          row({ preparation: 'v60', brews: 3 }),
          row({ preparation: 'aero', brews: 4 }),
          row({ preparation: 'chemex', bean: 'b', brews: 1 }),
          row({ preparation: 'v60', bean: 'b', brews: 2 }),
          row({ preparation: 'chemex', brews: 4 }),
        ]),
      ).toEqual([
        { preparation: 'v60', brews: 5 },
        { preparation: 'chemex', brews: 5 },
        { preparation: 'aero', brews: 4 },
      ]);
    });
  });

  describe('statSections', () => {
    it('gives a grinder without burrs one section without a name, filtered by preparation', () => {
      const v60 = row({ preparation: 'v60', min: 20, max: 24 });
      const aero = row({ preparation: 'aero', min: 10, max: 12 });

      const [all] = statSections(stats([v60, aero]), mill(), '');
      const [only] = statSections(stats([v60, aero]), mill(), 'aero');

      expect(all.name).toBeUndefined();
      expect(all.scale).toEqual(CLICKS);
      expect(all.rows).toEqual([v60, aero]);
      // One step of room at each end, so no bar touches the edge.
      expect(all.axis).toEqual({ min: 9, max: 25 });
      expect(only.rows).toEqual([aero]);
      expect(only.axis).toEqual({ min: 9, max: 13 });
    });

    it('gives each burr its own section in the scale of the grinder, never mixing them', () => {
      const burrs = [
        burr('df64', { name: 'Original' }),
        withOwnScale(burr('ssp', { name: 'SSP MP' }), CLICKS),
        burr('old', { name: 'Gen 1', archived: true }),
        burr('unused', { name: 'Spare', archived: true }),
      ];
      const original = row({ burr: 'df64', min: 10, max: 14 });
      const ssp = row({ burr: 'ssp', min: 38, max: 40 });
      const old = row({ burr: 'old', min: 5, max: 5 });

      const sections = statSections(
        stats([original, ssp, old]),
        mill(burrs, NUMBER),
        '',
      );

      // Archived burrs only with brews to show.
      expect(sections.map((one) => one.name)).toEqual([
        'Original',
        'SSP MP',
        'Gen 1',
      ]);
      expect(sections[1].scale).toEqual(NUMBER);
      expect(sections[1].rows).toEqual([ssp]);
      expect(sections[1].axis).toEqual({ min: 37.5, max: 40.5 });
      expect(sections[2].archived).toBeTrue();
    });

    it('keeps an active burr without brews as a section with no rows', () => {
      const burrs = [burr('df64'), burr('ssp')];
      const sections = statSections(stats([row({})]), mill(burrs), '');
      expect(sections[1].rows).toEqual([]);
      expect(sections[1].axis).toBeUndefined();
    });

    it('draws no axis when no grind size fits the scale', () => {
      const text = row({ fitting: 0, min: undefined, max: undefined });
      const [section] = statSections(
        stats([text]),
        mill(undefined, { kind: 'text' }),
        '',
      );
      expect(section.rows).toEqual([text]);
      expect(section.axis).toBeUndefined();
    });
  });

  describe('axisPercent', () => {
    it('places a setting on the axis', () => {
      const axis = { min: 9, max: 25 };
      expect(axisPercent(9, axis)).toBe(0);
      expect(axisPercent(17, axis)).toBe(50);
      expect(axisPercent(25, axis)).toBe(100);
    });

    it('stays inside the axis', () => {
      expect(axisPercent(50, { min: 0, max: 10 })).toBe(100);
      expect(axisPercent(5, { min: 5, max: 5 })).toBe(50);
    });
  });
});
