import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateModule } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { IBean } from '../../../interfaces/bean/iBean';
import { BeanStore } from '../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { UIBrewStorage } from '../../uiBrewStorage';
import { UnwrappedService } from '../unwrapped.service';

describe('UnwrappedService', () => {
  let service: UnwrappedService;
  const beans = signal<readonly DeepReadonly<IBean>[]>([]);
  let brewStorage: jasmine.SpyObj<UIBrewStorage>;

  beforeEach(() => {
    beans.set([]);
    const byUuid = computed(
      () => new Map(beans().map((bean) => [bean.config.uuid, bean])),
    );
    brewStorage = jasmine.createSpyObj<UIBrewStorage>('UIBrewStorage', [
      'getAllEntries',
    ]);
    const named = (uuid: string, name: string) => [{ name, config: { uuid } }];

    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        UnwrappedService,
        { provide: BeanStore, useValue: { entries: beans, byUuid } },
        {
          provide: MillStore,
          useValue: { entries: signal(named('mill', 'Niche')) },
        },
        {
          provide: PreparationStore,
          useValue: { entries: signal(named('preparation', 'V60')) },
        },
        { provide: UIBrewStorage, useValue: brewStorage },
      ],
    });
    service = TestBed.inject(UnwrappedService);
  });

  function bean(uuid: string, name: string, buyDate: string): Bean {
    const entry = new Bean();
    entry.config.uuid = uuid;
    entry.name = name;
    entry.buyDate = buyDate;
    return entry;
  }

  function brew(beanUuid: string, mill: string, preparation: string): Brew {
    const entry = new Brew();
    entry.config.unix_timestamp = new Date(2026, 2, 2, 8).getTime() / 1000;
    entry.bean = beanUuid;
    entry.mill = mill;
    entry.method_of_preparation = preparation;
    return entry;
  }

  it('builds the recap from the bean, grinder and method stores', () => {
    beans.set([bean('bean', 'Kenya', '2026-03-01')]);
    brewStorage.getAllEntries.and.returnValue([
      brew('bean', 'mill', 'preparation'),
      brew('bean', 'standard', 'gone'),
    ]);

    const stats = service.getUnwrappedData(2026);

    expect(stats?.topPreparations).toEqual([
      { preparation: 'V60', count: 1 },
      { preparation: 'NOT_FOUND', count: 1 },
    ]);
    expect(stats?.topGrinders).toEqual([
      { grinder: 'Niche', count: 1 },
      { grinder: 'Standard', count: 1 },
    ]);
    expect(stats?.mostUsedBean).toEqual({ name: 'Kenya', count: 2 });
    expect(service.getAvailableYears()).toEqual([2026]);
  });

  it('reads no brews for a year without beans', () => {
    expect(service.getUnwrappedData(2026)).toBeNull();
    expect(service.hasUnwrappedData(2026)).toBeFalse();
    expect(brewStorage.getAllEntries.calls.count()).toBe(0);
  });

  it('lets a computed follow the beans of the year', () => {
    const has2026 = computed(() => service.hasUnwrappedData(2026));
    expect(has2026()).toBeFalse();

    beans.set([bean('bean', 'Kenya', '2026-03-01')]);

    expect(has2026()).toBeTrue();
  });
});
