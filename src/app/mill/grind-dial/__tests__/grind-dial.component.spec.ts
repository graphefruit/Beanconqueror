import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GestureController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { IGrindScale } from '../../../../interfaces/mill/iMill';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { GrindDialComponent } from '../grind-dial.component';

describe('GrindDialComponent', () => {
  const NICHE: IGrindScale = { kind: 'number', min: 0, max: 50, step: 0.5 };
  let fixture: ComponentFixture<GrindDialComponent>;
  let changes: string[];
  let ticks: number;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function range(): HTMLInputElement {
    return element().querySelector('input[type="range"]');
  }

  async function show(scale: IGrindScale, value: string): Promise<void> {
    fixture = TestBed.createComponent(GrindDialComponent);
    fixture.componentRef.setInput('scale', scale);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('label', 'Niche Zero');
    fixture.componentInstance.value.subscribe((next) => changes.push(next));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    changes = [];
    ticks = 0;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        {
          provide: HapticService,
          useValue: {
            tick: () => {
              ticks++;
              return Promise.resolve();
            },
          },
        },
        {
          provide: GestureController,
          useValue: {
            create: () => ({
              enable: () => undefined,
              destroy: () => undefined,
            }),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      MILL_GRIND_FINER: 'Feiner',
      MILL_GRIND_COARSER: 'Gröber',
      MILL_GRIND_DIAL_SCALE: 'Mahlgrad-Skala',
      MILL_GRIND_SAY_NUMBER: '{{value}}',
      MILL_GRIND_SAY_CLICKS: '{{value}} Klicks',
    });
    translate.use('de');
    spyOnProperty(navigator, 'language').and.returnValue('de-DE');
  });

  it('shows the value in the language of the app and says it on the slider', async () => {
    await show(NICHE, '12.5');

    expect(element().querySelector('.value').textContent).toBe('12,5');
    expect(range().getAttribute('aria-label')).toBe('Mahlgrad-Skala');
    expect(range().getAttribute('aria-valuetext')).toBe('12,5');
    expect(range().max).toBe('100');
    expect(range().value).toBe('25');
  });

  it('steps finer and coarser and reports the stored form', async () => {
    await show(NICHE, '12.5');
    const [finer, coarser] = [
      ...element().querySelectorAll<HTMLButtonElement>('button.step'),
    ];
    expect(finer.getAttribute('aria-label')).toBe('Feiner');
    expect(coarser.getAttribute('aria-label')).toBe('Gröber');

    coarser.click();
    finer.click();
    finer.click();

    expect(changes).toEqual(['13', '12.5', '12']);
  });

  it('moves ten steps with page up and down and stays in the scale', async () => {
    await show({ kind: 'clicks', min: 0, max: 40 }, '35');

    range().dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' }));
    range().dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' }));

    expect(changes).toEqual(['40', '30']);
  });

  it('takes the value of the slider once it is set', async () => {
    await show(NICHE, '12.5');
    range().value = '30';
    range().dispatchEvent(new Event('change'));
    expect(changes).toEqual(['15']);
  });

  it('ticks per step while swiped and reports once when let go', async () => {
    await show(NICHE, '10');
    const dial = fixture.componentInstance;

    dial.dragTo(21);
    dial.dragTo(21);
    dial.dragTo(22);
    fixture.detectChanges();
    expect(element().querySelector('.value').textContent).toBe('11');
    expect(changes).toEqual([]);
    dial.release();

    expect(ticks).toBe(2);
    expect(changes).toEqual(['11']);
  });

  it('takes free text, and an old value that does not fit, as text', async () => {
    await show(NICHE, '24 fein');
    const text =
      element().querySelector<HTMLInputElement>('input[type="text"]');
    expect(text.value).toBe('24 fein');
    expect(range()).toBeNull();

    text.value = ' 24 ';
    text.dispatchEvent(new Event('change'));
    expect(changes).toEqual(['24']);

    await show({ kind: 'text' }, '');
    expect(element().querySelector('input[type="text"]')).not.toBeNull();
  });
});
