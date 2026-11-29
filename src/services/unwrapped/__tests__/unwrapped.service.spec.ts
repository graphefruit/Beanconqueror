import { TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { UIBeanStorage } from '../../uiBeanStorage';
import { UIBrewStorage } from '../../uiBrewStorage';
import { UIMillStorage } from '../../uiMillStorage';
import { UIPreparationStorage } from '../../uiPreparationStorage';
import { UnwrappedService } from '../unwrapped.service';

describe('UnwrappedService', () => {
  let service: UnwrappedService;
  let beanStorage: jasmine.SpyObj<UIBeanStorage>;
  let brewStorage: jasmine.SpyObj<UIBrewStorage>;

  beforeEach(() => {
    beanStorage = jasmine.createSpyObj<UIBeanStorage>('UIBeanStorage', [
      'getAllEntries',
      'getEntryByUUID',
    ]);
    brewStorage = jasmine.createSpyObj<UIBrewStorage>('UIBrewStorage', [
      'getAllEntries',
    ]);
    const preparationStorage = jasmine.createSpyObj<UIPreparationStorage>(
      'UIPreparationStorage',
      { getPreparationNameByUUID: 'V60' },
    );
    const millStorage = jasmine.createSpyObj<UIMillStorage>('UIMillStorage', {
      getMillNameByUUID: 'Niche',
    });

    TestBed.configureTestingModule({
      providers: [
        UnwrappedService,
        { provide: UIBeanStorage, useValue: beanStorage },
        { provide: UIBrewStorage, useValue: brewStorage },
        { provide: UIPreparationStorage, useValue: preparationStorage },
        { provide: UIMillStorage, useValue: millStorage },
      ],
    });
    service = TestBed.inject(UnwrappedService);
  });

  it('builds the recap from the stored beans, brews, grinders and methods', () => {
    const bean = new Bean();
    bean.config.uuid = 'bean';
    bean.name = 'Kenya';
    bean.buyDate = '2026-03-01';
    beanStorage.getAllEntries.and.returnValue([bean]);
    beanStorage.getEntryByUUID.and.returnValue(bean);
    const brew = new Brew();
    brew.config.unix_timestamp = new Date(2026, 2, 2, 8).getTime() / 1000;
    brew.bean = 'bean';
    brew.mill = 'mill';
    brew.method_of_preparation = 'preparation';
    brewStorage.getAllEntries.and.returnValue([brew]);

    const stats = service.getUnwrappedData(2026);

    expect(stats.topPreparations).toEqual([{ preparation: 'V60', count: 1 }]);
    expect(stats.topGrinders).toEqual([{ grinder: 'Niche', count: 1 }]);
    expect(stats.mostUsedBean).toEqual({ name: 'Kenya', count: 1 });
    expect(beanStorage.getEntryByUUID.calls.allArgs()).toEqual([['bean']]);
    expect(service.getAvailableYears()).toEqual([2026]);
    expect(service.hasUnwrappedData(2026)).toBeTrue();
  });

  it('reads no brews for a year without beans', () => {
    beanStorage.getAllEntries.and.returnValue([]);

    expect(service.getUnwrappedData(2026)).toBeNull();
    expect(service.hasUnwrappedData(2026)).toBeFalse();
    expect(brewStorage.getAllEntries.calls.count()).toBe(0);
  });
});
