import { Brew } from '../../../classes/brew/brew';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import {
  brewTime,
  hasActive,
  recentBrews,
  StoredBrew,
} from '../brew-overview-rules';

describe('brewTime', () => {
  it('is 0 for a brew without config or time', () => {
    expect(brewTime({})).toBe(0);
    expect(brewTime({ config: null })).toBe(0);
    expect(brewTime({ config: {} })).toBe(0);
    expect(brewTime({ config: { unix_timestamp: 42 } })).toBe(42);
  });
});

describe('recentBrews', () => {
  function stored(uuid: string, at: number, bean = 'a'): StoredBrew {
    const brew = new Brew();
    brew.bean = bean;
    brew.config.uuid = uuid;
    brew.config.unix_timestamp = at;
    return JSON.parse(JSON.stringify(brew)) as StoredBrew;
  }

  /** The dashboard of before: sort all brew instances, filter, take 10. */
  function legacyRecent(
    brews: readonly StoredBrew[],
    keep: (brew: StoredBrew) => boolean,
  ): string[] {
    const instances = brews.map((entry) => {
      const brew = new Brew();
      brew.initializeByObject(entry as unknown as IBrew);
      return brew;
    });
    return UIBrewHelper.sortBrews(instances)
      .filter((brew) => keep(brew as unknown as StoredBrew))
      .slice(0, 10)
      .map((brew) => brew.config.uuid);
  }

  const uuids = (brews: readonly StoredBrew[]) =>
    brews.map((brew) => (brew.config as { uuid: string }).uuid);

  it('matches the sorted list of before, ties in stored order', () => {
    // Times with many ties, in no order.
    const brews = Array.from({ length: 60 }, (_v, i) =>
      stored(`b${i}`, (i * 7919) % 13, i % 3 === 0 ? 'archived' : 'a'),
    );
    const keep = (brew: StoredBrew) => brew.bean !== 'archived';

    expect(uuids(recentBrews(brews, keep))).toEqual(legacyRecent(brews, keep));
    expect(uuids(recentBrews(brews, () => true))).toEqual(
      legacyRecent(brews, () => true),
    );
  });

  it('takes the brews in order when there are fewer than the limit', () => {
    const brews = [stored('old', 1), stored('new', 3), stored('mid', 2)];

    expect(uuids(recentBrews(brews, () => true))).toEqual([
      'new',
      'mid',
      'old',
    ]);
  });

  it('keeps only as many as asked for', () => {
    const brews = [stored('a', 1), stored('b', 2), stored('c', 3)];

    expect(uuids(recentBrews(brews, () => true, 2))).toEqual(['c', 'b']);
    expect(recentBrews(brews, () => true, 0)).toEqual([]);
  });

  it('asks only about the brews that are new enough', () => {
    const brews = Array.from({ length: 100 }, (_v, i) => stored(`b${i}`, -i));
    const keep = jasmine.createSpy('keep').and.returnValue(true);

    recentBrews(brews, keep);

    expect(keep).toHaveBeenCalledTimes(10);
  });
});

describe('hasActive', () => {
  it('is true with one current entry', () => {
    expect(hasActive([{ finished: true }, { finished: false }])).toBeTrue();
  });

  it('is false with archived entries only or none', () => {
    expect(hasActive([{ finished: true }])).toBeFalse();
    expect(hasActive([])).toBeFalse();
  });
});
