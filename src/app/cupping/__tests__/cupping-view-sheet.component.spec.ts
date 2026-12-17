import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { cuppingWork } from '../../../stores/cupping/cupping-rules';
import { CuppingViewSheetComponent } from '../cupping-view-sheet/cupping-view-sheet.component';

describe('CuppingViewSheetComponent', () => {
  let fixture: ComponentFixture<CuppingViewSheetComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function show(body: number, chartOnly = false): Promise<void> {
    fixture = TestBed.createComponent(CuppingViewSheetComponent);
    fixture.componentRef.setInput('work', cuppingWork({ body, notes: '' }));
    fixture.componentRef.setInput('chartOnly', chartOnly);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CuppingViewSheetComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      CUPPING_SCORE_BODY: 'Körper',
      A11Y: { STEPPER_UNSET: 'nicht gesetzt' },
    });
    translate.use('de');
  });

  it('shows the score, the set features and every value, a missing one as not set', async () => {
    await show(7.5);
    expect(element().querySelector('.score b').textContent.trim()).toBe('7,5');
    expect(element().querySelector('.part')).not.toBeNull();
    const values = [...element().querySelectorAll('dd')].map((value) =>
      value.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(values.length).toBe(11);
    expect(values[4]).toBe('7,5');
    expect(values[0]).toBe('–nicht gesetzt');
    expect(element().querySelector('ion-button')).not.toBeNull();
  });

  it('is only the diagram when the page opens it', async () => {
    await show(0, true);
    expect(element().querySelector('.score')).toBeNull();
    expect(element().querySelector('ion-button')).toBeNull();
  });
});
