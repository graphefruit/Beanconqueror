import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';
import { Chart, registerables } from 'chart.js';
import moment from 'moment';

import { IBaristamodeBrew } from '../../../../interfaces/brew/iBaristamodeBrew';
import {
  BaristamodeBrewStore,
  ingestShot,
} from '../../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { advance, withMockClock } from '../../../../test-utils/fake-clock';
import { BaristamodeStatisticsPage } from '../baristamode-statistics.page';

type Shot = DeepReadonly<IBaristamodeBrew>;

describe('BaristamodeStatisticsPage', () => {
  const entries = signal<readonly Shot[]>([]);
  let fixture: ComponentFixture<BaristamodeStatisticsPage>;
  let page: BaristamodeStatisticsPage;
  let originalColor: string;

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

  const CHARTS = ['accuracy', 'timeline', 'water'];

  function canvas(name: string): HTMLCanvasElement | undefined {
    return (fixture.nativeElement as HTMLElement).querySelectorAll('canvas')[
      CHARTS.indexOf(name)
    ];
  }

  function chart(name: string): Chart {
    const element = canvas(name);
    const instance = element ? Chart.getChart(element) : undefined;
    if (!instance) {
      throw new Error(`Expected the ${name} chart to be drawn`);
    }
    return instance;
  }

  function drawn(name: string): boolean {
    const element = canvas(name);
    return !!element && Chart.getChart(element) !== undefined;
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  /** Runs the change detection that Angular still scheduled. */
  const settleView = () => advance();

  /** Shows the page as Ionic does and waits until the charts are drawn. */
  function enter(): void {
    page.ionViewWillEnter();
    fixture.detectChanges();
    jasmine.clock().tick(150);
  }

  // The app registers the chart types at start.
  beforeAll(() => Chart.register(...registerables));

  beforeEach(() => {
    originalColor = document.body.style.getPropertyValue('--ion-text-color');
    document.body.style.setProperty('--ion-text-color', '#282013');
    entries.set([shot(moment()), shot(moment().subtract(18, 'months'), 'M')]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: BaristamodeBrewStore, useValue: { entries } },
      ],
    });
    fixture = TestBed.createComponent(BaristamodeStatisticsPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    if (originalColor) {
      document.body.style.setProperty('--ion-text-color', originalColor);
    } else {
      document.body.style.removeProperty('--ion-text-color');
    }
  });

  it('shows the numbers of all shots', () => {
    expect(page.totals().count).toBe(2);
    expect(page.totals().hitRate).toBe(100);
    expect(text()).toContain('0.10 L');
    expect(text()).toContain('25.0s');
  });

  it(
    'includes old shots in every All Time chart and its numbers',
    withMockClock(async () => {
      page.segment.set('ALL_TIME');
      enter();

      expect(page.window().totals.count).toBe(2);
      expect(chart('accuracy').data.datasets[0].data).toEqual([2, 0, 0, 0]);
      const timeline = chart('timeline');
      expect(timeline.data.labels?.length).toBe(19);
      expect(timeline.data.labels?.[0]).toBe(
        moment().subtract(18, 'months').format('MMM YY'),
      );
      expect(timeline.data.datasets.map((dataset) => dataset.label)).toEqual([
        'P1',
        'M',
      ]);
      expect(timeline.data.datasets[1].data[0]).toBe(1);
      expect(timeline.data.datasets[0].data[18]).toBe(1);
      expect(chart('water').data.labels).toEqual(['P1', 'M']);
      await settleView();
    }),
  );

  for (const [period, buckets] of [
    ['DAILY', 14],
    ['WEEKLY', 8],
    ['MONTHLY', 6],
  ] as const) {
    it(
      `keeps the ${period} window after switching from All Time`,
      withMockClock(async () => {
        page.segment.set('ALL_TIME');
        enter();
        page.segment.set(period);
        fixture.detectChanges();
        jasmine.clock().tick(150);

        expect(page.window().totals.count).toBe(1);
        expect(chart('timeline').data.labels?.length).toBe(buckets);
        expect(chart('water').data.labels).toEqual(['P1']);
        await settleView();
      }),
    );
  }

  for (const color of ['#282013', '#d3d3d3']) {
    it(
      `uses the resolved theme colour ${color} for all chart text`,
      withMockClock(async () => {
        document.body.style.setProperty('--ion-text-color', color);
        enter();

        for (const name of CHARTS) {
          const options = chart(name).options;
          expect(options.plugins?.legend?.labels?.color).toBe(color);
          for (const scale of Object.values(options.scales ?? {})) {
            expect(scale?.ticks?.color).toBe(color);
            if (scale && 'title' in scale && scale.title?.display) {
              expect(scale.title.color).toBe(color);
            }
          }
        }
        await settleView();
      }),
    );
  }

  it('draws the charts again when the theme changes while open', async () => {
    page.ionViewWillEnter();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 160));
    document.body.style.setProperty('--ion-text-color', '#d3d3d3');
    document.documentElement.classList.toggle('barista-statistics-theme-test');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(chart('accuracy').options.plugins?.legend?.labels?.color).toBe(
      '#d3d3d3',
    );
    page.ionViewWillLeave();
    document.documentElement.classList.toggle('barista-statistics-theme-test');
  });

  it(
    'follows a new shot and shows no charts once there are no shots',
    withMockClock(async () => {
      page.segment.set('ALL_TIME');
      enter();
      entries.set([...entries(), shot(moment(), 'P2')]);
      fixture.detectChanges();
      jasmine.clock().tick(150);
      expect(chart('water').data.labels).toEqual(['P1', 'P2', 'M']);

      entries.set([]);
      fixture.detectChanges();
      jasmine.clock().tick(150);

      expect(page.totals().count).toBe(0);
      expect(page.window().totals.count).toBe(0);
      expect(canvas('accuracy')).toBeUndefined();
      expect(text()).toContain('NO_BREWS_FOUND');
      await settleView();
    }),
  );

  it(
    'draws nothing after leaving, also not for a new shot',
    withMockClock(() => {
      page.ionViewWillEnter();
      fixture.detectChanges();
      page.ionViewWillLeave();
      jasmine.clock().tick(150);
      expect(drawn('accuracy')).toBeFalse();

      entries.set([...entries(), shot(moment(), 'P3')]);
      fixture.detectChanges();
      jasmine.clock().tick(150);
      expect(drawn('accuracy')).toBeFalse();
    }),
  );

  it('ends the time windows when the page is shown again', () => {
    entries.set([shot(moment())]);
    page.ionViewWillEnter();
    expect(page.window().totals.count).toBe(1);
    page.ionViewWillLeave();

    jasmine.clock().install();
    try {
      // Shown again a day later, the shot is no longer from today.
      jasmine.clock().mockDate(moment().add(1, 'day').toDate());
      page.ionViewWillEnter();
      expect(page.window().totals.count).toBe(0);
    } finally {
      page.ionViewWillLeave();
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
      page.ionViewWillLeave();
      jasmine.clock().uninstall();
    }
  });
});
