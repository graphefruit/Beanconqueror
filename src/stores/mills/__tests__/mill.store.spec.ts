import { TestBed } from '@angular/core/testing';

import { Mill } from '../../../classes/mill/mill';
import { IMill } from '../../../interfaces/mill/iMill';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { ingestMill, MillStore, toLegacyMill } from '../mill.store';

describe('ingestMill', () => {
  it('fills in what an older stored grinder does not have, like the grinder storage', () => {
    const older = { name: 'Old', config: { uuid: 'a', unix_timestamp: 1 } };

    const mill = ingestMill(JSON.stringify(older));

    expect(mill).not.toBeInstanceOf(Mill);
    expect(mill).toEqual({
      name: 'Old',
      note: '',
      config: { uuid: 'a', unix_timestamp: 1 },
      finished: false,
      attachments: [],
      has_adjustable_speed: true,
      has_timer: true,
    } as IMill);
  });
});

describe('toLegacyMill', () => {
  it('hands legacy code a grinder it can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestMill(JSON.stringify({ name: 'Entry', attachments: ['a.jpg'] })),
    );

    const mill = toLegacyMill(entry);
    mill.attachments.push('b.jpg');
    mill.name = 'Changed';

    expect(mill).toBeInstanceOf(Mill);
    expect(mill.hasPhotos()).toBeTrue();
    expect(entry.name).toBe('Entry');
    expect(entry.attachments).toEqual(['a.jpg']);
  });
});

describe('MillStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIMillStorage, useValue: source }],
    });
  });

  it('reads the stored grinders and saves a change as a grinder', async () => {
    const store = TestBed.inject(MillStore);
    await source.load([{ name: 'One', config: { uuid: 'm1' } }]);

    expect(store.entries().map((mill) => mill.name)).toEqual(['One']);

    const saved = await store.update('m1', (mill) => {
      mill.finished = true;
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].finished).toBeTrue();
  });
});
