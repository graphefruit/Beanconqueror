import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../classes/brew/brew';
import { Settings } from '../../classes/settings/settings';
import { StatisticRangeStore } from '../../stores/statistics/statistic-range.store';
import {
  createMockTranslateService,
  createMockUISettingsStorage,
} from '../../test-utils/mock-services';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIStatistic } from '../uiStatistic';

describe('UIStatistic', () => {
  let service: UIStatistic;
  let brews: Brew[];

  beforeEach(() => {
    brews = [];
    const settingsStorageSpy = createMockUISettingsStorage();
    settingsStorageSpy.getSettings.and.returnValue(new Settings());

    TestBed.configureTestingModule({
      providers: [
        UIStatistic,
        { provide: UISettingsStorage, useValue: settingsStorageSpy },
        {
          provide: UIBeanStorage,
          useValue: jasmine.createSpyObj('UIBeanStorage', ['getAllEntries']),
        },
        {
          provide: UIBrewStorage,
          useValue: { getAllEntries: () => brews },
        },
        {
          provide: UIHelper,
          useValue: jasmine.createSpyObj('UIHelper', [
            'getUnixTimestamp',
            'formateDate',
          ]),
        },
        { provide: TranslateService, useValue: createMockTranslateService() },
      ],
    });

    service = TestBed.inject(UIStatistic);
  });

  describe('the period', () => {
    it('counts the brews in the period of the range store', () => {
      brews.push(
        ...[5, 15, 25].map((at) => {
          const brew = new Brew();
          brew.config.unix_timestamp = at;
          return brew;
        }),
      );

      TestBed.inject(StatisticRangeStore).set({
        mode: 'CUSTOM',
        start: 10,
        end: 20,
      });

      expect(service.getBrewsDrunk()).toBe(1);
    });
  });

  describe('the last brew', () => {
    function brewAt(uuid: string, at: number): Brew {
      const brew = new Brew();
      brew.config.uuid = uuid;
      brew.config.unix_timestamp = at;
      return brew;
    }

    it('is found without changing the order of the shared brew list', () => {
      const timeDifference = jasmine
        .createSpy('timeDifference')
        .and.returnValue({ DAYS: 3, HOURS: 0, MINUTES: 0 });
      TestBed.inject(UIHelper).timeDifference = timeDifference;
      brews.push(brewAt('newer', 300), brewAt('old', 100), brewAt('new', 200));
      const order = [...brews];

      expect(service.getTimePassedSinceLastBrew()).toBe('3');

      expect(timeDifference).toHaveBeenCalledOnceWith(300);
      expect(brews).toEqual(order);
    });

    it('is the newest brew with a time when one without a time comes first', () => {
      const timeDifference = jasmine
        .createSpy('timeDifference')
        .and.returnValue({ DAYS: 1, HOURS: 0, MINUTES: 0 });
      TestBed.inject(UIHelper).timeDifference = timeDifference;
      const undated = brewAt('undated', 0);
      undated.config.unix_timestamp = undefined;
      brews.push(undated, brewAt('newest', 300), brewAt('old', 100));

      expect(service.getTimePassedSinceLastBrew()).toBe('1');

      expect(timeDifference).toHaveBeenCalledOnceWith(300);
    });

    it('is not there without brews', () => {
      expect(service.getTimePassedSinceLastBrew()).toBe('0');
    });
  });
});
