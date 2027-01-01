import { IMillBurr } from '../../../interfaces/mill/iMill';
import { BurrMill } from '../../mills/burr-rules';
import { BrewDraft, EMPTY_VALUES, GrindGround, Origin } from '../brew-draft';
import {
  fittingGrind,
  followingGrind,
  grindChoice,
  grindLeftBehind,
  MillSources,
  onOtherBurrs,
  otherGrinder,
  takenMill,
} from '../brew-draft-mill-rules';
import { GrindField, prefillIndex } from '../brew-prefill-index';

/** The DF64 with its original burrs and an SSP set that was added later. */
function df64(
  ofBase: Partial<IMillBurr> = {},
  ofSsp: Partial<IMillBurr> = {},
): BurrMill {
  const burr = (uuid: string, at: number, fields: Partial<IMillBurr>) => ({
    config: { uuid, unix_timestamp: at },
    name: uuid,
    archived: false,
    ...fields,
  });
  return {
    config: { uuid: 'df64', unix_timestamp: 100 },
    burrs: [burr('df64', 100, ofBase), burr('ssp', 200, ofSsp)],
  };
}

const brewOn = (mill_burr: string | undefined, unix_timestamp: number) => ({
  config: { uuid: `${unix_timestamp}`, unix_timestamp },
  mill: 'df64',
  mill_burr,
});

const sources = (
  mill: BurrMill | undefined,
  ...brews: object[]
): MillSources => ({
  index: () => prefillIndex(brews),
  openMill: (uuid) => (uuid === 'df64' ? mill : undefined),
});

describe('takenMill', () => {
  const ON_BASE = brewOn(undefined, 300);

  it('gives a new brew the installed burrs, whichever were used last', () => {
    const taken = (mill: BurrMill) =>
      takenMill(ON_BASE, 'new', sources(mill, ON_BASE, brewOn('ssp', 400)));

    expect(taken(df64())).toEqual({ mill: 'df64', mill_burr: 'df64' });
    expect(taken(df64({}, { installed_at: 400 })).mill_burr).toBe('ssp');
    expect(taken(df64({ archived: true })).mill_burr).toBe('ssp');
  });

  it('gives a repeated brew its own burrs, unless they are archived', () => {
    const repeated = (mill: BurrMill) =>
      takenMill(ON_BASE, 'repeat', sources(mill, brewOn('ssp', 400)));

    expect(repeated(df64())).toEqual({ mill: 'df64', mill_burr: 'df64' });
    expect(repeated(df64({ archived: true }))).toEqual({
      mill: 'df64',
      mill_burr: undefined,
    });
  });

  it('is none for an archived grinder', () => {
    for (const entry of ['new', 'repeat'] as const) {
      expect(takenMill(ON_BASE, entry, sources(undefined))).toBeUndefined();
    }
  });
});

describe('onOtherBurrs', () => {
  const other = (
    brew: { mill?: string; mill_burr?: string },
    earlier: { mill?: string; mill_burr?: string } = {},
    mill = df64({}, { installed_at: 400 }),
  ) =>
    onOtherBurrs(
      { mill: 'df64', ...brew },
      { mill: 'df64', ...earlier },
      sources(mill, brewOn('ssp', 400)),
    );

  it('compares the burrs named, those without a name being the original ones', () => {
    expect(other({ mill_burr: 'df64' })).toBeFalse();
    expect(other({ mill_burr: 'ssp' }, { mill_burr: 'ssp' })).toBeFalse();
    expect(other({ mill_burr: 'ssp' })).toBeTrue();
    expect(other({ mill_burr: 'df64' }, { mill_burr: 'ssp' })).toBeTrue();
  });

  it('takes those in the grinder for a brew that names none', () => {
    expect(other({}, { mill_burr: 'ssp' })).toBeFalse();
    expect(other({})).toBeTrue();
  });

  it('is true for another grinder, but not for a brew without one', () => {
    const plain = { config: { uuid: 'df64', unix_timestamp: 1 } };

    expect(other({}, {}, plain)).toBeFalse();
    expect(other({ mill: 'niche' }, {}, plain)).toBeTrue();
    expect(other({}, { mill: '' }, plain)).toBeTrue();
    expect(other({ mill: '' }, {}, plain)).toBeFalse();
  });
});

