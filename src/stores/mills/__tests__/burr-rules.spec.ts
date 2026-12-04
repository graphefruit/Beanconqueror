import { IGrindScale, IMill, IMillBurr } from '../../../interfaces/mill/iMill';
import {
  activeBurrs,
  addedBurrs,
  archivable,
  burrChoices,
  burrForSave,
  burrIdOfBrew,
  burrOfBrew,
  BurrUse,
  burrUses,
  installedBurr,
  keptBurrs,
  rebuiltBurrs,
  scaleChangeQuestion,
  scaleOf,
  shownBurrName,
  showsBurrChoice,
  withScale,
} from '../burr-rules';
import { grindScaleOf } from '../grind-scale';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const RED_CLIX: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 80,
  rc: true,
};
const MICRON: IGrindScale = { kind: 'micron', step: 10, min: 0, max: 1000 };
const SPEED = { min: 600, max: 1400, step: 50 };
const CREATED = 1_700_000_000;
const normal = (scale: IGrindScale) => grindScaleOf({ grind_scale: scale });

function burr(
  uuid: string,
  fields: Partial<IMillBurr> & { at?: number } = {},
): IMillBurr {
  const { at, ...rest } = fields;
  return {
    config: {
      uuid,
      unix_timestamp: at ?? CREATED + 100,
    },
    name: uuid,
    archived: false,
    grind_scale: CLICKS,
    ...rest,
  };
}

function mill(burrs?: IMillBurr[], fields: Partial<IMill> = {}) {
  return {
    config: { uuid: 'df64', unix_timestamp: CREATED },
    grind_scale: CLICKS,
    burrs,
    ...fields,
  } as IMill;
}

const BASE = burr('df64', { name: 'Original', at: CREATED });
const SSP = burr('ssp', {
  name: 'SSP',
  grind_scale: MICRON,
  at: CREATED + 500,
});

let counter = 0;
function brew(fields: {
  at?: number;
  mill?: string;
  burr?: unknown;
  grind?: unknown;
  weight?: unknown;
}): Record<string, unknown> {
  counter++;
  return {
    config: { uuid: `b${counter}`, unix_timestamp: fields.at ?? CREATED + 1 },
    mill: fields.mill ?? 'df64',
    ...(fields.burr === undefined ? {} : { mill_burr: fields.burr }),
    grind_size: fields.grind ?? '',
    grind_weight: fields.weight ?? 0,
  };
}

const uses = (entries: [string, number][]) =>
  new Map<string, Pick<BurrUse, 'lastAt'>>(
    entries.map(([id, lastAt]) => [id, { lastAt }]),
  );

