import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BeanStore } from '../../beans/bean.store';
import { RoastIndexStore } from '../roast-index.store';

describe('RoastIndexStore', () => {
  it('builds the roasts of green beans and machines from the beans, anew when they change', () => {
    const roast = (uuid: string, machine: string) => ({
      config: { uuid, unix_timestamp: 1 },
      roastingDate: '2026-12-01T10:00:00Z',
      weight: 200,
      bean_roast_information: {
        bean_uuid: 'kenya',
        roaster_machine: machine,
        green_bean_weight: 240,
      },
    });
    const entries = signal([roast('a', 'nano')]);
    TestBed.configureTestingModule({
      providers: [{ provide: BeanStore, useValue: { entries } }],
    });
    const store = TestBed.inject(RoastIndexStore);

    expect(store.index().byMachine.get('nano')?.length).toBe(1);

    entries.set([roast('a', 'nano'), roast('b', 'gene')]);
    expect(store.index().byMachine.get('gene')?.length).toBe(1);
    expect(store.index().byGreenBean.get('kenya')?.length).toBe(2);
  });
});
