import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';

import { StatisticRangeStore } from '../../../stores/statistics/statistic-range.store';
import {
  configureStatistics,
  StatisticTestBed,
  useEnglishMonths,
} from '../../../test-utils/statistic-test-setup';
import { HomeBlocksComponent } from '../../dashboard/home-blocks/home-blocks.component';
import { routes } from '../../home/home.routes';
import { StatisticCardSheetComponent } from '../customize/statistic-card-sheet.component';
import { StatisticCustomizePage } from '../customize/statistic-customize.page';
import { StatisticSectionPage } from '../section/statistic-section.page';
import { statisticBase, statisticOrigin } from '../statistic-base';
import { StatisticPage } from '../statistic.page';

/** Stands in for the pages, whose routes are tested. */
@Component({ template: '' })
class PageProbe {}

/** A route at `path` with its parameters, as the router gives it to a page. */
function routeAt(path: string, page?: string) {
  const segments = path
    .split('/')
    .filter((part) => part !== '')
    .map((part) => ({ path: part }));
  return {
    provide: ActivatedRoute,
    useValue: {
      snapshot: {
        pathFromRoot: [{ url: segments }],
        paramMap: convertToParamMap(page ? { page } : {}),
      },
    },
  };
}

function texts(element: HTMLElement, selector: string): string[] {
  return [...element.querySelectorAll(selector)].map(
    (node) => node.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  );
}