describe('burr rules', () => {
  describe('activeBurrs and showsBurrChoice', () => {
    it('leaves out archived burrs and offers a choice from two active ones', () => {
      const archived = burr('old', { archived: true });
      expect(activeBurrs(mill())).toEqual([]);
      expect(activeBurrs(mill([BASE, archived, SSP]))).toEqual([BASE, SSP]);
      expect(showsBurrChoice(mill())).toBeFalse();
      expect(showsBurrChoice(mill([BASE, archived]))).toBeFalse();
      expect(showsBurrChoice(mill([BASE, archived, SSP]))).toBeTrue();
    });

    it('reads damaged burr lists as none', () => {
      const broken = mill(undefined, {
        burrs: 'x' as unknown as IMillBurr[],
      });
      expect(activeBurrs(broken)).toEqual([]);
      expect(activeBurrs(mill([null, BASE]))).toEqual([BASE]);
    });
  });

  describe('burrOfBrew (rule 8)', () => {
    it('gives the burrs of the brew, and the base burrs for unknown or none', () => {
      const df64 = mill([BASE, SSP]);
      expect(burrOfBrew(df64, brew({ burr: 'ssp' }))).toBe(SSP);
      expect(burrOfBrew(df64, brew({}))).toBe(BASE);
      expect(burrOfBrew(df64, brew({ burr: 'gone' }))).toBe(BASE);
      expect(burrOfBrew(df64, brew({ burr: 42 }))).toBe(BASE);
      expect(burrOfBrew(mill(), brew({ burr: 'ssp' }))).toBeUndefined();
      expect(burrIdOfBrew(df64, brew({ burr: 'ssp' }))).toBe('ssp');
      expect(burrIdOfBrew(df64, brew({ burr: 'gone' }))).toBe('df64');
      expect(burrIdOfBrew(mill(), brew({}))).toBe('df64');
    });

    it('keeps archived burrs of a brew', () => {
      const archived = burr('old', { archived: true });
      expect(burrOfBrew(mill([BASE, archived]), brew({ burr: 'old' }))).toBe(
        archived,
      );
    });
  });

  describe('scaleOf', () => {
    it('reads the scale of the burrs, of the grinder only without burrs', () => {
      const df64 = mill([BASE, SSP], { grind_scale: RED_CLIX });
      expect(scaleOf(df64, 'ssp')).toEqual(normal(MICRON));
      expect(scaleOf(df64, undefined)).toEqual(normal(CLICKS));
      expect(scaleOf(df64, 'gone')).toEqual(normal(CLICKS));
      expect(
        scaleOf(mill(undefined, { grind_scale: RED_CLIX }), 'ssp'),
      ).toEqual(normal(RED_CLIX));
      expect(scaleOf(mill(undefined, { grind_scale: undefined }), '')).toEqual({
        kind: 'text',
      });
    });

    it('does not take the scale of the grinder for burrs that have none (rule 2)', () => {
      const bare = burr('bare', { grind_scale: undefined });
      expect(scaleOf(mill([BASE, bare]), 'bare')).toEqual({ kind: 'text' });
    });
  });

  describe('installedBurr (rule 7)', () => {
    it('is the active burrs used, installed or added last', () => {
      const df64 = mill([BASE, SSP]);
      expect(installedBurr(df64, uses([]))).toBe(SSP);
      expect(installedBurr(df64, uses([['df64', CREATED + 900]]))).toBe(BASE);
      const installed = mill([{ ...BASE, installed_at: CREATED + 1000 }, SSP]);
      expect(installedBurr(installed, uses([['ssp', CREATED + 999]]))).toBe(
        installed.burrs[0],
      );
    });

    it('counts milliseconds as seconds and lets other burrs win a tie', () => {
      const df64 = mill([
        { ...BASE, installed_at: (CREATED + 500) * 1000 },
        SSP,
      ]);
      expect(installedBurr(df64, uses([]))).toBe(SSP);
    });

    it('never is archived burrs, and none without burrs', () => {
      const df64 = mill([BASE, { ...SSP, archived: true }]);
      expect(installedBurr(df64, uses([['ssp', CREATED + 9999]]))).toBe(BASE);
      expect(
        installedBurr(mill([{ ...BASE, archived: true }]), uses([])),
      ).toBeUndefined();
      expect(installedBurr(mill(), uses([]))).toBeUndefined();
    });
  });

  describe('burrForSave (rules 5 and 6)', () => {
    const df64 = mill([BASE, SSP]);
    const none = () => uses([]);

    it('gives a new brew without burrs the installed ones', () => {
      expect(burrForSave(df64, brew({}), undefined, none)).toBe('ssp');
      const baseLast = () => uses([['df64', CREATED + 900]]);
      expect(burrForSave(df64, brew({}), undefined, baseLast)).toBeUndefined();
    });

    it('keeps the active burrs of the grinder a new brew was made with', () => {
      expect(
        burrForSave(df64, brew({ burr: 'df64' }), undefined, none),
      ).toBeUndefined();
      const lookups = jasmine.createSpy('uses').and.callFake(none);
      expect(burrForSave(df64, brew({ burr: 'ssp' }), undefined, lookups)).toBe(
        'ssp',
      );
      expect(lookups).not.toHaveBeenCalled();
    });

    it('gives a repeated brew with archived or foreign burrs the installed ones', () => {
      const archived = mill([BASE, { ...SSP, archived: true }]);
      expect(
        burrForSave(archived, brew({ burr: 'ssp' }), undefined, none),
      ).toBeUndefined();
      expect(burrForSave(df64, brew({ burr: 'x' }), undefined, none)).toBe(
        'ssp',
      );
    });

    it('stores no burrs for grinders without burrs', () => {
      expect(burrForSave(mill(), brew({}), undefined, none)).toBeUndefined();
      expect(
        burrForSave(undefined, brew({ mill: 'gone' }), undefined, none),
      ).toBeUndefined();
    });

    it('never changes the burrs of an edited brew of the same grinder', () => {
      const archived = mill([BASE, { ...SSP, archived: true }]);
      const stored = brew({ burr: 'ssp' });
      const lookups = jasmine.createSpy('uses').and.callFake(none);
      expect(burrForSave(archived, { ...stored }, stored, lookups)).toBe('ssp');
      const old = brew({});
      expect(burrForSave(df64, { ...old }, old, lookups)).toBeUndefined();
      const foreign = brew({ burr: 'x' });
      expect(burrForSave(df64, { ...foreign }, foreign, lookups)).toBe('x');
      expect(lookups).not.toHaveBeenCalled();
    });

    it('gives an edited brew moved to another grinder its installed burrs', () => {
      const stored = brew({ mill: 'c40', burr: 'rc' });
      expect(burrForSave(df64, { ...stored, mill: 'df64' }, stored, none)).toBe(
        'ssp',
      );
      expect(
        burrForSave(mill(), { ...stored, mill: 'df64' }, stored, none),
      ).toBeUndefined();
      expect(
        burrForSave(
          df64,
          { ...stored, mill: 'df64', mill_burr: 'df64' },
          stored,
          none,
        ),
      ).toBeUndefined();
    });
  });

  describe('burrUses', () => {
    it('counts brews, the last grind size and the grams per burrs of the grinder', () => {
      const df64 = mill([BASE, SSP]);
      const result = burrUses(
        [
          brew({ at: CREATED + 10, grind: '14', weight: 18 }),
          brew({ at: CREATED + 30, grind: '15', weight: 18.5 }),
          brew({ at: CREATED + 20, grind: '16', weight: 'x' }),
          brew({ at: CREATED + 40, burr: 'ssp', grind: 250, weight: 15 }),
          brew({ at: CREATED + 50, burr: 'gone', grind: '12', weight: 1 }),
          brew({ at: CREATED + 60, mill: 'c40', grind: '20', weight: 99 }),
          null,
          'broken',
        ],
        df64,
      );
      expect(result.get('df64')).toEqual({
        brews: 4,
        lastAt: CREATED + 50,
        lastGrind: '12',
        grams: 37.5,
      });
      expect(result.get('ssp')).toEqual({
        brews: 1,
        lastAt: CREATED + 40,
        lastGrind: '250',
        grams: 15,
      });
      expect(result.size).toBe(2);
    });

    it('keys a grinder without burrs by its own uuid', () => {
      const result = burrUses([brew({ grind: '3' })], mill());
      expect(result.get('df64')?.brews).toBe(1);
    });
  });

  describe('addedBurrs (rules 1 and 2)', () => {
    const add = { uuid: 'new', name: 'SSP', now: CREATED + 777 };

    it('makes the first burrs of a grinder without brews its base burrs', () => {
      const df64 = mill(undefined, { speed_range: SPEED });
      expect(
        addedBurrs(df64, { ...add, baseName: 'Original', hasBrews: false }),
      ).toEqual([
        {
          config: jasmine.objectContaining({
            uuid: 'df64',
            unix_timestamp: CREATED,
          }),
          name: 'SSP',
          archived: false,
          grind_scale: CLICKS,
          speed_range: SPEED,
        },
      ]);
    });

    it('keeps the old burrs as base burrs of a grinder with brews', () => {
      const [base, added] = addedBurrs(mill(), {
        ...add,
        baseName: 'Original',
        hasBrews: true,
      });
      expect(base.config.uuid).toBe('df64');
      expect(base.config.unix_timestamp).toBe(CREATED);
      expect(base.name).toBe('Original');
      expect(added.config.uuid).toBe('new');
      expect(added.config.unix_timestamp).toBe(CREATED + 777);
      expect(added.name).toBe('SSP');
      expect(added.grind_scale).toEqual(CLICKS);
      expect(added.speed_range).toBeUndefined();
    });

    it('adds to the burrs there are, with copies of the template of the grinder', () => {
      const df64 = mill([BASE, SSP], { grind_scale: RED_CLIX });
      const burrs = addedBurrs(df64, {
        ...add,
        baseName: 'Original',
        hasBrews: true,
      });
      expect(burrs.length).toBe(3);
      expect(burrs[2].grind_scale).toEqual(RED_CLIX);
      expect(burrs[2].grind_scale).not.toBe(df64.grind_scale);
      expect(df64.burrs.length).toBe(2);
    });
  });

  describe('rebuiltBurrs ("Rebuilt?" yes)', () => {
    const rebuild = {
      uuid: 'rc',
      name: 'Red Clix',
      now: CREATED + 800,
      baseName: 'Original',
    };

    it('keeps the old scale for the old brews and leaves the grinder scale', () => {
      const c40 = mill(undefined, { speed_range: SPEED });
      const burrs = rebuiltBurrs(c40, undefined, RED_CLIX, rebuild);
      expect(burrs.map((one) => one.config.uuid)).toEqual(['df64', 'rc']);
      expect(burrs[0].grind_scale).toEqual(CLICKS);
      expect(burrs[0].name).toBe('Original');
      expect(burrs[1].grind_scale).toEqual(RED_CLIX);
      expect(burrs[1].speed_range).toEqual(SPEED);
      expect(c40.grind_scale).toEqual(CLICKS);
    });

    it('adds new burrs after the chosen ones and copies their speed', () => {
      const ssp = { ...SSP, speed_range: SPEED };
      const burrs = rebuiltBurrs(mill([BASE, ssp]), 'ssp', RED_CLIX, rebuild);
      expect(burrs.length).toBe(3);
      expect(burrs[1]).toEqual(ssp);
      expect(burrs[2].grind_scale).toEqual(RED_CLIX);
      expect(burrs[2].speed_range).toEqual(SPEED);
    });
  });

  describe('withScale ("Rebuilt?" no)', () => {
    it('corrects the scale of the grinder or of the chosen burrs', () => {
      expect(withScale(mill(), undefined, RED_CLIX)).toEqual({
        grind_scale: RED_CLIX,
      });
      const df64 = mill([BASE, SSP]);
      const { burrs } = withScale(df64, 'ssp', RED_CLIX);
      expect(burrs[1].grind_scale).toEqual(RED_CLIX);
      expect(burrs[0]).toBe(BASE);
      expect(df64.burrs[1].grind_scale).toEqual(MICRON);
    });
  });

  describe('keptBurrs (rule 3)', () => {
    it('keeps stored burrs a form left out, as they were', () => {
      const renamed = { ...SSP, name: 'SSP MP' };
      const added = burr('new');
      expect(keptBurrs([BASE, SSP], [renamed, added])).toEqual([
        renamed,
        added,
        BASE,
      ]);
      expect(keptBurrs(undefined, [added])).toEqual([added]);
      expect(keptBurrs([BASE], undefined)).toEqual([BASE]);
      expect(keptBurrs(undefined, undefined)).toBeUndefined();
    });
  });

  describe('scaleChangeQuestion', () => {
    const brews = [
      brew({ grind: '24' }),
      brew({ grind: '24 fine' }),
      brew({ grind: '' }),
      brew({ grind: '50', burr: 'ssp' }),
      brew({ grind: '3', mill: 'c40' }),
    ];

    it('asks when a grinder with brews changes a scale with settings', () => {
      expect(scaleChangeQuestion(brews, mill(), undefined, RED_CLIX)).toEqual({
        ask: true,
        brews: 4,
        unfitting: 1,
      });
    });

    it('asks about the brews of the chosen burrs', () => {
      expect(
        scaleChangeQuestion(brews, mill([BASE, SSP]), 'ssp', RED_CLIX),
      ).toEqual({ ask: true, brews: 1, unfitting: 0 });
    });

    it('does not ask from free text, without brews or for the same scale', () => {
      const text = mill(undefined, { grind_scale: undefined });
      expect(
        scaleChangeQuestion(brews, text, undefined, CLICKS).ask,
      ).toBeFalse();
      expect(
        scaleChangeQuestion([], mill(), undefined, RED_CLIX).ask,
      ).toBeFalse();
      expect(
        scaleChangeQuestion(brews, mill(), undefined, { ...CLICKS }).ask,
      ).toBeFalse();
    });
  });

  it('works out burrs and uses of 30,000 brews in well under 150 ms', () => {
    const df64 = mill([BASE, SSP, burr('c', { grind_scale: RED_CLIX })]);
    const many: unknown[] = [];
    for (let i = 0; i < 30_000; i++) {
      many.push(
        brew({
          at: CREATED + i,
          mill: i % 4 === 0 ? 'c40' : 'df64',
          burr: ['ssp', 'c', undefined][i % 3],
          grind: String(i % 40),
          weight: 18,
        }),
      );
    }
    const started = performance.now();
    const result = burrUses(many, df64);
    installedBurr(df64, result);
    for (const one of many) {
      scaleOf(df64, (one as { mill_burr?: string }).mill_burr);
    }
    expect(performance.now() - started).toBeLessThan(150);
    expect(result.get('ssp').brews).toBe(7500);
  });
});

