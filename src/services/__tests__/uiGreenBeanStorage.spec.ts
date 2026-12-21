import { TestBed } from '@angular/core/testing';

import { GreenBean } from '../../classes/green-bean/green-bean';
import { UIGreenBeanStorage } from '../uiGreenBeanStorage';
import { UIStorage } from '../uiStorage';

describe('UIGreenBeanStorage', () => {
  let greenBeans: UIGreenBeanStorage;

  beforeEach(async () => {
    const data: Record<string, unknown> = {
      GREEN_BEANS: [
        { name: 'Kenya AA', config: { uuid: 'gb-1', unix_timestamp: 100 } },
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
    greenBeans = TestBed.inject(UIGreenBeanStorage);
    await greenBeans.initializeStorage();
  });

  it('hydrates and caches GreenBean instances via getAllEntries', () => {
    const entries = greenBeans.getAllEntries();
    expect(entries.length).toBe(1);
    expect(entries[0]).toBeInstanceOf(GreenBean);
    expect(entries[0].name).toBe('Kenya AA');
    expect(greenBeans.getAllEntries()).toBe(entries);
    expect(UIGreenBeanStorage.getInstance()).toBeDefined();
  });
});