describe('otherGrinder', () => {
  const ON_NICHE = { mill: 'niche', method_of_preparation: 'espresso' };

  /** The grinder that a grind size is marked with in a brew on the DF64. */
  function markOf(origin: Origin | undefined, mill_burr = 'df64') {
    const draft: BrewDraft = {
      entry: 'new',
      values: {
        ...EMPTY_VALUES,
        mill: 'df64',
        mill_burr,
        method_of_preparation: 'v60',
        grind_size: '14',
      },
      origins: origin ? { grind_size: origin } : {},
    };
    return otherGrinder(draft, sources(df64({}, { installed_at: 400 })));
  }

  it('is the one that a grind size was set for, with its burrs', () => {
    expect(markOf({ kind: 'own', grindOf: ON_NICHE })).toEqual({
      mill: 'niche',
      mill_burr: undefined,
    });
    expect(
      markOf({
        kind: 'own',
        grindOf: { ...ON_NICHE, mill: 'df64', mill_burr: 'ssp' },
      }),
    ).toEqual({ mill: 'df64', mill_burr: 'ssp' });
  });

  it('is the same one wherever the grind size comes from', () => {
    const origins: Origin[] = [
      { kind: 'prefilled', rule: 'last-brew', brew: 'last', at: 1 },
      { kind: 'measured' },
      { kind: 'initial' },
    ];

    for (const origin of origins) {
      expect(markOf({ ...origin, grindOf: ON_NICHE })?.mill)
        .withContext(origin.kind)
        .toBe('niche');
    }
  });

  it('is none on the same grinder, whatever the method', () => {
    const grindOf = { ...ON_NICHE, mill: 'df64', mill_burr: 'df64' };

    expect(markOf({ kind: 'own', grindOf })).toBeUndefined();
    expect(markOf({ kind: 'own', grindOf }, 'ssp')).toEqual({
      mill: 'df64',
      mill_burr: 'df64',
    });
  });

  it('is none where neither names its burrs, whichever are in the grinder', () => {
    const grindOf = { ...ON_NICHE, mill: 'df64' };

    expect(markOf({ kind: 'own', grindOf }, '')).toBeUndefined();
  });

  it('is none for one that was taken over, which follows its grinder', () => {
    expect(markOf(undefined)).toBeUndefined();
    expect(markOf({ kind: 'measured' })).toBeUndefined();
    expect(
      markOf({ kind: 'prefilled', rule: 'last-brew', brew: 'last', at: 1 }),
    ).toBeUndefined();
  });

  it('is none for a field that was cleared', () => {
    expect(markOf({ kind: 'own', emptied: true })).toBeUndefined();
  });
});

describe('followingGrind', () => {
  it('is the grind size alone in a repeated brew', () => {
    expect(followingGrind('repeat')).toEqual(['grind_size']);
    expect(followingGrind('new')).toEqual([
      'grind_size',
      'mill_speed',
      'mill_feed',
      'mill_timer',
    ]);
  });
});