describe('archivable', () => {
  it('never archives the last active burrs, so new brews always get some', () => {
    const old = burr('old', { archived: true });
    expect(archivable(mill([BASE, SSP]), 'ssp')).toBeTrue();
    expect(
      archivable(mill([{ ...BASE, archived: true }, old, SSP]), 'ssp'),
    ).toBeFalse();
    expect(archivable(mill([BASE, old]), 'old')).toBeTrue();
    expect(archivable(mill([BASE]), 'df64')).toBeFalse();
  });
});

describe('burrChoices', () => {
  it('offers no rows below two active burrs', () => {
    expect(burrChoices(mill(), [])).toEqual([]);
    expect(
      burrChoices(mill([BASE, burr('old', { archived: true })]), []),
    ).toEqual([]);
  });

  it('gives a row per active burrs with its last grind and marks the installed one', () => {
    const df64 = mill([BASE, burr('old', { archived: true }), SSP], {
      name: 'DF64',
    });
    const brews = [
      brew({ at: CREATED + 600, grind: '14' }),
      brew({ at: CREATED + 700, burr: 'ssp', grind: '380' }),
      brew({ at: CREATED + 650, burr: 'ssp', grind: '400' }),
      brew({ at: CREATED + 900, mill: 'other', grind: '9' }),
    ];

    expect(burrChoices(df64, brews)).toEqual([
      { burr: 'df64', name: 'Original', lastGrind: '14', installed: false },
      { burr: 'ssp', name: 'SSP', lastGrind: '380', installed: true },
    ]);
  });

  it('keeps the archived burrs of an edited brew as a row of its own', () => {
    const old = burr('old', { archived: true });
    const oneLeft = mill([{ ...BASE, archived: true }, old, SSP]);

    expect(burrChoices(oneLeft, [], 'old')).toEqual([
      {
        burr: 'old',
        name: 'old',
        lastGrind: '',
        installed: false,
        archived: true,
      },
      { burr: 'ssp', name: 'SSP', lastGrind: '', installed: true },
    ]);
    expect(burrChoices(oneLeft, [], 'df64').map((row) => row.burr)).toEqual([
      'df64',
      'ssp',
    ]);
    expect(burrChoices(oneLeft, [], 'ssp')).toEqual([]);
    expect(burrChoices(oneLeft, [], 'elsewhere')).toEqual([]);
  });

  it('names burrs without a name by nothing and a burr never used by no grind', () => {
    const df64 = mill([{ ...BASE, name: undefined }, SSP]);
    expect(burrChoices(df64, [])).toEqual([
      { burr: 'df64', name: '', lastGrind: '', installed: false },
      { burr: 'ssp', name: 'SSP', lastGrind: '', installed: true },
    ]);
  });
});

describe('shownBurrName', () => {
  it('names the burrs of a brew only for a grinder with two burrs or more', () => {
    const two = mill([
      burr('df64', { name: 'Original' }),
      burr('ssp', { name: 'SSP MP' }),
    ]);

    expect(shownBurrName(two, { mill_burr: 'ssp' })).toBe('SSP MP');
    expect(shownBurrName(two, {})).toBe('Original');
    expect(shownBurrName(mill([burr('df64', { name: 'Original' })]), {})).toBe(
      '',
    );
    expect(shownBurrName(mill(), { mill_burr: 'ssp' })).toBe('');
    expect(shownBurrName(undefined, {})).toBe('');
  });
});
