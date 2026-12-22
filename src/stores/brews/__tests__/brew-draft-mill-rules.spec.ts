import { IMillBurr } from '../../../interfaces/mill/iMill';
import { BurrMill } from '../../mills/burr-rules';
import { burrOf, MillSources, takenMill } from '../brew-draft-mill-rules';
import { prefillIndex } from '../brew-prefill-index';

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

  it('gives a new brew the burrs used, installed or added last', () => {
    const taken = (mill: BurrMill, ...later: object[]) =>
      takenMill(ON_BASE, 'new', sources(mill, ON_BASE, ...later));

    expect(taken(df64())).toEqual({ mill: 'df64', mill_burr: 'df64' });
    expect(taken(df64(), brewOn('ssp', 400)).mill_burr).toBe('ssp');
    expect(taken(df64({}, { installed_at: 400 })).mill_burr).toBe('ssp');
    expect(
      taken(df64({}, { config: { uuid: 'ssp', unix_timestamp: 400 } }))
        .mill_burr,
    ).toBe('ssp');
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

describe('burrOf', () => {
  it('is the burrs a brew names, else those in its grinder', () => {
    const from = sources(df64(), brewOn('ssp', 400));

    expect(burrOf(brewOn('df64', 1), from)).toBe('df64');
    expect(burrOf(brewOn(undefined, 1), from)).toBe('ssp');
    expect(burrOf({ mill: 'gone' }, from)).toBeUndefined();
  });
});
