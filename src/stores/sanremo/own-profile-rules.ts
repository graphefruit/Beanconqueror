import { IConfig } from '../../interfaces/objectConfig/iObjectConfig';
import { decodeSanremoProfile, packSanremoProfile } from './profile-codec';
import {
  hardenImportedSanremoProfile,
  lowerSanremoCeiling,
  SANREMO_MAX_PRESSURE,
  SanremoProfileProblem,
  validateSanremoProfile,
} from './profile-rules';
import {
  decodeBase64,
  decodeYmr1,
  encodeBase64Url,
  SanremoLinkError,
  SanremoRecipe,
  sharedSanremoLink,
} from './profile-share';

/**
 * The profiles a person keeps in BeanConqueror for the Sanremo YOU: their
 * own, copies of shipped ones and those from links or files. The profile is
 * stored packed, as links and the machine hold it, so it survives byte for
 * byte; the name is beside it, as the machine does not hold one.
 */
export interface SanremoOwnProfile {
  readonly config: IConfig;
  readonly kind: 'profile';
  readonly name: string;
  readonly author: string;
  readonly notes: string;
  readonly doseGrams: number | null;
  readonly brewTempC: number | null;
  /** The packed `profile_t` in base64url. */
  readonly data: string;
  /** Id of the shipped profile it was copied from, null for others. */
  readonly origin: string | null;
  /** bar × 10 of a ceiling above 9 bar that was lowered when it came in. */
  readonly ceilingLoweredFrom: number | null;
}

/** A free name: the name itself, or with " (2)", " (3)" … when taken. */
export function uniqueProfileName(
  name: string,
  taken: readonly string[],
): string {
  const base = name.trim();
  const used = new Set(taken.map((other) => other.trim().toLowerCase()));
  let candidate = base;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) {
    candidate = `${base} (${n})`;
  }
  return candidate;
}

/** A new entry for the storage, which gives it its uuid; never one that replaces another. */
export function newOwnProfile(
  recipe: SanremoRecipe,
  taken: readonly string[],
  from: { origin?: string; ceilingLoweredFrom?: number | null } = {},
): SanremoOwnProfile {
  return {
    config: { uuid: '', unix_timestamp: 0 },
    kind: 'profile',
    ...recipeFields({ ...recipe, name: uniqueProfileName(recipe.name, taken) }),
    origin: from.origin ?? null,
    ceilingLoweredFrom: from.ceilingLoweredFrom ?? null,
  };
}

/**
 * The entry with this recipe; uuid and origin stay. The mark of a lowered
 * ceiling stays only while the ceiling is still the 9 bar it was lowered to.
 */
export function withRecipe(
  entry: SanremoOwnProfile,
  recipe: SanremoRecipe,
): SanremoOwnProfile {
  return {
    ...entry,
    ...recipeFields(recipe),
    ceilingLoweredFrom:
      recipe.profile.pmax === SANREMO_MAX_PRESSURE
        ? entry.ceilingLoweredFrom
        : null,
  };
}

/** The recipe of a stored entry; null when its data does not read, so it is shown as damaged, not dropped. */
export function ownProfileRecipe(
  entry: SanremoOwnProfile,
): SanremoRecipe | null {
  const decoded = decodeSanremoProfile(decodeBase64(entry.data ?? '') ?? []);
  if ('error' in decoded) {
    return null;
  }
  return {
    name: entry.name,
    author: entry.author ?? '',
    notes: entry.notes ?? '',
    doseGrams: entry.doseGrams ?? null,
    brewTempC: entry.brewTempC ?? null,
    profile: decoded.profile,
  };
}

function recipeFields(recipe: SanremoRecipe) {
  return {
    name: recipe.name,
    author: recipe.author,
    notes: recipe.notes,
    doseGrams: recipe.doseGrams,
    brewTempC: recipe.brewTempC,
    data: encodeBase64Url(packSanremoProfile(recipe.profile)),
  };
}

const PROFILE_LINK =
  /^https:\/\/(?:www\.)?beanconqueror\.com\/app\/sanremo-you-profile\/?[#?]/i;

/** A profile link of BeanConqueror with data, handled before any other link. */
export function isSanremoProfileLink(url: unknown): boolean {
  return typeof url === 'string' && PROFILE_LINK.test(url.trim());
}

export type SanremoImport =
  | {
      readonly ok: true;
      readonly recipe: SanremoRecipe;
      /** bar × 10 of the ceiling in the link when it was above 9 bar. */
      readonly ceilingLoweredFrom: number | null;
      readonly controllerReset: boolean;
      /** What the machine would refuse; shown before saving. */
      readonly problems: readonly SanremoProfileProblem[];
    }
  | { readonly ok: false; readonly error: SanremoLinkError };

/**
 * A shared profile as it is saved: controller values of the factory, a
 * ceiling of at most 9 bar, and what would still keep it off the machine.
 */
export function readSanremoLink(text: string): SanremoImport {
  const decoded = decodeYmr1(text);
  if ('error' in decoded) {
    return { ok: false, error: decoded.error };
  }
  const hardened = hardenImportedSanremoProfile(decoded.recipe.profile);
  const ceiling = lowerSanremoCeiling(hardened.profile);
  return {
    ok: true,
    recipe: { ...decoded.recipe, profile: ceiling.profile },
    ceilingLoweredFrom: ceiling.ceilingLowered ? ceiling.originalCeiling : null,
    controllerReset: hardened.controllerReset,
    problems: validateSanremoProfile(ceiling.profile),
  };
}

const FILE_KIND = 'sanremo-you-profile';

/**
 * The file "Save as file" writes: readable JSON with the shared link. Android
 * hands it to the share sheet, so it holds no more than the link; the full
 * profile stays in the app and its backups.
 */
export function sanremoProfileFile(recipe: SanremoRecipe): string {
  return JSON.stringify(
    { kind: FILE_KIND, name: recipe.name, link: sharedSanremoLink(recipe) },
    null,
    2,
  );
}

/** Our file, or a text that is only a link or a YMR1 token. */
export function readSanremoProfileFile(text: string): SanremoImport {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) {
    return readSanremoLink(trimmed);
  }
  try {
    const link = (JSON.parse(trimmed) as { link?: unknown }).link;
    if (typeof link === 'string') {
      return readSanremoLink(link);
    }
  } catch {
    // Not JSON: told below like any other file that holds no profile.
  }
  return { ok: false, error: 'MAGIC' };
}
