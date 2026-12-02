import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import { UIHelper } from '../../../services/uiHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewStatsStore } from '../../../stores/brews/brew-stats.store';
import { BrewFact, toBrewFacts } from '../../../stores/brews/statistic-rules';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { createMockTranslateService } from '../../../test-utils/mock-services';
import { ChartName, StatisticPage } from '../statistic.page';

const NOW = moment('2026-03-25T12:00:00');

function brewOf(seconds: number): Brew {
  const entry = new Brew();
  entry.brew_time = seconds;
  entry.config.unix_timestamp = moment('2026-03-02T08:00:00').unix();
  return entry;
}

function bean(
  name: string,
  origins: Partial<IBeanInformation>[],
  fields: Partial<Bean> = {},
): Bean {
  const entry = new Bean();
  entry.name = name;
  entry.config.uuid = name;
  entry.config.unix_timestamp = moment('2026-03-05T10:00:00').unix();
  entry.bean_information = origins as IBeanInformation[];
  return Object.assign(entry, fields);
}

describe('StatisticPage - brewing time, brews over time and the bean pies', () => {
  let page: StatisticPage;
  const facts = signal<readonly BrewFact[]>([]);
  const beans = signal<readonly Bean[]>([]);

  beforeEach(() => {
    facts.set([]);
    beans.set([]);
    TestBed.configureTestingModule({
      providers: [
        StatisticPage,
        {
          provide: UIHelper,
          useValue: {
            // The formatting of the app itself, it reads nothing else.
            formatSeconds: (seconds: number, format: string): string =>
              UIHelper.prototype.formatSeconds.call(
                undefined,
                seconds,
                format,
              ) as string,
            getUnixTimestamp: () => NOW.unix(),
            formateDate: (at: number, format: string) =>
              moment.unix(at).locale('en').format(format),
            toFixedIfNecessary: (value: number) => value,
          },
        },
        { provide: BeanStore, useValue: { entries: beans } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: TranslateService, useValue: createMockTranslateService({}) },
        {
          provide: CurrencyService,
          useValue: { getActualCurrencySymbol: () => '€' },
        },
        { provide: GreenBeanStore, useValue: { entries: signal([]) } },
        { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
        { provide: BrewStatsStore, useValue: { facts } },
        { provide: MillStore, useValue: { entries: signal([]) } },
        { provide: PreparationStore, useValue: { entries: signal([]) } },
      ],
    });
    page = TestBed.inject(StatisticPage);
    page.ngOnInit();
  });

  describe('total brewing time on the General tab', () => {
    function brewedTime(...seconds: number[]) {
      facts.set(toBrewFacts(seconds.map(brewOf)));
      return page.general().brewedTime;
    }

    it('adds up the brewing times of all brews as hours, minutes and seconds', () => {
      expect(brewedTime(1800, 1925)).toBe('01:02:05');
    });

    it('shows no brewing time as zero', () => {
      expect(brewedTime()).toBe('00:00:00');
    });

    itKnownWrong(
      'counts the hours on beyond a day of brewing',
      '25 hours read 01:00:00',
      () => {
        expect(brewedTime(25 * 3600)).toBe('25:00:00');
      },
    );

    itKnownWrong(
      'shows the hundreds of hours of a large collection',
      'the hours start again at 00 after each day',
      () => {
        expect(brewedTime(250 * 3600, 12 * 60 + 5)).toBe('250:12:05');
      },
    );
  });

  describe('beans by country, processing and roaster', () => {
    /** Each slice of a pie as "label: count". */
    function pie(name: ChartName): string[] {
      page.segment.set('BEANS');
      const { labels, datasets } = page.charts()[name].data;
      return labels.map(
        (label, i) => `${label as string}: ${datasets[0].data[i] as number}`,
      );
    }

    it('counts the beans of each country, a bean with several origins once for each', () => {
      beans.set([
        bean('Blend', [{ country: 'Kenya' }, { country: 'Brazil' }]),
        bean('Single', [{ country: 'Kenya' }]),
        bean('Same country twice', [
          { country: 'Kenya' },
          { country: 'Kenya' },
        ]),
        bean('Unknown', [{ country: '' }]),
      ]);

      expect(pie('beansByCountryChart')).toEqual(['Kenya: 3', 'Brazil: 1']);
    });

    it('counts the beans of each processing, a bean with several origins once for each', () => {
      beans.set([
        bean('Blend', [{ processing: 'Washed' }, { processing: 'Natural' }]),
        bean('Single', [{ processing: 'Washed' }]),
      ]);

      expect(pie('beansByProcessingChart')).toEqual([
        'Washed: 2',
        'Natural: 1',
      ]);
    });

    it('leaves out a bean without origin in the processing pie', () => {
      beans.set([
        bean('Single', [{ processing: 'Washed' }]),
        bean('Without origin', []),
      ]);

      expect(pie('beansByProcessingChart')).toEqual(['Washed: 1']);
    });

    it('counts the beans of each roaster and leaves out beans without one', () => {
      beans.set([
        bean('A', [], { roaster: 'Nord' }),
        bean('B', [], { roaster: 'Süd' }),
        bean('C', [], { roaster: 'Nord' }),
        bean('D', [], { roaster: '' }),
      ]);

      expect(pie('beansByRoasterChart')).toEqual(['Nord: 2', 'Süd: 1']);
    });

    it('counts only the beans of the period', () => {
      beans.set([
        bean('March', [{ country: 'Kenya' }], { roaster: 'Nord' }),
        bean('January', [{ country: 'Brazil' }], { roaster: 'Süd' }),
      ]);
      beans()[1].config.unix_timestamp = moment('2026-01-10T10:00:00').unix();

      page.onRangeModeChange('THIS_MONTH');

      expect(pie('beansByCountryChart')).toEqual(['Kenya: 1']);
      expect(pie('beansByRoasterChart')).toEqual(['Nord: 1']);
    });

    itKnownWrong(
      'counts the frozen portions of one bag as one bean, as the year review does',
      'each portion counts as a bean of its own',
      () => {
        beans.set(
          ['P1', 'P2', 'P3'].map((frozenId) =>
            bean(`Portion ${frozenId}`, [{ country: 'Kenya' }], {
              roaster: 'Nord',
              frozenId,
              frozenGroupId: 'bag',
            }),
          ),
        );

        expect(pie('beansByCountryChart')).toEqual(['Kenya: 1']);
        expect(pie('beansByRoasterChart')).toEqual(['Nord: 1']);
      },
    );

    itKnownWrong(
      'leaves out a country of blanks only, as the rating radar does',
      'blanks make a slice without a name',
      () => {
        beans.set([
          bean('A', [{ country: 'Kenya' }]),
          bean('B', [{ country: '  ' }]),
        ]);

        expect(pie('beansByCountryChart')).toEqual(['Kenya: 1']);
      },
    );
  });
  describe('brews over time', () => {
    function brewsAt(...dates: string[]) {
      facts.set(
        toBrewFacts(
          dates.map((date) => {
            const entry = brewOf(0);
            entry.config.unix_timestamp = moment(date).unix();
            return entry;
          }),
        ),
      );
    }

    function labels(name: ChartName): unknown[] {
      page.segment.set('BREWS');
      return page.charts()[name].data.labels;
    }

    // One brew on the 10th of each month from January 2025 to March 2026,
    // none in June 2025.
    const months = Array.from({ length: 15 }, (_, i) =>
      moment('2025-01-10T10:00:00').add(i, 'months'),
    ).filter((at) => at.month() !== 5 || at.year() !== 2025);

    it('shows the last 12 months with brews of all time, a month without brews not at all', () => {
      brewsAt(...months.map((at) => at.format()));

      const shown = labels('brewChart');

      expect(shown.length).toBe(12);
      expect(shown[0]).toBe('March - 2025');
      expect(shown).not.toContain('June - 2025');
      expect(shown[11]).toBe('March - 2026');
    });

    it('shows every month with brews of a period', () => {
      brewsAt(...months.map((at) => at.format()));

      page.onRangeModeChange('THIS_YEAR');

      expect(labels('brewChart')).toEqual([
        'January - 2026',
        'February - 2026',
        'March - 2026',
      ]);
    });

    it('shows every month with brews of a period longer than a year', () => {
      brewsAt(...months.map((at) => at.format()));

      page.customStart.set('2025-01-01T00:00:00');
      page.customEnd.set('2026-03-31T00:00:00');
      page.onRangeModeChange('CUSTOM');

      const shown = labels('brewChart');
      expect(shown.length).toBe(14);
      expect(shown[0]).toBe('January - 2025');
      expect(shown[13]).toBe('March - 2026');
    });

    it('shows every day with brews of a period longer than 30 days', () => {
      const days = Array.from({ length: 40 }, (_, i) =>
        moment('2026-02-13T12:00:00').add(i, 'days'),
      );
      brewsAt(...days.map((at) => at.format()));

      page.customStart.set('2026-02-13T00:00:00');
      page.customEnd.set('2026-03-24T00:00:00');
      page.onRangeModeChange('CUSTOM');

      const shown = labels('brewsPerDayChart');
      expect(shown.length).toBe(40);
      expect(shown[0]).toBe('13.02.26');
      expect(shown[39]).toBe('24.03.26');
    });

    it('shows the last 30 days with brews of all time, a day without brews not at all', () => {
      const days = Array.from({ length: 40 }, (_, i) =>
        moment('2026-02-13T23:30:00').add(i, 'days'),
      ).filter((at) => at.format('DD.MM') !== '20.03');
      brewsAt(...days.map((at) => at.format()));

      const shown = labels('brewsPerDayChart');

      expect(shown.length).toBe(30);
      expect(shown).not.toContain('20.03.26');
      expect(shown[29]).toBe('24.03.26');
    });
  });
});