describe('grindLeftBehind', () => {
  const HERE = {
    mill: 'df64',
    mill_burr: 'df64',
    method_of_preparation: 'v60',
  };

  /** The settings that a brew on the DF64 is not to go on with. */
  function leftBy(
    grindOf: GrindGround | undefined,
    entry: BrewDraft['entry'] = 'new',
    origin: Origin = { kind: 'prefilled', rule: 'last-brew', brew: 'a', at: 1 },
  ) {
    const set: Origin = { ...origin, grindOf };
    return grindLeftBehind({
      entry,
      values: { ...EMPTY_VALUES, ...HERE, grind_size: '14', mill_speed: 900 },
      origins: { grind_size: set, mill_speed: set },
    });
  }

  it('has the bean feed among it, which means nothing on another grinder', () => {
    const set: Origin = {
      kind: 'prefilled',
      rule: 'last-brew',
      brew: 'a',
      at: 1,
      grindOf: { ...HERE, mill: 'niche' },
    };

    expect(
      grindLeftBehind({
        entry: 'new',
        values: { ...EMPTY_VALUES, ...HERE, mill_feed: 60 },
        origins: { mill_feed: set },
      }),
    ).toEqual(['mill_feed']);
  });

  it('is what was taken over for another grinder or for other burrs', () => {
    const all: GrindField[] = ['grind_size', 'mill_speed'];

    expect(leftBy({ ...HERE, mill: 'niche' })).toEqual(all);
    expect(leftBy({ ...HERE, mill_burr: 'ssp' })).toEqual(all);
    // The original burrs, named or not.
    expect(leftBy({ ...HERE, mill_burr: undefined })).toEqual([]);
    expect(leftBy(undefined)).toEqual([]);
  });

  it('is the grind size alone after another method and in a repeated brew', () => {
    const espresso = { ...HERE, method_of_preparation: 'espresso' };

    expect(leftBy(espresso)).toEqual(['grind_size']);
    expect(leftBy({ ...HERE, mill: 'niche' }, 'repeat')).toEqual([
      'grind_size',
    ]);
  });

  it('is nothing that was entered or that the form started with', () => {
    for (const kind of ['own', 'measured', 'initial'] as const) {
      expect(leftBy({ ...HERE, mill: 'niche' }, 'new', { kind }))
        .withContext(kind)
        .toEqual([]);
    }
  });
});

describe('grindChoice', () => {
  it('names the burrs of the brew, else those that are in its grinder', () => {
    const values = {
      ...EMPTY_VALUES,
      bean: 'kenya',
      mill: 'df64',
      method_of_preparation: 'v60',
    };
    const from = sources(df64({}, { installed_at: 400 }));
    const chosen = { group: 'kenya', mill: 'df64', preparation: 'v60' };

    expect(grindChoice({ ...values, mill_burr: 'df64' }, from)).toEqual({
      ...chosen,
      burr: 'df64',
    });
    expect(grindChoice(values, from)).toEqual({ ...chosen, burr: 'ssp' });
    expect(grindChoice({ ...values, mill: 'gone' }, from)).toEqual({
      ...chosen,
      mill: 'gone',
      burr: undefined,
    });
  });
});

describe('fittingGrind', () => {
  const ground = (mill_burr: string, at: number, grind_size: string) => ({
    ...brewOn(mill_burr, at),
    bean: 'kenya',
    method_of_preparation: 'v60',
    grind_size,
    mill_timer: 9,
    mill_timer_milliseconds: 500,
  });
  const from = sources(
    df64({}, { installed_at: 400 }),
    ground('df64', 300, '14'),
    ground('ssp', 400, '38'),
  );
  const choice = {
    ...EMPTY_VALUES,
    mill: 'df64',
    method_of_preparation: 'v60',
  };

  it('goes with the burrs a brew names, else with those in its grinder', () => {
    const sizeOn = (mill_burr?: string) =>
      fittingGrind({ ...choice, mill_burr }, from)('grind_size').values;

    expect(sizeOn('df64')).toEqual({ grind_size: '14' });
    expect(sizeOn('ssp')).toEqual({ grind_size: '38' });
    expect(sizeOn()).toEqual({ grind_size: '38' });
  });

  it('says where a value comes from, first of all from the same bean', () => {
    const timerOf = (bean: string) =>
      fittingGrind({ ...choice, bean }, from)('mill_timer');

    expect(timerOf('kenya')).toEqual({
      values: { mill_timer: 9, mill_timer_milliseconds: 500 },
      source: { rule: 'group-mill-preparation', brew: '400', at: 400 },
    });
    expect(timerOf('brazil').source).toEqual(
      jasmine.objectContaining({ rule: 'mill-preparation' }),
    );
  });

  it('is nothing with a preparation or a grinder without a brew', () => {
    const espresso = { ...choice, method_of_preparation: 'espresso' };

    expect(fittingGrind(espresso, from)('grind_size')).toBeUndefined();
    expect(
      fittingGrind({ ...choice, mill: 'niche' }, from)('grind_size'),
    ).toBeUndefined();
    expect(fittingGrind(choice, from)('mill_speed')).toBeUndefined();
  });
});
