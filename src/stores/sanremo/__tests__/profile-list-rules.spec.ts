import { newOwnProfile } from '../own-profile-rules';
import { SanremoLibraryGroup, SanremoLibraryProfile } from '../profile-library';
import {
  builtinPlacements,
  libraryGroups,
  newSanremoRecipe,
  profileCounts,
  searchProfiles,
  shippedCeilingLoweredFrom,
  shippedRecipe,
  shownBuiltins,
  sortOwnProfiles,
} from '../profile-list-rules';
import { validateSanremoProfile } from '../profile-rules';
import { machineSlots, SanremoSlotRecord } from '../slot-journal-rules';
import { sanremoTestProfile } from './sanremo-test-profiles';

function shipped(id: string, name: string, group: SanremoLibraryGroup) {
  return { id, name, group };
}

const BUILTINS = Array.from({ length: 11 }, (_, n) =>
  shipped(`builtin-${n}`, `Built ${n}`, 'builtin'),
);

function sent(slot: number): SanremoSlotRecord {
  return {
    config: { uuid: `s${slot}`, unix_timestamp: 1 },
    kind: 'slot',
    machine: 'you',
    slot,
    state: 'sent',
    profile: 'own',
    name: 'Own',
    data: 'x',
    at: 1,
  };
}

describe('Sanremo profile list', () => {
  it('starts a new profile the machine takes: one stage of 9 bar', () => {
    const recipe = newSanremoRecipe('Neues Profil');

    expect(recipe.name).toBe('Neues Profil');
    expect(recipe.profile.stages.length).toBe(1);
    expect(recipe.profile.stages[0].target).toBe(90);
    expect(validateSanremoProfile(recipe.profile)).toEqual([]);
  });

  it('places a built-in profile on its slot until something else was sent there', () => {
    const slots = machineSlots([sent(5)], 'you');

    expect(builtinPlacements(0, slots)).toEqual([{ slot: 0, changed: false }]);
    expect(builtinPlacements(5, slots)).toEqual([]);
  });

  it('shows three built-in profiles, those on the keys first', () => {
    const slots = machineSlots([sent(5)], 'you');

    expect(shownBuiltins(BUILTINS, slots).map((p) => p.id)).toEqual([
      'builtin-0',
      'builtin-10',
      'builtin-1',
    ]);
  });

  it('counts the library by group in the order of the concept', () => {
    expect(
      libraryGroups([
        ...BUILTINS,
        shipped('p1', 'A', 'turbo'),
        shipped('p2', 'B', 'meticulous'),
        shipped('p3', 'C', 'meticulous'),
      ]),
    ).toEqual([
      { group: 'meticulous', count: 2 },
      { group: 'turbo', count: 1 },
    ]);
  });

  it('counts the built-in, own and library profiles for the machine page', () => {
    expect(
      profileCounts(
        [
          ...BUILTINS,
          shipped('a', 'Lever', 'lever'),
          shipped('b', 'Bloom', 'decent'),
        ],
        3,
      ),
    ).toEqual({ builtin: 11, own: 3, library: 2 });
    // Not loaded yet: nothing shipped is counted.
    expect(profileCounts(undefined, 0)).toEqual({
      builtin: 0,
      own: 0,
      library: 0,
    });
  });

  it('finds profiles by a part of their name, whatever the case', () => {
    const own = [
      {
        ...newOwnProfile(
          { ...newSanremoRecipe('Blooming'), profile: sanremoTestProfile() },
          [],
        ),
        config: { uuid: 'o', unix_timestamp: 1 },
      },
    ];
    const found = searchProfiles(
      own,
      [shipped('p', 'Slow Bloom', 'decent')],
      ' bloom ',
    );

    expect(found.map((hit) => hit.id)).toEqual(['o', 'p']);
    expect(searchProfiles(own, [], '')).toEqual([]);
  });

  it('sorts own profiles by name or keeps the stored order', () => {
    const own = ['b', 'A', 'c'].map((name) => ({ name }));

    expect(sortOwnProfiles(own, 'name').map((p) => p.name)).toEqual([
      'A',
      'b',
      'c',
    ]);
    expect(sortOwnProfiles(own, 'group')).toBe(own);
  });

  describe('a shipped profile as a recipe', () => {
    const shipped: SanremoLibraryProfile = {
      id: 'decent-1',
      name: 'Blooming',
      group: 'decent',
      tag: null,
      info: 'Slow start',
      tempC: 93,
      profile: sanremoTestProfile(),
      ceilingLowered: true,
      originalCeiling: 120,
    };

    it('takes name, info, temperature and profile, without author or dose', () => {
      expect(shippedRecipe(shipped)).toEqual({
        name: 'Blooming',
        author: '',
        notes: 'Slow start',
        doseGrams: null,
        brewTempC: 93,
        profile: shipped.profile,
      });
      expect(shippedRecipe({ ...shipped, info: null }).notes).toBe('');
    });

    it('names the ceiling it had only when it was lowered', () => {
      expect(shippedCeilingLoweredFrom(shipped)).toBe(120);
      expect(
        shippedCeilingLoweredFrom({ ...shipped, ceilingLowered: false }),
      ).toBeNull();
    });
  });
});
