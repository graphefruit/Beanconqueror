import { TestBed } from '@angular/core/testing';

import { Brew } from '../../classes/brew/brew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { UIBrewHelper } from '../uiBrewHelper';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIStorage } from '../uiStorage';

const stored = (uuid: string, at: number, rating = 0) => ({
  config: { uuid, unix_timestamp: at },
  rating,
});

describe('UIBrewStorage.getAllEntries', () => {
  let brews: UIBrewStorage;

  beforeEach(async () => {
    const data: Record<string, unknown> = {
      // Not in the order of time, as after an import or a changed date.
      BREWS: [
        stored('b', 300, 4),
        stored('a', 100, 4),
        stored('c', 300, 5),
        stored('d', 200, 4),
      ],
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIStorage,
          useValue: {
            get: (key: string) => Promise.resolve(data[key] ?? null),
            getOrFail: (key: string) => Promise.resolve(data[key] ?? null),
            set: () => Promise.resolve(true),
          },
        },
      ],
    });
    brews = TestBed.inject(UIBrewStorage);
    await brews.initializeStorage();
  });

  const uuids = () => brews.getAllEntries().map((brew) => brew.config.uuid);

  it('gives the brews newest first, of the same time in stored order', () => {
    expect(uuids()).toEqual(['b', 'c', 'd', 'a']);
  });

  it('gives the order the Home tab used to leave behind', () => {
    // Built in stored order, the Home tab sorted this shared list oldest first
    // (last brew) and then newest first (newest brews).
    const inStoredOrder = brews.getRawEntries().map((entry) => {
      const brew = new Brew();
      brew.initializeByObject(entry as IBrew);
      return brew;
    });
    const legacy = UIBrewHelper.sortBrews(
      inStoredOrder.sort(
        (a, b) => a.config.unix_timestamp - b.config.unix_timestamp,
      ),
    ).map((brew) => brew.config.uuid);

    expect(uuids()).toEqual(legacy);
  });

  it('leaves the newest first among equal ratings when the brew list sorts a copy', () => {
    const byRating = () =>
      [...brews.getAllEntries()]
        .sort((a, b) => a.rating - b.rating)
        .map((brew) => brew.config.uuid);

    expect(byRating()).toEqual(['b', 'd', 'a', 'c']);
  });
});
