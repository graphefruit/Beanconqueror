import {
  isSanremoProfileLink,
  newOwnProfile,
  ownProfileRecipe,
  readSanremoLink,
  readSanremoProfileFile,
  SanremoOwnProfile,
  sanremoProfileFile,
  uniqueProfileName,
  withRecipe,
} from '../own-profile-rules';
import { encodeSanremoProfile } from '../profile-codec';
import { encodeYmr1, sanremoProfileLink } from '../profile-share';
import { sanremoTestProfile } from './sanremo-test-profiles';

const RECIPE = {
  name: 'Blooming 18 g',
  author: '',
  notes: '',
  doseGrams: 18,
  brewTempC: null,
  profile: sanremoTestProfile(),
};

describe('Own Sanremo profiles', () => {
  it('keeps a free name and counts up a taken one, whatever its case', () => {
    expect(uniqueProfileName(' Turbo ', ['Lever'])).toBe('Turbo');
    expect(uniqueProfileName('Blooming 18 g', ['blooming 18 g'])).toBe(
      'Blooming 18 g (2)',
    );
    expect(
      uniqueProfileName('Blooming 18 g', [
        'Blooming 18 g',
        'Blooming 18 g (2)',
      ]),
    ).toBe('Blooming 18 g (3)');
  });

  it('stores a recipe as a new entry with the packed profile and reads it back', () => {
    const entry = newOwnProfile(RECIPE, ['Blooming 18 g'], {
      origin: 'preset-0',
      ceilingLoweredFrom: 100,
    });

    expect(entry.kind).toBe('profile');
    expect(entry.config.uuid).toBe('');
    expect(entry.name).toBe('Blooming 18 g (2)');
    expect(entry.origin).toBe('preset-0');
    expect(entry.ceilingLoweredFrom).toBe(100);
    const read = ownProfileRecipe(entry);
    expect(read?.name).toBe('Blooming 18 g (2)');
    expect(read?.doseGrams).toBe(18);
    expect(Array.from(encodeSanremoProfile(read.profile))).toEqual(
      Array.from(encodeSanremoProfile(RECIPE.profile)),
    );
  });

  it('reads no recipe from a damaged entry instead of throwing', () => {
    const broken = {
      ...newOwnProfile(RECIPE, []),
      data: 'AAAA',
    } as SanremoOwnProfile;

    expect(ownProfileRecipe(broken)).toBeNull();
  });

  it('changes name and profile of an entry and keeps its uuid', () => {
    const entry = {
      ...newOwnProfile(RECIPE, []),
      config: { uuid: 'u1', unix_timestamp: 1 },
    };
    const changed = withRecipe(entry, {
      ...RECIPE,
      name: 'Turbo',
      profile: { ...RECIPE.profile, pmax: 60 },
    });

    expect(changed.config.uuid).toBe('u1');
    expect(changed.name).toBe('Turbo');
    expect(ownProfileRecipe(changed).profile.pmax).toBe(60);
  });

  it('keeps the mark of a lowered ceiling only while the ceiling stays at 9 bar', () => {
    const entry = {
      ...newOwnProfile(RECIPE, [], { ceilingLoweredFrom: 120 }),
      config: { uuid: 'u1', unix_timestamp: 1 },
    };

    expect(withRecipe(entry, { ...RECIPE, name: 'Turbo' }).ceilingLoweredFrom)
      .withContext('other change')
      .toBe(120);
    expect(
      withRecipe(entry, { ...RECIPE, profile: { ...RECIPE.profile, pmax: 75 } })
        .ceilingLoweredFrom,
    )
      .withContext('ceiling changed')
      .toBeNull();
  });
});

describe('Sanremo profile links and files', () => {
  const link = sanremoProfileLink(encodeYmr1(RECIPE));

  it('tells a profile link of BeanConqueror apart from other links', () => {
    expect(isSanremoProfileLink(link)).toBeTrue();
    expect(
      isSanremoProfileLink(
        'https://www.beanconqueror.com/app/sanremo-you-profile?d=YMR1',
      ),
    ).toBeTrue();
    expect(
      isSanremoProfileLink(
        'https://beanconqueror.com/app/sanremo-you-profile/',
      ),
    ).toBeFalse();
    expect(isSanremoProfileLink('https://beanconqueror.com/?qr=1')).toBeFalse();
    expect(isSanremoProfileLink(undefined)).toBeFalse();
  });

  it('lowers a ceiling above 9 bar, resets the controller and says so', () => {
    const shared = sanremoProfileLink(
      encodeYmr1({
        ...RECIPE,
        profile: { ...RECIPE.profile, pmax: 100, kpP: 99 },
      }),
    );
    const read = readSanremoLink(shared);

    expect(read.ok).toBeTrue();
    if (read.ok) {
      expect(read.recipe.profile.pmax).toBe(90);
      expect(read.recipe.profile.kpP).toBe(10);
      expect(read.ceilingLoweredFrom).toBe(100);
      expect(read.controllerReset).toBeTrue();
      expect(read.problems).toEqual([]);
    }
  });

  it('names what the machine would refuse, so nothing is saved unseen', () => {
    const shared = sanremoProfileLink(
      encodeYmr1({
        ...RECIPE,
        profile: {
          ...RECIPE.profile,
          stages: [
            {
              ...RECIPE.profile.stages[0],
              exits: [
                { kind: 12, raw: 1 },
                { kind: 0, raw: 0 },
                { kind: 0, raw: 0 },
              ],
            },
          ],
        },
      }),
    );
    const read = readSanremoLink(shared);

    expect(read.ok).toBeTrue();
    if (read.ok) {
      expect(read.problems).toEqual([{ code: 'EXIT_KIND', stage: 1 }]);
      expect(read.ceilingLoweredFrom).toBeNull();
    }
  });

  it('reports a damaged link with the reason', () => {
    const damaged = link.slice(0, -3) + (link.endsWith('A') ? 'BBB' : 'AAA');

    expect(readSanremoLink(damaged)).toEqual({ ok: false, error: 'CHECKSUM' });
  });

  it('writes a file that reads back to the same recipe', () => {
    const file = sanremoProfileFile(RECIPE);
    const read = readSanremoProfileFile(file);

    expect(JSON.parse(file)).toEqual(
      jasmine.objectContaining({ name: 'Blooming 18 g', link }),
    );
    expect(read.ok && read.recipe.name).toBe('Blooming 18 g');
  });

  it('keeps author and notes out of the file, which is shared like the link', () => {
    const read = readSanremoProfileFile(
      sanremoProfileFile({
        ...RECIPE,
        author: 'Anna Example',
        notes: 'For Max.',
      }),
    );

    expect(read.ok && read.recipe).toEqual(
      jasmine.objectContaining({
        name: 'Blooming 18 g',
        author: '',
        notes: '',
      }),
    );
  });

  it('reads a file that holds only a link and refuses anything else', () => {
    expect(readSanremoProfileFile(link + '\n').ok).toBeTrue();
    expect(readSanremoProfileFile('{"name":"x"}')).toEqual({
      ok: false,
      error: 'MAGIC',
    });
    expect(readSanremoProfileFile('{broken')).toEqual({
      ok: false,
      error: 'MAGIC',
    });
  });
});
