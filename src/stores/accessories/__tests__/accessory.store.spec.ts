import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIAccessoryStorage } from '../../../services/uiAccessoryStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { SettingsStore } from '../../settings/settings.store';
import { AccessoryStore } from '../accessory.store';

describe('AccessoryStore', () => {
  const settings = signal<{ show_accessory_section?: boolean }>({});
  let source: FakeStoreSource;
  let store: AccessoryStore;

  beforeEach(async () => {
    settings.set({ show_accessory_section: true });
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIAccessoryStorage, useValue: source },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    store = TestBed.inject(AccessoryStore);
    await source.load([
      { name: 'Basket', tool_uuids: ['a', 'b'], config: { uuid: 'basket' } },
      { name: 'Tamper', config: { uuid: 'tamper' } },
    ]);
  });

  it('reads the stored accessories, filling in what one does not have, and saves a change', async () => {
    expect(store.entries()[1]).toEqual(
      jasmine.objectContaining({
        name: 'Tamper',
        kind: 'general',
        note: '',
        attachments: [],
        finished: false,
        tool_uuids: [],
      }),
    );

    expect(
      await store.update('tamper', (accessory) => {
        accessory.kind = 'espresso';
      }),
    ).toBeTrue();
    expect(store.entries()[1].kind).toBe('espresso');
  });

  it('tells which accessory stands for a tool, and none while the section is off', () => {
    const names = () =>
      [...store.replaced()].map(([tool, { name }]) => [tool, name]);
    expect(names()).toEqual([
      ['a', 'Basket'],
      ['b', 'Basket'],
    ]);

    settings.set({ show_accessory_section: false });
    expect(names()).toEqual([]);

    settings.set({ show_accessory_section: true });
    expect(names().length).toBe(2);
  });
});
