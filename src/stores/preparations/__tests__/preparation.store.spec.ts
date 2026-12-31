import { TestBed } from '@angular/core/testing';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { fieldsOverview } from '../fields-overview-rules';
import {
  ingestPreparation,
  PreparationStore,
  toLegacyPreparation,
} from '../preparation.store';

describe('ingestPreparation', () => {
  it('fills in what an older stored method does not have, like the method storage', () => {
    const older = {
      name: 'Old',
      type: 'V60',
      config: { uuid: 'a', unix_timestamp: 1 },
    };

    const preparation = ingestPreparation(JSON.stringify(older));

    expect(preparation).not.toBeInstanceOf(Preparation);
    const legacy = new Preparation();
    legacy.initializeByObject(JSON.parse(JSON.stringify(older)));
    expect(JSON.parse(JSON.stringify(preparation))).toEqual(
      JSON.parse(JSON.stringify(legacy)),
    );
    expect(preparation.tools).toEqual([]);
    expect(preparation.connectedPreparationDevice.type).toBe('NONE');
    expect(preparation.connectedPreparationDevice.customParams).toEqual({});
  });
  it('reads a name an older version stored as a number or not at all as text, without changing what is stored', () => {
    const stored = [
      { name: 2, type: 'V60', config: { uuid: 'n', unix_timestamp: 1 } },
      { name: null, type: 'V60', config: { uuid: 'u', unix_timestamp: 1 } },
      { type: 'V60', config: { uuid: 'm', unix_timestamp: 1 } },
      {
        name: 'Aeropress',
        type: 'V60',
        config: { uuid: 'a', unix_timestamp: 1 },
      },
    ].map((entry) => JSON.stringify(entry));

    const preparations = stored.map(ingestPreparation);

    expect(preparations.map((preparation) => preparation.name)).toEqual([
      '2',
      '',
      '',
      'Aeropress',
    ]);
    expect(() =>
      fieldsOverview(preparations, new Settings(), 'de'),
    ).not.toThrow();
    expect(JSON.parse(stored[0]).name).toBe(2);
  });
});

describe('toLegacyPreparation', () => {
  it('hands legacy code a method it can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestPreparation(
        JSON.stringify({ name: 'Entry', type: 'V60', attachments: ['a.jpg'] }),
      ),
    );

    const preparation = toLegacyPreparation(entry);
    preparation.attachments.push('b.jpg');
    preparation.name = 'Changed';

    expect(preparation).toBeInstanceOf(Preparation);
    expect(preparation.hasPhotos()).toBeTrue();
    expect(preparation.getPresetStyleType()).toBe(
      PREPARATION_STYLE_TYPE.POUR_OVER,
    );
    expect(entry.name).toBe('Entry');
    expect(entry.attachments).toEqual(['a.jpg']);
  });
});

describe('PreparationStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIPreparationStorage, useValue: source }],
    });
  });

  it('reads the stored methods and saves a change as a method', async () => {
    const store = TestBed.inject(PreparationStore);
    await source.load([{ name: 'One', type: 'V60', config: { uuid: 'p1' } }]);

    expect(store.entries().map((preparation) => preparation.name)).toEqual([
      'One',
    ]);

    const saved = await store.update('p1', (preparation) => {
      preparation.finished = true;
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].finished).toBeTrue();
  });
});
