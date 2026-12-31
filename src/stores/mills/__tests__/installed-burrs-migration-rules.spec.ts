import { IMillBurr } from '../../../interfaces/mill/iMill';
import { installedBurr } from '../burr-rules';
import { keepInstalledBurrs } from '../installed-burrs-migration-rules';

interface StoredMill {
  config: { uuid: string; unix_timestamp: number };
  burrs?: IMillBurr[];
}

function burr(
  uuid: string,
  at: number,
  fields: Partial<IMillBurr> = {},
): IMillBurr {
  return {
    config: { uuid, unix_timestamp: at },
    name: uuid,
    archived: false,
    ...fields,
  };
}

const mill = (...burrs: IMillBurr[]): StoredMill => ({
  config: { uuid: 'df64', unix_timestamp: 100 },
  burrs,
});

const brew = (at: number, mill_burr?: string) => ({
  config: { uuid: `b${at}`, unix_timestamp: at },
  mill: 'df64',
  ...(mill_burr ? { mill_burr } : {}),
});

/** The uuid of the burrs installed after the update, and what it wrote. */
function updated(entry: StoredMill, ...brews: object[]) {
  const kept = keepInstalledBurrs([entry], brews);
  return {
    kept,
    installed: installedBurr(entry)?.config.uuid,
    times: entry.burrs?.map((one) => one.installed_at),
  };
}

describe('keepInstalledBurrs', () => {
  it('writes nothing where the same burrs stay installed', () => {
    expect(
      updated(mill(burr('df64', 100), burr('ssp', 200)), brew(300)),
    ).toEqual({ kept: 0, installed: 'df64', times: [undefined, undefined] });
    expect(
      updated(mill(burr('df64', 100), burr('ssp', 200, { installed_at: 250 }))),
    ).toEqual({ kept: 0, installed: 'ssp', times: [undefined, 250] });
  });

  it('stores the burrs used or added last, with the time they won with', () => {
    expect(
      updated(mill(burr('df64', 100), burr('ssp', 200)), brew(300, 'ssp')),
    ).toEqual({ kept: 1, installed: 'ssp', times: [undefined, 300] });
    expect(updated(mill(burr('df64', 100), burr('ssp', 200)))).toEqual({
      kept: 1,
      installed: 'ssp',
      times: [undefined, 200],
    });
    expect(
      updated(
        mill(
          burr('df64', 100),
          burr('ssp', 200, { installed_at: 250 }),
          burr('mp', 210),
        ),
        brew(400),
      ),
    ).toEqual({ kept: 1, installed: 'df64', times: [400, 250, undefined] });
  });

  it('counts other burrs before the base burrs at the same time', () => {
    expect(updated(mill(burr('df64', 100), burr('ssp', 100))).installed).toBe(
      'ssp',
    );
  });

  it('keeps them installed when archived burrs are restored later', () => {
    for (const installed_at of [undefined, 900]) {
      const entry = mill(
        burr('df64', 100, { archived: true, installed_at }),
        burr('ssp', 200),
      );
      expect(updated(entry, brew(300, 'ssp')).installed).toBe('ssp');

      entry.burrs[0].archived = false;

      expect(installedBurr(entry)?.config.uuid).toBe('ssp');
      expect(entry.burrs[1].installed_at).toBe(installed_at ? 901 : 300);
    }
  });

  it('changes nothing when it runs again', () => {
    const entry = mill(
      burr('df64', 100, { installed_at: 150 }),
      burr('ssp', 200),
    );
    keepInstalledBurrs([entry], [brew(300, 'ssp')]);
    const once = structuredClone(entry);

    expect(keepInstalledBurrs([entry], [brew(300, 'ssp')])).toBe(0);
    expect(entry).toEqual(once);
  });

  it('reads old times in milliseconds and damaged grinders, burrs and times', () => {
    const entry = mill(
      burr('df64', 1_600_000_000),
      null,
      burr('ssp', 1_600_000_100, {
        installed_at: 'x' as unknown as number,
      }),
    );
    const damaged = [null, 'x', {}, { config: null, burrs: [] }, mill()];

    expect(
      keepInstalledBurrs(
        [...damaged, entry],
        [null, { ...brew(1_700_000_000_000, 'ssp') }],
      ),
    ).toBe(1);

    expect(entry.burrs[2].installed_at).toBe(1_700_000_000);
    expect(entry.burrs[1]).toBeNull();
  });

  it('leaves grinders with fewer than two burrs or only archived ones alone', () => {
    for (const entry of [
      { ...mill(), burrs: undefined },
      mill(burr('ssp', 1)),
      mill(
        burr('df64', 100, { archived: true }),
        burr('ssp', 200, { archived: true }),
      ),
    ]) {
      const before = structuredClone(entry);
      expect(keepInstalledBurrs([entry], [brew(300, 'ssp')])).toBe(0);
      expect(entry).toEqual(before);
    }
  });
});
