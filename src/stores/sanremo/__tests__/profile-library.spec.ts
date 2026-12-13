import { encodeSanremoProfile } from '../profile-codec';
import {
  loadSanremoLibrary,
  sanremoLibrary,
  sanremoLibraryRecords,
  SanremoLibraryRow,
} from '../profile-library';
import { SANREMO_LIBRARY_ROWS } from '../profile-library-data';
import { validateSanremoProfile } from '../profile-rules';
import { encodeBase64Url } from '../profile-share';
import { sanremoTestProfile } from './sanremo-test-profiles';

describe('Sanremo profile library', () => {
  it('ships the 11 built-in profiles and the 45 presets in their groups', () => {
    const records = sanremoLibraryRecords(SANREMO_LIBRARY_ROWS);
    const count = (group: string) =>
      records.filter((record) => record.group === group).length;

    expect(records.length).toBe(56);
    expect(count('builtin')).toBe(11);
    expect(count('meticulous')).toBe(11);
    expect(count('decent')).toBe(14);
    expect(count('antigravity')).toBe(4);
    expect(count('lever')).toBe(10);
    expect(count('turbo')).toBe(6);
    expect(new Set(records.map((record) => record.id)).size).toBe(56);
  });

  it('decodes the built-ins as the firmware holds them', () => {
    const records = sanremoLibraryRecords(SANREMO_LIBRARY_ROWS);
    const damian = records[0];

    expect(damian.id).toBe('builtin-0');
    expect(damian.name).toBe('Damian LRv3');
    expect(damian.tempC).toBeNull();
    expect(damian.profile.pmax).toBe(100);
    expect(damian.profile.maxVolume).toBe(104);
    expect(damian.profile.maxTime).toBe(1200);
    expect(damian.profile.stages[0]).toEqual(
      jasmine.objectContaining({ mode: 0, target: 20, limit: 80 }),
    );
    expect(damian.profile.stages[0].exits[0]).toEqual({ kind: 1, raw: 20 });
    expect(
      records.slice(0, 11).map((record) => record.profile.stages.length),
    ).toEqual([8, 2, 3, 3, 4, 4, 2, 2, 4, 4, 4]);
  });

  it('keeps the texts and the temperature of a preset', () => {
    const substance = sanremoLibraryRecords(SANREMO_LIBRARY_ROWS).find(
      (record) => record.id === 'preset-0',
    );

    expect(substance.name).toBe('Substance');
    expect(substance.group).toBe('meticulous');
    expect(substance.tag).toBe('Light-Med | Modern | 1:2.5');
    expect(substance.info.length).toBeGreaterThan(0);
    expect(substance.tempC).toBe(93);
  });

  it('lowers every ceiling above 9.0 bar to 9.0 bar and marks it', () => {
    const library = sanremoLibrary(SANREMO_LIBRARY_ROWS);
    const lowered = library.filter((entry) => entry.ceilingLowered);

    expect(library.every((entry) => entry.profile.pmax <= 90)).toBeTrue();
    expect(
      library.every(
        (entry) => validateSanremoProfile(entry.profile).length === 0,
      ),
    ).toBeTrue();
    expect(lowered.length).toBeGreaterThan(11);
    expect(lowered.every((entry) => entry.originalCeiling > 90)).toBeTrue();
    const turbo = library.find((entry) => entry.id === 'preset-22');
    expect(turbo.ceilingLowered).toBeFalse();
    expect(turbo.profile.pmax).toBe(40);
  });

  it('loads the library only when it is asked for', async () => {
    const library = await loadSanremoLibrary();

    expect(library.length).toBe(56);
    expect(library[0].profile.pmax).toBe(90);
  });

  it('refuses a damaged row instead of shipping a broken profile', () => {
    const broken: SanremoLibraryRow = [
      'preset-x',
      'Broken',
      'turbo',
      null,
      null,
      null,
      encodeBase64Url(encodeSanremoProfile(sanremoTestProfile()).slice(0, 20)),
    ];

    expect(() => sanremoLibraryRecords([broken])).toThrowError(
      /preset-x: TRUNCATED/,
    );
  });
});
