import { DeepReadonly } from '../core/read-only';
import { SANREMO_PROFILE_MAGIC } from './profile-codec';
import { SanremoLibraryGroup, SanremoLibraryProfile } from './profile-library';
import { SanremoRecipe } from './profile-share';
import {
  SANREMO_KEY_SLOTS,
  SanremoSlotRecord,
  slotOccupant,
} from './slot-journal-rules';

/** Bibliothek groups in the order of the concept; the built-in ones have a section of their own. */
export const LIBRARY_GROUPS: readonly SanremoLibraryGroup[] = [
  'meticulous',
  'decent',
  'lever',
  'turbo',
  'antigravity',
];

/** How many built-in profiles the list shows before "All 11 built-in". */
const SHOWN_BUILTINS = 3;

/** A new profile the machine takes as it is: 9 bar for 30 s, stop at 60 s. */
export function newSanremoRecipe(name: string): SanremoRecipe {
  return {
    name,
    author: '',
    notes: '',
    doseGrams: null,
    brewTempC: null,
    profile: {
      magic: SANREMO_PROFILE_MAGIC,
      armed: 1,
      kff: 40,
      pmax: 90,
      maxVolume: 0,
      maxTime: 600,
      compliance: 8,
      kpP: 10,
      kiP: 64,
      kpF: 4,
      kiF: 12,
      stages: [
        {
          mode: 0,
          shape: 0,
          target: 90,
          ramp: 0,
          limit: 0,
          exits: [
            { kind: 1, raw: 300 },
            { kind: 0, raw: 0 },
            { kind: 0, raw: 0 },
          ],
          opt8: 0,
          opt16: 0,
        },
      ],
    },
  };
}

/** Built-in profile n lies on slot n until something else was sent there. */
export function builtinPlacements(
  index: number,
  slots: ReadonlyMap<number, SanremoSlotRecord>,
): { readonly slot: number; readonly changed: boolean }[] {
  return slotOccupant(slots, index, []).kind === 'builtin'
    ? [{ slot: index, changed: false }]
    : [];
}

/** The built-in profiles on a key first, then the others, three of them. */
export function shownBuiltins<T extends { readonly id: string }>(
  builtins: readonly T[],
  slots: ReadonlyMap<number, SanremoSlotRecord>,
): T[] {
  const onKey = (index: number) =>
    SANREMO_KEY_SLOTS.includes(index) &&
    builtinPlacements(index, slots).length > 0;
  const indexed = builtins.map((profile, index) => ({ profile, index }));
  return [
    ...indexed.filter(({ index }) => onKey(index)),
    ...indexed.filter(({ index }) => !onKey(index)),
  ]
    .slice(0, SHOWN_BUILTINS)
    .map(({ profile }) => profile);
}

/** The groups of the library with their size; empty groups are left out. */
export function libraryGroups(
  shipped: readonly { readonly group: SanremoLibraryGroup }[],
): { readonly group: SanremoLibraryGroup; readonly count: number }[] {
  return LIBRARY_GROUPS.map((group) => ({
    group,
    count: shipped.filter((profile) => profile.group === group).length,
  })).filter(({ count }) => count > 0);
}

/** A shipped profile as a recipe: no author and no dose, its info as notes. */
export function shippedRecipe(
  shipped: DeepReadonly<SanremoLibraryProfile>,
): SanremoRecipe {
  return {
    name: shipped.name,
    author: '',
    notes: shipped.info ?? '',
    doseGrams: null,
    brewTempC: shipped.tempC,
    profile: shipped.profile,
  };
}

/** The ceiling a shipped profile had before it was lowered; null when it was not. */
export function shippedCeilingLoweredFrom(
  shipped: DeepReadonly<SanremoLibraryProfile>,
): number | null {
  return shipped.ceilingLowered ? shipped.originalCeiling : null;
}

/** How many profiles are built in, own and in the library; none shipped before loading. */
export function profileCounts(
  shipped: readonly { readonly group: SanremoLibraryGroup }[] | undefined,
  own: number,
): {
  readonly builtin: number;
  readonly own: number;
  readonly library: number;
} {
  const builtin = (shipped ?? []).filter(
    (profile) => profile.group === 'builtin',
  ).length;
  return { builtin, own, library: (shipped?.length ?? 0) - builtin };
}

export interface SanremoSearchHit {
  readonly id: string;
  readonly name: string;
}

/** Own and shipped profiles whose name holds the query; nothing for an empty one. */
export function searchProfiles(
  own: readonly {
    readonly config: { readonly uuid: string };
    readonly name: string;
  }[],
  shipped: readonly { readonly id: string; readonly name: string }[],
  query: string,
): SanremoSearchHit[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === '') {
    return [];
  }
  const hits = (name: string) => name.toLowerCase().includes(wanted);
  return [
    ...own
      .filter((profile) => hits(profile.name))
      .map((profile) => ({ id: profile.config.uuid, name: profile.name })),
    ...shipped
      .filter((profile) => hits(profile.name))
      .map(({ id, name }) => ({ id, name })),
  ];
}

export type SanremoProfileSort = 'group' | 'name';

/** By name in the order of the language, or as stored. */
export function sortOwnProfiles<T extends { readonly name: string }>(
  own: readonly T[],
  sort: SanremoProfileSort,
): readonly T[] {
  return sort === 'name'
    ? [...own].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      )
    : own;
}
