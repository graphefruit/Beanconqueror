import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../../../../assets/i18n/de.json';
import english from '../../../../assets/i18n/en.json';
import {
  FILTER_EXTRACTION_SCALE,
  layoutExtractionChart,
} from '../../../../stores/brews/extraction-chart-rules';
import { ExtractionChartComponent } from '../extraction-chart.component';

describe('ExtractionChartComponent', () => {
  let fixture: ComponentFixture<ExtractionChartComponent>;

  const element = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    [...element().querySelectorAll(selector)].map(({ textContent }) =>
      textContent.trim(),
    );

  async function show(inputs: object): Promise<void> {
    Object.entries(inputs).forEach(([name, value]) =>
      fixture.componentRef.setInput(name, value),
    );
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.setTranslation('en', english);
    translate.use('de');
    fixture = TestBed.createComponent(ExtractionChartComponent);
    await show({ chart: undefined, name: 'TDS 1,38 %' });
  });

  it('is a picture with a name, which is empty until somebody has laid it out', async () => {
    const picture = element().querySelector('svg');
    expect(picture.getAttribute('role')).toBe('img');
    expect(picture.getAttribute('aria-label')).toBe('TDS 1,38 %');
    expect(picture.hasAttribute('viewBox')).toBeFalse();
    expect(picture.childElementCount).toBe(0);

    const brew = { yield: 21, tds: 1.38 };
    await show({
      chart: layoutExtractionChart(FILTER_EXTRACTION_SCALE, 378, 350, brew),
      viewBox: '0 0 378 350',
    });

    expect(picture.getAttribute('viewBox')).toBe('0 0 378 350');
    expect(picture.firstElementChild.getAttribute('aria-hidden')).toBe('true');
    expect(element().querySelectorAll('.zone').length).toBe(9);
    expect(element().querySelectorAll('.point').length).toBe(1);
  });

  it('names its zones in the language of the app, line by line', async () => {
    const brew = { yield: 21, tds: 1.38 };
    await show({
      chart: layoutExtractionChart(FILTER_EXTRACTION_SCALE, 378, 350, brew),
    });
    expect(texts('.zone:first-of-type tspan')).toEqual([
      'STARK',
      'unterextrahiert',
    ]);
    expect(texts('.title')).toEqual([
      'Extraktionsausbeute %',
      'Gelöste Stoffe (TDS %)',
    ]);

    TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(texts('.zone:first-of-type tspan')).toEqual([
      'STRONG',
      'underextracted',
    ]);
  });
});
