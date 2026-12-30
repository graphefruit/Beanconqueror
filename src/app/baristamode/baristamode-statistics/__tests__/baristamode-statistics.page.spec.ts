import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { IBaristamodeBrew } from '../../../../interfaces/brew/iBaristamodeBrew';
import {
  BaristamodeBrewStore,
  ingestShot,
} from '../../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { monthText } from '../../../../stores/core/value-text';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BaristamodeStatisticsPage } from '../baristamode-statistics.page';

type Shot = DeepReadonly<IBaristamodeBrew>;

describe('BaristamodeStatisticsPage', () => {
  const entries = signal<readonly Shot[]>([]);
  let fixture: ComponentFixture<BaristamodeStatisticsPage>;
  let page: BaristamodeStatisticsPage;

  function shot(date: moment.Moment, profile = 'P1'): Shot {
    return ingestShot(
      JSON.stringify({
        pressure_profile: profile,
        desired_beverage_quantity: 36,
        brew_beverage_quantity: 36,
        water_volume_intake: 50,
        brew_time: 25,
        config: {
          uuid: `${profile}-${date.unix()}`,
          unix_timestamp: date.unix(),
        },
      }),
    );
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  /** The cards of the charts: title and sentence. */
  function cards(): [string, string][] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        'app-statistic-card',
      ),
    ].map((card) => [
      card.querySelector('[role="heading"]')?.textContent?.trim() ?? '',
      card.querySelector('.say')?.textContent?.trim() ?? '',
    ]);
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  let locale = 'en';
  beforeAll(() => {
    locale = moment.locale();
    moment.locale('en');
  });
  afterAll(() => moment.locale(locale));

  beforeEach(async () => {
    entries.set([shot(moment()), shot(moment().subtract(18, 'months'), 'M')]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ fallbackLang: 'en' }),
        provideZonelessChangeDetection(),
        { provide: BaristamodeBrewStore, useValue: { entries } },
        {
          provide: SettingsStore,
          useValue: { settings: signal({ date_format: 'DD.MM.YYYY' }) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('de', de);
    translate.use('en');
    fixture = TestBed.createComponent(BaristamodeStatisticsPage);
    page = fixture.componentInstance;
    await render();
  });

  afterEach(() => fixture.destroy());

  it('shows the numbers of all shots', () => {
    expect(page.totals().count).toBe(2);
    expect(page.totals().hitRate).toBe(100);
    expect(text()).toContain('0.10 L');
    expect(text()).toContain('25.0s');
  });

  it('shows the charts of the day as cards with a heading and a sentence', () => {
    expect(cards()).toEqual([
      [
        'Accuracy Breakdown',
        '1 brew: 1 perfect, 0 excellent, 0 good, 0 missed.',
      ],
      [
        'Brews by brew profile',
        `1 brew with one brew profile from ${moment().subtract(13, 'days').format('DD.MM.YYYY')} to ${moment().format('DD.MM.YYYY')}.`,
      ],
      [
        'Average Water vs Liquid Output',
        'P1: on average water 50\u00a0ml, beverage 36\u00a0g, ratio 1 to 1.39.',
      ],
    ]);
    const headings = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'app-statistic-card [role="heading"]',
    );
    expect([...headings].map((h) => h.getAttribute('aria-level'))).toEqual([
      '2',
      '2',
      '2',
    ]);
  });

  it('includes old shots in every All Time chart', async () => {
    page.segment.set('ALL_TIME');
    await render();

    expect(page.window().totals.count).toBe(2);
    const timeline = page.cards()[1];
    expect(timeline.axis?.length).toBe(19);
    expect(timeline.table?.rows[0].label).toBe(
      monthText(moment().subtract(18, 'months').startOf('month').unix()),
    );
    expect(timeline.series?.map((one) => one.name)).toEqual(['P1', 'M']);
    expect(timeline.table?.rows[0].cells.map((cell) => cell.shown)).toEqual([
      '0',
      '1',
    ]);
    expect(page.cards()[2].table?.rows.map((row) => row.label)).toEqual([
      'P1',
      'M',
    ]);
    expect(cards()[0][1]).toBe(
      '2 brews: 2 perfect, 0 excellent, 0 good, 0 missed.',
    );
  });

  for (const [period, buckets] of [
    ['DAILY', 14],
    ['WEEKLY', 8],
    ['MONTHLY', 6],
  ] as const) {
    it(`keeps the ${period} window after switching from All Time`, async () => {
      page.segment.set('ALL_TIME');
      await render();
      page.segment.set(period);
      await render();

      expect(page.window().totals.count).toBe(1);
      expect(page.cards()[1].table?.rows.length).toBe(buckets);
      expect(page.cards()[2].table?.rows.map((row) => row.label)).toEqual([
        'P1',
      ]);
    });
  }

  it('says the charts again in a new language', async () => {
    TestBed.inject(TranslateService).use('de');
    await render();

    expect(cards()[0]).toEqual([
      'Genauigkeit Aufteilung',
      '1 Brühung: 1 perfekt, 0 exzellent, 0 gut, 0 daneben.',
    ]);
  });

  it('writes the numbers of the tiles in the app language', async () => {
    TestBed.inject(TranslateService).use('de');
    await render();

    expect(text()).toContain('0,10 L');
    expect(text()).toContain('25,0s');
    expect(text()).toContain('100,0%');
  });

  it('opens the table of a chart', async () => {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('app-statistic-card .table-toggle')
      ?.click();
    await render();

    const table = (fixture.nativeElement as HTMLElement).querySelector(
      'app-statistic-card table',
    );
    expect(table?.querySelector('caption')?.textContent).toBe(
      'Accuracy Breakdown',
    );
    expect(table?.querySelectorAll('tbody tr').length).toBe(4);
  });

  it('follows a new shot and shows no charts once there are no shots', async () => {
    page.segment.set('ALL_TIME');
    await render();
    entries.set([...entries(), shot(moment(), 'P2')]);
    await render();
    expect(page.cards()[2].table?.rows.map((row) => row.label)).toEqual([
      'P1',
      'P2',
      'M',
    ]);

    entries.set([]);
    await render();

    expect(page.totals().count).toBe(0);
    expect(page.window().totals.count).toBe(0);
    expect(cards()).toEqual([]);
    expect(text()).toContain('No brews found');
  });

  it('ends the time windows when the page is shown again', () => {
    entries.set([shot(moment())]);
    page.ionViewWillEnter();
    expect(page.window().totals.count).toBe(1);

    jasmine.clock().install();
    try {
      // Shown again a day later, the shot is no longer from today.
      jasmine.clock().mockDate(moment().add(1, 'day').toDate());
      page.ionViewWillEnter();
      expect(page.window().totals.count).toBe(0);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('ends the time windows anew when the app comes back on another day', () => {
    entries.set([shot(moment())]);
    page.ionViewWillEnter();
    expect(page.window().totals.count).toBe(1);

    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(moment().add(1, 'day').toDate());
      TestBed.inject(Platform).resume.next();
      expect(page.window().totals.count).toBe(0);
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
