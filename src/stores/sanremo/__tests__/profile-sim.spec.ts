import { SanremoProfile } from '../profile-codec';
import { sanremoLibraryRecords } from '../profile-library';
import { SANREMO_LIBRARY_ROWS } from '../profile-library-data';
import { simulateSanremoProfile } from '../profile-sim';
import { sanremoTestProfile } from './sanremo-test-profiles';
import { SIM_PARITY } from './sim-parity.fixture';

describe('Sanremo profile preview (lc_v2_sim)', () => {
  it('matches the firmware simulator for all 58 profiles of the test data', () => {
    // The firmware is tested with the original ceilings, so the parity runs on the original bytes.
    const byId = new Map(
      sanremoLibraryRecords(SANREMO_LIBRARY_ROWS).map((record) => [
        record.id,
        record.profile,
      ]),
    );
    expect(SIM_PARITY.length).toBe(58);

    for (const expected of SIM_PARITY) {
      const profile = byId.get(expected.id);
      const curve = simulateSanremoProfile(profile);
      const n = curve.length;
      const p: number[] = [];
      const f: number[] = [];
      const starts: number[] = profile.stages.map((_, i) => (i === 0 ? 0 : 31));
      for (let k = 0; k < 32; k++) {
        const point = curve[Math.trunc((k * (n - 1)) / 31)];
        p.push(Math.min(254, Math.max(0, (point.pressure * 54) >> 8)));
        f.push(Math.min(254, Math.max(0, (point.flow * 81) >> 8)));
        if (starts[point.stage] === 31) {
          starts[point.stage] = k;
        }
      }

      expect(curve[n - 1].tenths)
        .withContext(expected.id)
        .toBe(expected.end10);
      expect(p)
        .withContext(expected.id)
        .toEqual([...expected.p]);
      expect(f)
        .withContext(expected.id)
        .toEqual([...expected.f]);
      expect(starts)
        .withContext(expected.id)
        .toEqual([...expected.sb]);
    }
  });

  it('runs in steps of 0.2 s and reports volume and weight', () => {
    const curve = simulateSanremoProfile({
      ...sanremoTestProfile(),
      maxTime: 600,
    });

    expect(curve[0].tenths).toBe(2);
    expect(curve[1].tenths).toBe(4);
    const last = curve[curve.length - 1];
    expect(last.volume).toBeGreaterThan(0);
    expect(last.weight).toBeGreaterThan(0);
  });

  it('stops at the final weight of stage 1', () => {
    const profile = sanremoTestProfile();
    const toWeight: SanremoProfile = {
      ...profile,
      maxVolume: 0,
      stages: [
        { ...profile.stages[0], opt16: 100, exits: [{ kind: 0, raw: 0 }] },
      ],
    };

    const curve = simulateSanremoProfile(toWeight);
    const last = curve[curve.length - 1];

    expect(last.weight).toBeGreaterThanOrEqual(1000);
    expect(curve[curve.length - 2].weight).toBeLessThan(1000);
  });

  it('shows 60 s without a time limit and at most 300 s with a longer one', () => {
    const profile = sanremoTestProfile();
    const endless: SanremoProfile = {
      ...profile,
      maxTime: 0,
      maxVolume: 0,
      stages: [
        {
          ...profile.stages[1],
          opt16: 0,
          exits: [
            { kind: 0, raw: 0 },
            { kind: 0, raw: 0 },
            { kind: 0, raw: 0 },
          ],
        },
      ],
    };

    const curve = simulateSanremoProfile(endless);

    expect(curve.length).toBe(300);
    expect(curve[curve.length - 1].tenths).toBe(600);

    const long = simulateSanremoProfile({ ...endless, maxTime: 6000 });
    expect(long.length).toBe(300);
    expect(long[long.length - 1].tenths).toBe(3000);
  });

  it('covers every end condition and the power mode', () => {
    const profile = sanremoTestProfile();
    const stage = (
      mode: number,
      kind: number,
      raw: number,
    ): SanremoProfile['stages'][number] => ({
      ...profile.stages[1],
      mode,
      target: mode === 2 ? 800 : 40,
      limit: mode === 0 ? 0 : 60,
      opt16: 0,
      exits: [
        { kind, raw },
        { kind: 1, raw: 100 },
        { kind: 0, raw: 0 },
      ],
    });
    const all: SanremoProfile = {
      ...profile,
      maxVolume: 0,
      maxTime: 0,
      stages: [
        { ...stage(0, 3, 30), opt16: 0, opt8: 0 },
        stage(0, 4, 50),
        stage(1, 5, 30),
        stage(1, 6, 10),
        stage(2, 2, 50),
        stage(2, 7, 300),
        stage(1, 8, 100),
        stage(0, 9, 400),
      ],
    };

    const curve = simulateSanremoProfile(all);

    expect(new Set(curve.map((point) => point.stage)).size).toBe(8);
    expect(curve.every((point) => point.pressure <= 900)).toBeTrue();
    expect(curve.every((point) => point.flow <= 800)).toBeTrue();
  });

  it('pours and pauses in turn in a pulse stage, below 0.3 bar', () => {
    const profile = sanremoTestProfile();
    const curve = simulateSanremoProfile({
      ...profile,
      pmax: 20,
      maxVolume: 0,
      maxTime: 300,
      stages: [
        {
          ...profile.stages[0],
          mode: 3,
          shape: 4,
          target: 40,
          ramp: 0,
          limit: 0,
          opt16: 0,
          exits: [{ kind: 0, raw: 0 }],
        },
      ],
    });
    const flowAt = (tenths: number) =>
      curve.find((point) => point.tenths === tenths + 2).flow;

    // 3 s of water without a value of its own, then 2 s of pause.
    expect(flowAt(0)).toBeGreaterThan(0);
    expect(flowAt(28)).toBeGreaterThan(0);
    expect(flowAt(30)).toBe(0);
    expect(flowAt(48)).toBe(0);
    expect(flowAt(50)).toBeGreaterThan(0);
    expect(curve.every((point) => point.pressure <= 30)).toBeTrue();
  });

  it('returns nothing for a profile without stages', () => {
    expect(
      simulateSanremoProfile({ ...sanremoTestProfile(), stages: [] }),
    ).toEqual([]);
  });
});
