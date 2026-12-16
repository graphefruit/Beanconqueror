import { TestBed } from '@angular/core/testing';

import { Water } from '../../../classes/water/water';
import { IWater } from '../../../interfaces/water/iWater';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { ingestWater, toLegacyWater, WaterStore } from '../water.store';

describe('ingestWater', () => {
  it('fills in what an older stored water does not have, like the water storage', () => {
    const older = { name: 'Old', calcium: 12, config: { uuid: 'a' } };

    const water = ingestWater(JSON.stringify(older));

    expect(water).not.toBeInstanceOf(Water);
    const legacy = new Water();
    legacy.initializeByObject(older as unknown as IWater);
    expect(water).toEqual(JSON.parse(JSON.stringify(legacy)) as IWater);
    expect(water.type).toBe('CUSTOM_WATER' as IWater['type']);
    expect(water.calcium).toBe(12);
  });
});

describe('toLegacyWater', () => {
  it('hands legacy code a water it can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestWater(JSON.stringify({ name: 'Entry', attachments: ['a.jpg'] })),
    );

    const water = toLegacyWater(entry);
    water.attachments.push('b.jpg');
    water.name = 'Changed';

    expect(water).toBeInstanceOf(Water);
    expect(water.hasPhotos()).toBeTrue();
    expect(entry.name).toBe('Entry');
    expect(entry.attachments).toEqual(['a.jpg']);
  });
});

describe('WaterStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIWaterStorage, useValue: source }],
    });
  });

  it('reads the stored waters and saves a change as a water', async () => {
    const store = TestBed.inject(WaterStore);
    await source.load([{ name: 'One', config: { uuid: 'w1' } }]);

    expect(store.entries().map((water) => water.name)).toEqual(['One']);

    const saved = await store.update('w1', (water) => {
      water.finished = true;
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].finished).toBeTrue();
  });
});
