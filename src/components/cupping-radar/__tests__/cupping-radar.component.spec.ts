import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { provideTranslateService } from '@ngx-translate/core';
import { Chart, registerables } from 'chart.js';

import { ICupping } from '../../../interfaces/cupping/iCupping';
import { Announcer } from '../../../services/a11y/announcer.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { advance, withMockClock } from '../../../test-utils/fake-clock';
import { CuppingRadarComponent } from '../cupping-radar.component';

const CUPPING: ICupping = {
  dry_fragrance: 7.5,
  wet_aroma: 7,
  brightness: 6.5,
  flavor: 8,
  body: 6,
  finish: 7.2,
  sweetness: 6.8,
  clean_cup: 7,
  complexity: 6.5,
  uniformity: 8.5,
  cuppers_correction: 4.5,
  notes: 'Juicy',
};

describe('CuppingRadarComponent', () => {
  let fixture: ComponentFixture<CuppingRadarComponent>;
  let changes: ICupping[];
  let chartData: jasmine.Spy;

  beforeAll(() => Chart.register(...registerables));

  beforeEach(() => {
    chartData = jasmine
      .createSpy('getCuppingChartData')
      .and.callFake((cupping: ICupping) => ({
        type: 'radar',
        data: {
          labels: Array(10).fill(''),
          datasets: [
            {
              data: [
                cupping.dry_fragrance,
                cupping.wet_aroma,
                cupping.brightness,
                cupping.flavor,
                cupping.body,
                cupping.finish,
                cupping.sweetness,
                cupping.clean_cup,
                cupping.complexity,
                cupping.uniformity,
              ],
            },
          ],
        },
        options: { animation: false },
      }));
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: UIBrewHelper, useValue: { getCuppingChartData: chartData } },
        { provide: UIAlert, useValue: {} },
        { provide: Announcer, useValue: { announce: () => undefined } },
      ],
    });
  });

  function open(cupping: ICupping): void {
    fixture = TestBed.createComponent(CuppingRadarComponent);
    fixture.componentRef.setInput('cupping', cupping);
    changes = [];
    fixture.componentInstance.cuppingChange.subscribe((change) =>
      changes.push(change),
    );
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const badges = () =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('ion-badge'),
      (badge) => badge.textContent,
    );
  const canvas = () =>
    (fixture.nativeElement as HTMLElement).querySelector('canvas');
  const chart = () => Chart.getChart(canvas());
  const ranges = () => fixture.debugElement.queryAll(By.css('ion-range'));
  /** Runs the change detection that ngModel still scheduled. */
  const settleView = () => advance();

  it('shows each value, the correction and the score of the cupping', () => {
    open(CUPPING);
    expect(badges()).toEqual([
      '7.5',
      '7.0',
      '6.5',
      '8.0',
      '6.0',
      '7.2',
      '6.8',
      '7.0',
      '6.5',
      '8.5',
      '4.5',
    ]);
    expect(text()).toContain('CUPPING_SCORE_CUPPERS_CORRECTION 4.5');
    expect(text()).toContain('CUPPING_SCORE: 75.5');
    expect(ranges().length).toBe(11);
  });

  it('only shows the diagram, the values and the note when read only', () => {
    fixture = TestBed.createComponent(CuppingRadarComponent);
    fixture.componentRef.setInput('cupping', CUPPING);
    fixture.componentRef.setInput('readonly', true);
    fixture.detectChanges();

    expect(canvas()).not.toBeNull();
    expect(badges().length).toBe(11);
    expect(ranges().length).toBe(0);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('ion-textarea'),
    ).toBeNull();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.note')
        ?.textContent,
    ).toBe('Juicy');
  });

  it('shows 0 for values missing from stored data', () => {
    open({ body: 3 } as ICupping);
    expect(badges()).toEqual([
      '0.0',
      '0.0',
      '0.0',
      '0.0',
      '3.0',
      '0.0',
      '0.0',
      '0.0',
      '0.0',
      '0.0',
      '0.0',
    ]);
    expect(text()).toContain('CUPPING_SCORE: 3.0');
  });

  it('hands on a changed value with the new score, the input stays as it was', () => {
    const cupping = { ...CUPPING };
    open(cupping);
    ranges()[4].triggerEventHandler('ngModelChange', 6.2);
    fixture.detectChanges();

    expect(changes).toEqual([{ ...CUPPING, body: 6.2 }]);
    expect(badges()[4]).toBe('6.2');
    expect(text()).toContain('CUPPING_SCORE: 75.7');
    expect(cupping).toEqual(CUPPING);
  });

  it('hands on changed notes', () => {
    open(CUPPING);
    fixture.debugElement
      .query(By.css('ion-textarea'))
      .triggerEventHandler('ngModelChange', 'Juicy, sweet');
    expect(changes).toEqual([{ ...CUPPING, notes: 'Juicy, sweet' }]);
  });

  it(
    'draws the radar and follows the values once the sliders rest',
    withMockClock(async () => {
      open(CUPPING);
      expect(chartData).toHaveBeenCalledOnceWith(CUPPING);
      expect(chart().data.datasets[0].data[4]).toBe(6);

      ranges()[4].triggerEventHandler('ngModelChange', 9);
      fixture.detectChanges();
      jasmine.clock().tick(999);
      expect(chart().data.datasets[0].data[4]).toBe(6);
      jasmine.clock().tick(1);
      expect(chart().data.datasets[0].data[4]).toBe(9);

      fixture.destroy();
      await settleView();
    }),
  );

  it(
    'updates the chart once after it is drawn, then only for changed axes',
    withMockClock(async () => {
      open(CUPPING);
      const update = spyOn(chart(), 'update');
      jasmine.clock().tick(1000);
      // Applies the size of the card, which has no width yet at the first draw.
      expect(update).toHaveBeenCalledTimes(1);
      update.calls.reset();

      ranges()[10].triggerEventHandler('ngModelChange', 1);
      fixture.debugElement
        .query(By.css('ion-textarea'))
        .triggerEventHandler('ngModelChange', 'Sweet');
      fixture.detectChanges();
      jasmine.clock().tick(1000);
      expect(update).not.toHaveBeenCalled();
      fixture.destroy();
      await settleView();
    }),
  );

  it(
    'destroys the chart and stops following with the component',
    withMockClock(async () => {
      open(CUPPING);
      const drawn = chart();
      const update = spyOn(drawn, 'update').and.callThrough();
      ranges()[0].triggerEventHandler('ngModelChange', 1);
      fixture.detectChanges();
      const element = canvas();
      fixture.destroy();
      jasmine.clock().tick(1000);

      expect(Chart.getChart(element)).toBeUndefined();
      expect(update).not.toHaveBeenCalled();
      await settleView();
    }),
  );
});
