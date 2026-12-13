import { decodeSanremoProfile, SanremoProfile } from './profile-codec';
import { lowerSanremoCeiling } from './profile-rules';
import { decodeBase64 } from './profile-share';

export type SanremoLibraryGroup =
  'builtin' | 'meticulous' | 'decent' | 'antigravity' | 'lever' | 'turbo';

/** id, name, group, short description, info, temperature °C × 10, packed profile in base64. */
export type SanremoLibraryRow = readonly [
  string,
  string,
  SanremoLibraryGroup,
  string | null,
  string | null,
  number | null,
  string,
];

export interface SanremoLibraryRecord {
  readonly id: string;
  readonly name: string;
  readonly group: SanremoLibraryGroup;
  readonly tag: string | null;
  readonly info: string | null;
  /** Only shown; no stage of a shipped profile sets a temperature. */
  readonly tempC: number | null;
  readonly profile: SanremoProfile;
}

export interface SanremoLibraryProfile extends SanremoLibraryRecord {
  /** The shipped ceiling was above 9.0 bar and is 9.0 bar here. */
  readonly ceilingLowered: boolean;
  /** bar × 10 as shipped. */
  readonly originalCeiling: number;
}

/** The profiles as shipped; a row that does not decode is a bug in the data and throws. */
export function sanremoLibraryRecords(
  rows: readonly SanremoLibraryRow[],
): SanremoLibraryRecord[] {
  return rows.map(([id, name, group, tag, info, temp10, packed]) => {
    const decoded = decodeSanremoProfile(decodeBase64(packed) ?? []);
    if ('error' in decoded) {
      throw new Error(`${id}: ${decoded.error}`);
    }
    return {
      id,
      name,
      group,
      tag,
      info,
      tempC: temp10 === null ? null : temp10 / 10,
      profile: decoded.profile,
    };
  });
}

/** What the library offers: every ceiling at most 9.0 bar, lowered ones marked. */
export function sanremoLibrary(
  rows: readonly SanremoLibraryRow[],
): SanremoLibraryProfile[] {
  return sanremoLibraryRecords(rows).map((record) => {
    const checked = lowerSanremoCeiling(record.profile);
    return {
      ...record,
      profile: checked.profile,
      ceilingLowered: checked.ceilingLowered,
      originalCeiling: checked.originalCeiling,
    };
  });
}

/** The data is a chunk of its own, so the app start does not carry it. */
export async function loadSanremoLibrary(): Promise<SanremoLibraryProfile[]> {
  const { SANREMO_LIBRARY_ROWS } = await import('./profile-library-data');
  return sanremoLibrary(SANREMO_LIBRARY_ROWS);
}
