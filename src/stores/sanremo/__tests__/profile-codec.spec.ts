import {
  decodeSanremoProfile,
  encodeSanremoProfile,
  packSanremoProfile,
  SANREMO_EXIT,
  SANREMO_PROFILE_SIZE,
  SanremoProfile,
} from '../profile-codec';
import { sanremoTestProfile } from './sanremo-test-profiles';

describe('Sanremo profile codec', () => {
  it('writes the header and stages little-endian at the firmware offsets', () => {
    const bytes = encodeSanremoProfile(sanremoTestProfile());

    expect(bytes.length).toBe(SANREMO_PROFILE_SIZE);
    expect(Array.from(bytes.slice(0, 16))).toEqual([
      0x56, 2, 1, 40, 90, 0, 36, 0, 0xb0, 0x04, 8, 0, 10, 64, 4, 12,
    ]);
    // Stage 1: pressure, linear, 9.0 bar, ramp 4.0 s, max flow 4.0 ml/s,
    // exits time 30 s and total volume 36.0 ml, lead 0.5 s, final weight 36.0 g.
    expect(Array.from(bytes.slice(16, 36))).toEqual([
      0, 1, 90, 0, 40, 0, 40, 0, 1, 7, 0, 5, 44, 1, 104, 1, 0, 0, 104, 1,
    ]);
    // Stage 2 at 36: flow with its own temperature 93.0 °C at byte 18 of the stage.
    expect(bytes[36]).toBe(1);
    expect(bytes[36 + 18] | (bytes[36 + 19] << 8)).toBe(930);
    expect(bytes.slice(56).every((value) => value === 0)).toBeTrue();
  });

  it('reads back exactly what it wrote', () => {
    const profile = sanremoTestProfile();
    const decoded = decodeSanremoProfile(encodeSanremoProfile(profile));

    expect(decoded).toEqual({ ok: true, profile });
  });

  it('reads the packed form of the flash and the full image alike', () => {
    const profile = sanremoTestProfile();
    const packed = packSanremoProfile(profile);

    expect(packed.length).toBe(16 + 2 * 20);
    expect(decodeSanremoProfile(packed)).toEqual({ ok: true, profile });
  });

  it('keeps an unknown end condition instead of turning it into none', () => {
    const bytes = encodeSanremoProfile(sanremoTestProfile());
    bytes[16 + 10] = 12;

    const decoded = decodeSanremoProfile(bytes);

    expect(decoded.ok && decoded.profile.stages[0].exits[2].kind).toBe(12);
  });

  it('refuses data that is too short or no profile', () => {
    const bytes = encodeSanremoProfile(sanremoTestProfile());

    expect(decodeSanremoProfile(bytes.slice(0, 10))).toEqual({
      ok: false,
      error: 'TRUNCATED',
    });
    expect(decodeSanremoProfile(bytes.slice(0, 40))).toEqual({
      ok: false,
      error: 'TRUNCATED',
    });
    const wrongMagic = Uint8Array.from(bytes);
    wrongMagic[0] = 0x55;
    expect(decodeSanremoProfile(wrongMagic)).toEqual({
      ok: false,
      error: 'NOT_A_PROFILE',
    });
    const noStages = Uint8Array.from(bytes);
    noStages[1] = 0;
    expect(decodeSanremoProfile(noStages)).toEqual({
      ok: false,
      error: 'NOT_A_PROFILE',
    });
    noStages[1] = 13;
    expect(decodeSanremoProfile(noStages)).toEqual({
      ok: false,
      error: 'NOT_A_PROFILE',
    });
  });

  it('refuses to write what does not fit instead of cutting it', () => {
    const profile = sanremoTestProfile();
    const tooMany: SanremoProfile = {
      ...profile,
      stages: Array.from({ length: 13 }, () => profile.stages[0]),
    };
    const tooBig: SanremoProfile = { ...profile, maxVolume: 70000 };
    const fourExits: SanremoProfile = {
      ...profile,
      stages: [
        {
          ...profile.stages[0],
          exits: [
            ...profile.stages[0].exits,
            { kind: SANREMO_EXIT.time, raw: 1 },
          ],
        },
      ],
    };

    expect(() => encodeSanremoProfile(tooMany)).toThrowError(RangeError);
    expect(() => encodeSanremoProfile(tooBig)).toThrowError(RangeError);
    expect(() => encodeSanremoProfile(fourExits)).toThrowError(RangeError);
  });

  it('fills missing end conditions with none', () => {
    const profile = sanremoTestProfile();
    const oneExit: SanremoProfile = {
      ...profile,
      stages: [{ ...profile.stages[0], exits: [{ kind: 1, raw: 100 }] }],
    };

    const decoded = decodeSanremoProfile(encodeSanremoProfile(oneExit));

    expect(decoded.ok && decoded.profile.stages[0].exits).toEqual([
      { kind: 1, raw: 100 },
      { kind: 0, raw: 0 },
      { kind: 0, raw: 0 },
    ]);
  });
});
