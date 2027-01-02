import { IGrindScale, IMill, IMillBurr } from '../../../interfaces/mill/iMill';
import {
  activeBurrs,
  addedBurrs,
  archivable,
  burrChoices,
  burrForSave,
  burrIdOfBrew,
  burrOfBrew,
  burrUses,
  installedBurr,
  keepingInstalled,
  keptBurrs,
  scaleChangeQuestion,
  shownBurrName,
  showsBurrChoice,
  takenBurr,
  withInstalled,
} from '../burr-rules';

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
    ...rest,
  };
}

/** Burrs of a test build, which still carry a scale of their own. */
function withOwnScale(one: IMillBurr, grind_scale: IGrindScale): IMillBurr {
  return { ...one, grind_scale } as IMillBurr;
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
const SSP = burr('ssp', { name: 'SSP', at: CREATED + 500 });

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

  describe('installedBurr (rule 7)', () => {
    const at = (one: IMillBurr, installed_at: unknown) =>
      ({ ...one, installed_at }) as IMillBurr;

    it('is the active burrs the user installed last', () => {
      const df64 = mill([at(BASE, CREATED + 1000), at(SSP, CREATED + 999)]);
      expect(installedBurr(df64)).toBe(df64.burrs[0]);
    });

    it('is the base burrs until the user installs others, whatever was added or used since', () => {
      expect(installedBurr(mill([SSP, BASE]))).toBe(BASE);
    });

    it('is the ones added first once the base burrs are archived', () => {
      const later = burr('mp', { at: CREATED + 900 });
      expect(
        installedBurr(mill([{ ...BASE, archived: true }, later, SSP])),
      ).toBe(SSP);
    });

    it('counts milliseconds as seconds and reads damaged times as none', () => {
      const old = mill([BASE, at(SSP, (CREATED + 5) * 1000)]);
      expect(installedBurr(old)?.name).toBe('SSP');
      const later = mill([at(BASE, CREATED + 6), ...old.burrs.slice(1)]);
      expect(installedBurr(later)?.name).toBe('Original');
      for (const damaged of ['x', null, NaN, 0, -5]) {
        expect(installedBurr(mill([BASE, at(SSP, damaged)]))).toBe(BASE);
      }
    });

    it('never is archived burrs, and none without burrs', () => {
      const archived = { ...at(SSP, CREATED + 9999), archived: true };
      expect(installedBurr(mill([BASE, archived]))).toBe(BASE);
      expect(
        installedBurr(mill([{ ...BASE, archived: true }])),
      ).toBeUndefined();
      expect(installedBurr(mill())).toBeUndefined();
    });
  });

  describe('withInstalled and keepingInstalled', () => {
    it('installs burrs after all others, also with a clock that is slow', () => {
      const burrs = [{ ...BASE, installed_at: CREATED + 1000 }, SSP];
      expect(withInstalled(burrs, 'ssp', CREATED)[1].installed_at).toBe(
        CREATED + 1001,
      );
      expect(withInstalled(burrs, 'ssp', CREATED + 5000)[1].installed_at).toBe(
        CREATED + 5000,
      );
      expect(withInstalled(burrs, 'ssp', CREATED)[0]).toBe(burrs[0]);
      expect(SSP.installed_at).toBeUndefined();
    });

    it('keeps the installed ones in when restored burrs were installed once', () => {
      const old = burr('old', { archived: true, installed_at: CREATED + 50 });
      const restored = [BASE, { ...old, archived: false }];

      const kept = keepingInstalled(mill([BASE, old]), restored, CREATED);

      expect(installedBurr(mill(restored))?.name).toBe('old');
      expect(installedBurr(mill(kept))?.name).toBe('Original');
    });

    it('writes nothing where the same ones stay installed', () => {
      expect(
        keepingInstalled(mill([BASE]), [BASE, SSP], CREATED + 900),
      ).toEqual([BASE, SSP]);
    });
  });

  describe('takenBurr', () => {
    const df64 = mill([BASE, SSP]);

    it('gives the burrs of the earlier brew, the base burrs by their uuid', () => {
      expect(takenBurr(df64, { mill_burr: 'ssp' })).toBe('ssp');
      expect(takenBurr(df64, {})).toBe('df64');
      expect(takenBurr(mill(), {})).toBeUndefined();
    });

    it('gives no archived burrs', () => {
      const one = mill([BASE, { ...SSP, archived: true }]);

      expect(takenBurr(one, { mill_burr: 'ssp' })).toBeUndefined();
    });
  });

  describe('burrForSave (rules 5 and 6)', () => {
    const df64 = mill([BASE, { ...SSP, installed_at: CREATED + 600 }]);

    it('gives a new brew without burrs the installed ones', () => {
      expect(burrForSave(df64, brew({}), undefined)).toBe('ssp');
      expect(
        burrForSave(mill([BASE, SSP]), brew({}), undefined),
      ).toBeUndefined();
    });

    it('keeps the active burrs of the grinder a new brew was made with', () => {
      expect(
        burrForSave(df64, brew({ burr: 'df64' }), undefined),
      ).toBeUndefined();
      expect(burrForSave(df64, brew({ burr: 'ssp' }), undefined)).toBe('ssp');
    });

    it('gives a repeated brew with archived or foreign burrs the installed ones', () => {
      const archived = mill([BASE, { ...SSP, archived: true }]);
      expect(
        burrForSave(archived, brew({ burr: 'ssp' }), undefined),
      ).toBeUndefined();
      expect(burrForSave(df64, brew({ burr: 'x' }), undefined)).toBe('ssp');
    });

    it('stores no burrs for grinders without burrs', () => {
      expect(burrForSave(mill(), brew({}), undefined)).toBeUndefined();
      expect(
        burrForSave(undefined, brew({ mill: 'gone' }), undefined),
      ).toBeUndefined();
    });

    it('never changes the burrs of an edited brew of the same grinder', () => {
      const archived = mill([BASE, { ...SSP, archived: true }]);
      const stored = brew({ burr: 'ssp' });
      expect(burrForSave(archived, { ...stored }, stored)).toBe('ssp');
      const old = brew({});
      expect(burrForSave(df64, { ...old }, old)).toBeUndefined();
      const foreign = brew({ burr: 'x' });
      expect(burrForSave(df64, { ...foreign }, foreign)).toBe('x');
    });

    it('gives an edited brew moved to another grinder its installed burrs', () => {
      const stored = brew({ mill: 'c40', burr: 'rc' });
      expect(burrForSave(df64, { ...stored, mill: 'df64' }, stored)).toBe(
        'ssp',
      );
      expect(
        burrForSave(mill(), { ...stored, mill: 'df64' }, stored),
      ).toBeUndefined();
      expect(
        burrForSave(
          df64,
          { ...stored, mill: 'df64', mill_burr: 'df64' },
          stored,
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

    it('takes the last grind size entered, also where a later brew has none', () => {
      const result = burrUses(
        [
          {
            ...brew({ at: CREATED + 10, grind: '14.5' }),
            mill_speed: 900,
            mill_feed: 60,
          },
          brew({ at: CREATED + 10, grind: '15' }),
          brew({ at: CREATED + 30, grind: '' }),
          brew({ at: CREATED + 20, grind: '0' }),
          brew({ at: (CREATED + 5) * 1000, burr: 'ssp', grind: '38' }),
          brew({ at: CREATED + 6, burr: 'ssp', grind: '39' }),
        ],
        mill([BASE, SSP]),
      );
      // The last use counts without a grind size; of two at the same time
      // the one stored first gives the grind size.
      expect(result.get('df64')).toEqual(
        jasmine.objectContaining({
          lastAt: CREATED + 30,
          lastGrind: '14.5',
          lastSpeed: 900,
          lastFeed: 60,
        }),
      );
      expect(result.get('ssp')?.lastGrind).toBe('39');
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
      expect(added).toEqual({
        config: { uuid: 'new', unix_timestamp: CREATED + 777 },
        name: 'SSP',
        archived: false,
      });
      expect(base).toEqual({
        config: { uuid: 'df64', unix_timestamp: CREATED },
        name: 'Original',
        archived: false,
      });
    });

    it('adds to the burrs there are without a scale or speed of their own', () => {
      const df64 = mill([BASE, SSP], {
        grind_scale: RED_CLIX,
        speed_range: SPEED,
      });
      const burrs = addedBurrs(df64, {
        ...add,
        baseName: 'Original',
        hasBrews: true,
      });
      expect(burrs.length).toBe(3);
      expect(Object.keys(burrs[2]).sort()).toEqual([
        'archived',
        'config',
        'name',
      ]);
      expect(df64.burrs.length).toBe(2);
    });
  });

  describe('addedBurrs and the installed ones', () => {
    const add = {
      uuid: 'new',
      name: 'MP',
      now: CREATED + 777,
      baseName: 'Original',
      hasBrews: true,
    };

    it('leaves the installed ones in, also when new burrs seem older', () => {
      for (const burrs of [
        undefined,
        [BASE, SSP],
        [{ ...BASE, archived: true }, SSP],
      ]) {
        const before = installedBurr(mill(burrs))?.config.uuid ?? 'df64';
        const after = mill(addedBurrs(mill(burrs), { ...add, now: 5 }));
        expect(installedBurr(after)?.config.uuid).toBe(before);
      }
    });

    it('installs new burrs the grinder was rebuilt with', () => {
      const old = mill([BASE, { ...SSP, installed_at: CREATED + 9000 }]);
      const after = mill(addedBurrs(old, { ...add, installed: true }));
      expect(installedBurr(after)?.config.uuid).toBe('new');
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
      expect(scaleChangeQuestion(brews, mill(), RED_CLIX)).toEqual({
        ask: true,
        brews: 4,
        unfitting: 1,
      });
    });

    it('asks once for the brews of all burrs, as the grinder has one scale', () => {
      expect(scaleChangeQuestion(brews, mill([BASE, SSP]), RED_CLIX)).toEqual({
        ask: true,
        brews: 4,
        unfitting: 1,
      });
    });

    it('reads the old scale from the grinder, not from burrs of a test build', () => {
      const df64 = mill([BASE, withOwnScale(SSP, MICRON)]);
      expect(scaleChangeQuestion(brews, df64, { ...CLICKS }).ask).toBeFalse();
      expect(scaleChangeQuestion(brews, df64, MICRON).brews).toBe(4);
    });

    it('does not ask from free text, without brews or for the same scale', () => {
      const text = mill(undefined, { grind_scale: undefined });
      expect(scaleChangeQuestion(brews, text, CLICKS).ask).toBeFalse();
      expect(scaleChangeQuestion([], mill(), RED_CLIX).ask).toBeFalse();
      expect(scaleChangeQuestion(brews, mill(), { ...CLICKS }).ask).toBeFalse();
    });

    it('does not ask "Rebuilt?" when going back to free text: the old settings stay text', () => {
      expect(scaleChangeQuestion(brews, mill(), { kind: 'text' })).toEqual({
        ask: false,
        brews: 4,
        unfitting: 0,
      });
    });
  });

  it('works out burrs and uses of 30,000 brews in well under 150 ms', () => {
    const df64 = mill([BASE, SSP, burr('c')]);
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
    const installed = { ...SSP, installed_at: CREATED + 1 };
    const df64 = mill([BASE, burr('old', { archived: true }), installed], {
      name: 'DF64',
    });
    const brews = [
      brew({ at: CREATED + 600, grind: '14' }),
      brew({ at: CREATED + 700, burr: 'ssp', grind: '380' }),
      brew({ at: CREATED + 650, burr: 'ssp', grind: '400' }),
      brew({ at: CREATED + 900, mill: 'other', grind: '9' }),
    ];

    expect(burrChoices(df64, brews)).toEqual([
      {
        burr: 'df64',
        name: 'Original',
        lastGrind: '14',
        brews: 1,
        installed: false,
      },
      {
        burr: 'ssp',
        name: 'SSP',
        lastGrind: '380',
        brews: 2,
        installed: true,
      },
    ]);
  });

  it('gives the grind entered last where the latest brew has none', () => {
    const brews = [
      brew({ at: CREATED + 600, grind: '14.5' }),
      brew({ at: CREATED + 700, grind: '' }),
      brew({ at: CREATED + 800, grind: '0' }),
      brew({ at: CREATED + 900, burr: 'ssp', grind: '' }),
    ];

    expect(
      burrChoices(mill([BASE, SSP]), brews).map((row) => row.lastGrind),
    ).toEqual(['14.5', '']);
  });

  it('keeps the archived burrs of an edited brew as a row of its own', () => {
    const old = burr('old', { archived: true });
    const oneLeft = mill([{ ...BASE, archived: true }, old, SSP]);

    expect(burrChoices(oneLeft, [], 'old')).toEqual([
      {
        burr: 'old',
        name: 'old',
        lastGrind: '',
        brews: 0,
        installed: false,
        archived: true,
      },
      { burr: 'ssp', name: 'SSP', lastGrind: '', brews: 0, installed: true },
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
      { burr: 'df64', name: '', lastGrind: '', brews: 0, installed: true },
      { burr: 'ssp', name: 'SSP', lastGrind: '', brews: 0, installed: false },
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
