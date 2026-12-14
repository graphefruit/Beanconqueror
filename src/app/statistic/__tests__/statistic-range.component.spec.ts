import { ComponentFixture, TestBed } from '@angular/core/testing';

import { StatisticRangeStore } from '../../../stores/statistics/statistic-range.store';
import {
  at,
  configureStatistics,
  StatisticTestBed,
  useEnglishMonths,
} from '../../../test-utils/statistic-test-setup';
import { StatisticRangeRowComponent } from '../range/statistic-range-row.component';
import { StatisticRangeSheetComponent } from '../range/statistic-range-sheet.component';

describe('the period of the statistics', () => {
  useEnglishMonths();

  let bed: StatisticTestBed;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-03-15T12:00:00'));
    bed = configureStatistics();
  });

  afterEach(() => jasmine.clock().uninstall());

  describe('StatisticRangeSheetComponent', () => {
    let fixture: ComponentFixture<StatisticRangeSheetComponent>;
    let dismiss: jasmine.Spy;

    function element(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    function rows(): HTMLElement[] {
      return [...element().querySelectorAll<HTMLElement>('[role=radio]')];
    }

    function press(row: HTMLElement, key: string): void {
      row.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    }

    beforeEach(async () => {
      dismiss = bed.dismiss;
      fixture = TestBed.createComponent(StatisticRangeSheetComponent);
      document.body.appendChild(fixture.nativeElement);
      await fixture.whenStable();
    });

    afterEach(() => element().remove());

    it('names the five periods with what they mean today, the chosen one checked', () => {
      expect(
        rows().map((row) => row.textContent?.replace(/\s+/g, ' ').trim()),
      ).toEqual([
        'All time since March 2019',
        'This month March 2026',
        'Last month February 2026',
        'This year 2026',
        'Custom 01.03. to 15.03.2026',
      ]);
      expect(rows()[0].getAttribute('aria-checked')).toBe('true');
      expect(
        element()
          .querySelector('[role=radiogroup]')
          ?.getAttribute('aria-labelledby'),
      ).toBe('statistic-range-title');
    });

    it('says since when the page counts: Beans its beans, Brews its brews', async () => {
      fixture.componentRef.setInput('place', 'beans');
      await fixture.whenStable();

      expect(rows()[0].textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'All time since March 2025',
      );

      fixture.componentRef.setInput('place', 'brews');
      await fixture.whenStable();

      expect(rows()[0].textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'All time since June 2020',
      );
    });

    it('does not choose a period with the arrow keys', async () => {
      rows()[0].focus();
      press(rows()[0], 'ArrowDown');
      press(rows()[1], 'ArrowDown');
      await fixture.whenStable();

      expect(document.activeElement).toBe(rows()[2]);
      expect(TestBed.inject(StatisticRangeStore).range().mode).toBe('ALL');
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('takes a period with Enter and closes', async () => {
      rows()[0].focus();
      press(rows()[0], 'End');
      press(rows()[4], 'ArrowUp');
      press(rows()[3], 'Enter');
      await fixture.whenStable();

      const range = TestBed.inject(StatisticRangeStore).range();
      expect(range).toEqual({
        mode: 'THIS_YEAR',
        start: at('2026-01-01T00:00:00'),
        end: at('2026-12-31T23:59:59'),
      });
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    });

    it('stays open for a custom period with From and To, from the first of the month to today', async () => {
      rows()[4].click();
      await fixture.whenStable();

      expect(dismiss).not.toHaveBeenCalled();
      expect(TestBed.inject(StatisticRangeStore).range()).toEqual({
        mode: 'CUSTOM',
        start: at('2026-03-01T00:00:00'),
        end: at('2026-03-15T23:59:59'),
      });
      expect(
        [...element().querySelectorAll('ion-list.custom ion-label')].map(
          (label) => label.textContent?.trim(),
        ),
      ).toEqual(['From', 'To']);
    });

    it('takes the dates of a custom period, the earlier first, and closes after To', async () => {
      rows()[4].click();
      await fixture.whenStable();
      const popover = { dismiss: jasmine.createSpy('dismiss') };
      const component = fixture.componentInstance as unknown as {
        changedStart(event: object, popover: object): void;
        changedEnd(event: object, popover: object): void;
      };

      component.changedStart(
        { detail: { value: '2026-03-20T10:00:00' } },
        popover,
      );
      component.changedEnd(
        { detail: { value: ['2026-02-10T10:00:00'] } },
        popover,
      );

      expect(TestBed.inject(StatisticRangeStore).range()).toEqual({
        mode: 'CUSTOM',
        start: at('2026-02-10T00:00:00'),
        end: at('2026-03-20T23:59:59'),
      });
      expect(popover.dismiss).toHaveBeenCalledTimes(2);
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    });

    it('closes with ×', async () => {
      element().querySelector<HTMLElement>('ion-buttons ion-button')?.click();
      await fixture.whenStable();
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    });
  });

  describe('StatisticRangeSheetComponent after midnight of the last day of a month', () => {
    it('names and sets the periods of the day the statistics were entered, as their pages count', async () => {
      const range = TestBed.inject(StatisticRangeStore);
      jasmine.clock().mockDate(new Date('2026-04-02T00:30:00'));
      const fixture = TestBed.createComponent(StatisticRangeSheetComponent);
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.textContent).toContain('This month March 2026');

      element.querySelectorAll<HTMLElement>('[role=radio]')[1].click();

      expect(range.range().start).toBe(at('2026-03-01T00:00:00'));
    });
  });

  describe('StatisticRangeRowComponent', () => {
    it('names the period with what it means and opens the sheet', async () => {
      const present = jasmine.createSpy('present').and.resolveTo();
      bed.create.and.resolveTo({ present });
      TestBed.inject(StatisticRangeStore).set({
        mode: 'THIS_YEAR',
        start: at('2026-01-01T00:00:00'),
        end: at('2026-12-31T23:59:59'),
      });
      const fixture = TestBed.createComponent(StatisticRangeRowComponent);
      fixture.componentRef.setInput('extra', 'by roast date');
      await fixture.whenStable();
      const row = (fixture.nativeElement as HTMLElement).querySelector(
        'ion-item',
      );

      expect(
        [...(row?.querySelectorAll('p') ?? [])].map((line) =>
          line.textContent?.trim(),
        ),
      ).toEqual(['This year · 2026', 'by roast date']);
      // Said with commas, not with the dot between the words.
      expect(row?.querySelector('ion-label')?.textContent).toContain(
        'Period, This year, 2026, by roast date',
      );
      expect(
        [...(row?.querySelectorAll('ion-label > [aria-hidden=true]') ?? [])]
          .length,
      ).toBe(3);
      expect(row?.getAttribute('aria-haspopup')).toBe('dialog');

      row?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      expect(bed.create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          component: StatisticRangeSheetComponent,
          cssClass: 'bq-sheet',
          initialBreakpoint: 1,
          componentProps: { place: 'overview' },
        }),
      );
      expect(present).toHaveBeenCalled();
    });

    it('says since when the page Beans counts its beans, and the sheet too', async () => {
      bed.create.and.resolveTo({ present: () => Promise.resolve() });
      const fixture = TestBed.createComponent(StatisticRangeRowComponent);
      fixture.componentRef.setInput('place', 'beans');
      await fixture.whenStable();
      const row = (fixture.nativeElement as HTMLElement).querySelector(
        'ion-item',
      );

      expect(row?.querySelector('p')?.textContent?.trim()).toBe(
        'All time · since March 2025',
      );
      row?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      expect(bed.create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ componentProps: { place: 'beans' } }),
      );
    });
  });
});