describe('statistic pages', () => {
  useEnglishMonths();

  it('finds the overview of the stack of a tab', () => {
    expect(statisticBase('/home/profile/statistic/beans?x=1')).toBe(
      '/home/profile/statistic',
    );
    expect(statisticBase('/home/dashboard/statistic')).toBe(
      '/home/dashboard/statistic',
    );
    expect(statisticBase('/home/brews')).toBe('/home/profile/statistic');
    expect(statisticOrigin('/home/dashboard/statistic')).toEqual({
      name: 'NAV_HOME',
      link: '/home/dashboard',
    });
    expect(statisticOrigin('/home/profile/statistic').name).toBe('NAV_PROFILE');
  });

  describe('StatisticPage', () => {
    let bed: StatisticTestBed;
    let fixture: ComponentFixture<StatisticPage>;

    beforeEach(async () => {
      bed = configureStatistics([routeAt('/home/profile/statistic')]);
      fixture = TestBed.createComponent(StatisticPage);
      await fixture.whenStable();
    });

    function element(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    it('lists the five pages with their numbers below the period', () => {
      expect(texts(element(), 'h1')).toEqual(['Statistics']);
      expect(element().querySelector('app-statistic-range-row')).not.toBeNull();
      expect(texts(element(), 'ion-list.pages ion-label')).toEqual([
        'General 8 key figures',
        'Brews 995 brews',
        'Beans 41 beans',
        'Preparations 6 preparations',
        'Grinders 1 grinder',
      ]);
      expect(element().querySelector('canvas')).toBeNull();
      expect(element().querySelector('ion-segment')).toBeNull();
    });

    it('counts the available beans when they are chosen, and the numbers shown', async () => {
      await bed.change({
        statistics: {
          bean_scope: 'active',
          cards: { 'general.money': { pos: 4, on: false } },
        },
      });
      await fixture.whenStable();
      expect(texts(element(), 'ion-list.pages ion-label')[0]).toBe(
        'General 7 key figures',
      );
      expect(texts(element(), 'ion-list.pages ion-label')[2]).toBe(
        'Beans 23 available beans',
      );
    });

    it('opens a page of its own on a phone', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
        true,
      );
      element()
        .querySelectorAll<HTMLElement>('ion-list.pages ion-item')[2]
        .click();
      expect(navigate).toHaveBeenCalledWith(
        ['/home/profile/statistic/beans'],
        undefined,
      );
    });

    it('shows the chosen page beside the overview on a wide tablet, the period only there', async () => {
      bed.split.set(true);
      await fixture.whenStable();

      expect(texts(element(), '#statistic-pane-title')).toEqual(['General']);
      expect(element().querySelectorAll('app-statistic-range-row').length).toBe(
        1,
      );
      expect(
        element().querySelector('.bq-split-detail app-statistic-range-row'),
      ).not.toBeNull();

      const beans = element().querySelectorAll<HTMLElement>(
        'ion-list.pages ion-item',
      )[2];
      beans.click();
      await fixture.whenStable();

      expect(texts(element(), '#statistic-pane-title')).toEqual(['Beans']);
      expect(beans.getAttribute('aria-current')).toBe('true');
      expect(
        element()
          .querySelector('app-statistic-card [role=heading]')
          ?.getAttribute('aria-level'),
      ).toBe('3');
    });
  });

  describe('StatisticSectionPage', () => {
    it('shows one page with its title and Back to the overview', async () => {
      configureStatistics([
        routeAt('/home/dashboard/statistic/mills', 'mills'),
      ]);
      const fixture = TestBed.createComponent(StatisticSectionPage);
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;

      expect(texts(element, '.titles h1')).toEqual(['Grinders']);
      expect(
        element.querySelector('ion-back-button')?.getAttribute('aria-label'),
      ).toBe('Back to Statistics');
      expect(texts(element, 'ion-list.customize ion-label')).toEqual([
        'Customize Grinders 2 of 2 cards',
      ]);
    });
  });

  describe('StatisticCustomizePage', () => {
    let bed: StatisticTestBed;
    let fixture: ComponentFixture<StatisticCustomizePage>;

    function element(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    async function render(page: string): Promise<void> {
      bed = configureStatistics([
        routeAt(`/home/profile/statistic/${page}/customize`, page),
      ]);
      fixture = TestBed.createComponent(StatisticCustomizePage);
      document.body.appendChild(fixture.nativeElement);
      await fixture.whenStable();
    }

    afterEach(() => (fixture.nativeElement as HTMLElement).remove());

    it('lists the cards of the page with a switch each and the setting of the page', async () => {
      await render('beans');

      expect(texts(element(), '.titles h1')).toEqual(['Customize Beans']);
      expect(texts(element(), '#statistic-cards-head')).toEqual([
        'Cards 4 of 4 on the page',
      ]);
      expect(texts(element(), 'app-toggle-list .name')).toEqual([
        'Beans by Country',
        'Beans by Processing',
        'Beans by Roaster',
        'Average Bean Rating by Country',
      ]);
      expect(
        element()
          .querySelector('app-toggle-list ion-toggle')
          ?.getAttribute('aria-label'),
      ).toBe('Beans by Country on the page');
      expect(element().querySelector('app-choice-row')).not.toBeNull();
      expect(
        element().querySelector('ion-back-button')?.getAttribute('aria-label'),
      ).toBe('Back to Beans');
    });

    it('lists the blocks of Home with their hints and the setting of Home', async () => {
      TestBed.overrideComponent(StatisticCustomizePage, {
        remove: { imports: [HomeBlocksComponent] },
        add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      });
      bed = configureStatistics([
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              pathFromRoot: [
                { url: [{ path: 'home' }, { path: 'dashboard' }] },
                { url: [{ path: 'customize' }] },
              ],
              paramMap: convertToParamMap({}),
              data: { page: 'home' },
            },
          },
        },
      ]);
      fixture = TestBed.createComponent(StatisticCustomizePage);
      document.body.appendChild(fixture.nativeElement);
      await fixture.whenStable();

      expect(texts(element(), 'app-toggle-list .name')).toEqual([
        'Unwrap your year!',
        'Repeat',
        'Last brews',
        'Almost empty',
        'Statistics',
      ]);
      expect(texts(element(), 'app-toggle-list .hint')).toEqual([
        'only in December and January',
        'only with beans ≤ 25 %',
        'This week, Last coffee, Stock',
      ]);
      expect(
        element().querySelector('ion-back-button')?.getAttribute('aria-label'),
      ).toBe('Back to Home');
      const archived = element().querySelector(
        'ion-toggle:not(app-toggle-list ion-toggle)',
      );
      expect(archived?.textContent?.trim()).toBe('Show archived brews');

      await fixture.componentInstance.switchCard('home.low', false);

      expect(bed.change).toHaveBeenCalledOnceWith({
        statistics: {
          cards: {
            'home.recap': { pos: 1, on: true },
            'home.repeat': { pos: 2, on: true },
            'home.last': { pos: 3, on: true },
            'home.low': { pos: 4, on: false },
            'home.stats': { pos: 5, on: true },
          },
        },
      });
    });

    it('stores a switched card with the places of all cards of the page', async () => {
      await render('beans');
      const page = fixture.componentInstance;

      await page.switchCard('beans.processing', false);
      await page.move({ from: 2, to: 0 });
      await fixture.whenStable();

      expect(bed.change.calls.allArgs()).toEqual([
        [
          {
            statistics: {
              cards: {
                'beans.country': { pos: 1, on: true },
                'beans.processing': { pos: 2, on: false },
                'beans.roaster': { pos: 3, on: true },
                'beans.ratingByCountry': { pos: 4, on: true },
              },
            },
          },
        ],
        [
          {
            statistics: {
              cards: {
                'beans.roaster': { pos: 1, on: true },
                'beans.country': { pos: 2, on: true },
                'beans.processing': { pos: 3, on: false },
                'beans.ratingByCountry': { pos: 4, on: true },
              },
            },
          },
        ],
      ]);
      expect(texts(element(), '#statistic-cards-head')).toEqual([
        'Cards 3 of 4 on the page',
      ]);
      expect(page.rows()[0].name).toBe('Beans by Roaster');
    });

    it('shows the cards switched on in the preview', async () => {
      await render('brews');
      await fixture.componentInstance.switchCard('brews.perDay', false);
      const preview =
        element().querySelectorAll<HTMLElement>('ion-segment-button')[1];
      expect(preview.textContent?.trim()).toBe('Preview');
      (
        fixture.componentInstance as unknown as {
          view: { set(value: string): void };
        }
      ).view.set('preview');
      await fixture.whenStable();

      expect(element().querySelector('app-toggle-list')).toBeNull();
      expect(
        texts(
          element(),
          'app-statistic-section app-statistic-card [role=heading]',
        ),
      ).toEqual(['Total brews', 'Consumed quantity']);
      // Named as a preview, so the cards are not taken for the page itself.
      const group = element().querySelector('[role=group]');
      expect(group?.getAttribute('aria-labelledby')).toBe(
        'statistic-preview-intro',
      );
      expect(texts(element(), '#statistic-preview-intro')).toEqual([
        'This is how “Brews” looks.',
      ]);
      expect(group?.querySelector('app-statistic-section')).not.toBeNull();
    });

    it('counts archived methods in with its setting', async () => {
      await render('preps');
      element()
        .querySelector('ion-list:not(.toggle-rows) ion-toggle')
        ?.dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: false } }),
        );
      expect(bed.change).toHaveBeenCalledWith({
        statistics: { show_archived_preparations: false },
      });
    });

    it('opens the sheet of a card and comes back to its row', async () => {
      await render('mills');
      const present = jasmine.createSpy('present').and.resolveTo();
      bed.create.and.resolveTo({
        present,
        onWillDismiss: () => Promise.resolve({}),
      });

      element()
        .querySelectorAll<HTMLElement>('app-toggle-list button.open')[1]
        .click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(bed.create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          component: StatisticCardSheetComponent,
          componentProps: { page: 'mills', key: 'mills.timeline' },
        }),
      );
      expect(document.activeElement).toBe(
        element().querySelectorAll('app-toggle-list button.open')[1],
      );
    });
  });

  describe('StatisticCardSheetComponent', () => {
    it('shows a card on the page or not and moves it in the settings', async () => {
      const bed = configureStatistics();
      const fixture = TestBed.createComponent(StatisticCardSheetComponent);
      fixture.componentRef.setInput('page', 'beans');
      fixture.componentRef.setInput('key', 'beans.roaster');
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;

      expect(texts(element, '#statistic-card-sheet-title')).toEqual([
        'Beans by Roaster',
      ]);
      // A long name wraps word by word instead of ending in "…".
      expect(element.querySelector('ion-title')).toBeNull();
      expect(
        element.querySelectorAll('#statistic-card-sheet-title .bq-word').length,
      ).toBe(3);
      expect(texts(element, '.position')).toEqual(['Position 3 of 4']);
      element
        .querySelector('ion-toggle')
        ?.dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: false } }),
        );
      await fixture.whenStable();
      element.querySelector<HTMLElement>('.move-up')?.click();
      await fixture.whenStable();

      expect(bed.change.calls.allArgs()).toEqual([
        [
          {
            statistics: {
              cards: {
                'beans.country': { pos: 1, on: true },
                'beans.processing': { pos: 2, on: true },
                'beans.roaster': { pos: 3, on: false },
                'beans.ratingByCountry': { pos: 4, on: true },
              },
            },
          },
        ],
        [
          {
            statistics: {
              cards: {
                'beans.country': { pos: 1, on: true },
                'beans.roaster': { pos: 2, on: false },
                'beans.processing': { pos: 3, on: true },
                'beans.ratingByCountry': { pos: 4, on: true },
              },
            },
          },
        ],
      ]);
      // It follows the card to its new place.
      expect(texts(element, '.position')).toEqual(['Position 2 of 4']);
      expect(element.querySelector('ion-toggle')?.checked).toBeFalse();
    });
  });

  describe('the routes', () => {
    it('start the period with all time from outside and keep it between the pages', async () => {
      configureStatistics();
      const range = TestBed.inject(StatisticRangeStore);
      const router = TestBed.inject(Router);
      router.resetConfig(
        routes
          .filter((route) => route.path?.includes('statistic'))
          .map((route) => ({
            ...route,
            loadComponent: undefined,
            component: PageProbe,
          })),
      );

      range.set({ mode: 'LAST_MONTH', start: 1, end: 2 });
      await router.navigateByUrl('/profile/statistic');
      expect(range.range().mode).toBe('ALL');

      range.set({ mode: 'LAST_MONTH', start: 1, end: 2 });
      await router.navigateByUrl('/profile/statistic/beans');
      await router.navigateByUrl('/profile/statistic/beans/customize');
      await router.navigateByUrl('/profile/statistic');
      expect(range.range().mode).toBe('LAST_MONTH');

      await router.navigateByUrl('/profile/statistic/unknown');
      expect(router.url).toBe('/profile/statistic');
    });
  });
});
