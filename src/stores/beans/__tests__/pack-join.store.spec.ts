import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { Settings } from '../../../classes/settings/settings';
import { IBean } from '../../../interfaces/bean/iBean';
import { SettingsStore } from '../../settings/settings.store';
import { BeanStore } from '../bean.store';
import { PackJoinStore } from '../pack-join.store';

function stored(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name: 'Kiambu', roaster: 'Nord' }, fields);
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

describe('PackJoinStore', () => {
  const entries = signal<readonly IBean[]>([]);
  const settings = signal(new Settings());
  let store: PackJoinStore;

  beforeEach(() => {
    entries.set([stored('a'), stored('b')]);
    settings.set(new Settings());
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BeanStore,
          useValue: {
            entries,
            byUuid: computed(
              () => new Map(entries().map((bean) => [bean.config.uuid, bean])),
            ),
          },
        },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    store = TestBed.inject(PackJoinStore);
  });

  it('keeps quiet about what was put aside until there is one more', () => {
    expect(store.suggests()).toBeTrue();

    store.putSuggestionsAside();
    expect(store.suggests()).toBeFalse();
    entries.update((beans) => [...beans, stored('c')]);
    expect(store.suggests()).toBeFalse();

    entries.update((beans) => [
      ...beans,
      stored('d', { name: 'Huila' }),
      stored('e', { name: 'Huila' }),
    ]);
    expect(store.suggests()).toBeTrue();
    expect(store.suggestions().length).toBe(2);
  });

  it('leaves the archive out where the settings hide it', () => {
    entries.set([stored('a'), stored('old', { finished: true })]);
    settings.update((now) =>
      Object.assign(new Settings(), now, { show_archived_beans: false }),
    );
    expect(store.suggests()).toBeFalse();
    expect(store.canJoin('a')).toBeFalse();

    settings.update((now) =>
      Object.assign(new Settings(), now, { show_archived_beans: true }),
    );
    expect(store.suggests()).toBeTrue();
    expect(store.canJoin('a')).toBeTrue();
  });

  it('suggests nothing that the settings name as declined', () => {
    settings.update((now) =>
      Object.assign(new Settings(), now, {
        bean_pack_suggestions_declined: ['name:kiambu|nord'],
      }),
    );
    expect(store.suggestions()).toEqual([]);
  });

  it('joins nothing for a bean that is gone', () => {
    expect(store.canJoin('gone')).toBeFalse();
  });
});
