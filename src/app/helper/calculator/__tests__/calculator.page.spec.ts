import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { IonInput } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { CalculatorKind, CalculatorPage } from '../calculator.page';

describe('CalculatorPage', () => {
  let fixture: ComponentFixture<CalculatorPage>;

  async function show(kind?: CalculatorKind): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [CalculatorPage],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: kind ? { kind } : {} } },
        },
      ],
    })
      .overrideComponent(CalculatorPage, {
        set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      })
      .compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      PAGE_HELPER_BREW_RATIO: 'Brew Ratio',
      PAGE_HELPER_BREW_RATIO_COFFEE_WEIGHT: 'Ground coffee weight',
      PAGE_HELPER_BREW_RATIO_WATER_WEIGHT: 'Water / espresso weight',
      PAGE_HELPER_BREW_RATIO_CALCULATED: 'Calculated Brew Ratio',
      PAGE_HELPER_BREW_RATIO_SAY: '1 to {{ratio}}',
      PAGE_HELPER_BREW_RATIO_HINT: 'Water divided by ground coffee.',
      PAGE_HELPER_WATER_HARDNESS: 'Water Hardness',
      PAGE_HELPER_WATER_HARDNESS_GERMAN_HARDNESS: 'German Degree of Hardness',
      PAGE_HELPER_WATER_HARDNESS_TOTAL_HARDNESS: 'Total Hardness',
      PAGE_HELPER_WATER_HARDNESS_AS_CACO3: 'as CaCO₃',
      WATER_NO_VALUE: 'no value',
      WATER_UNIT_PPM_SHORT: 'ppm',
      WATER_UNIT_SAY_MG_L: 'milligrams per litre',
      WATER_UNIT_SAY_DH: 'degrees of German hardness',
      WATER_UNIT_SAY_MMOL_L: 'millimoles per litre',
      WATER_UNIT_SAY_PPM: 'parts per million as calcium carbonate',
      SETTINGS_STEPPER: { UNIT_GRAMS: 'grams' },
      WATER_SECTION: {
        WATER: {
          CALCIUM: 'Calcium',
          MAGNESIUM: 'Magnesium',
          WATER_UNIT: { MG_L: 'mg/L', DH: '°dH', MMOL_L: 'mmol/L' },
        },
      },
    });
    translate.use('en');
    fixture = TestBed.createComponent(CalculatorPage);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function type(host: HTMLElement, index: number, value: string): void {
    host
      .querySelectorAll('ion-input')
      [index].dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
  }

  /** The name of a field; Ionic hands its aria-labelledby to the native input. */
  function fieldName(host: HTMLElement, index: number): string {
    const field = host.querySelectorAll('ion-input')[index];
    const named = field.querySelector('[aria-labelledby]') ?? field;
    return host.querySelector(`#${named.getAttribute('aria-labelledby')}`)
      .textContent;
  }

  const shown = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('.field-value'), (value) =>
      value.textContent.trim(),
    );
  const heard = (host: HTMLElement) =>
    Array.from(
      host.querySelectorAll('[role="status"] .visually-hidden'),
      (said) => said.textContent.trim(),
    );

  afterEach(() => jasmine.clock().uninstall());

  describe('brew ratio', () => {
    it('names each field with its unit and leads from the first to the second', async () => {
      const host = await show('ratio');
      const inputs = host.querySelectorAll('ion-input');
      expect(inputs.length).toBe(2);
      expect(fieldName(host, 0)).toBe('Ground coffee weight, grams');
      expect(fieldName(host, 1)).toBe('Water / espresso weight, grams');
      expect(inputs[0].enterkeyhint).toBe('next');
      expect(inputs[1].enterkeyhint).toBe('done');
      expect(inputs[0].getAttribute('inputmode')).toBe('decimal');
      expect(
        Array.from(host.querySelectorAll('.amount-unit'), (unit) =>
          unit.textContent.trim(),
        ),
      ).toEqual(['g', 'g']);
      expect(host.querySelector('.bq-lead').textContent).toContain(
        'Water divided by ground coffee.',
      );
    });

    it('starts empty and shows the ratio while typing, with a comma, too', async () => {
      const host = await show('ratio');
      expect(shown(host)).toEqual(['–']);
      expect(host.querySelector('.field-value').classList).toContain('none');
      expect(heard(host)).toEqual(['Calculated Brew Ratio, no value']);

      type(host, 0, '18');
      expect(shown(host)).toEqual(['–']);
      type(host, 1, '300');
      expect(shown(host)).toEqual(['1:16.7']);
      expect(host.querySelector('.field-value').classList).not.toContain(
        'none',
      );
      type(host, 0, '20,0');
      expect(shown(host)).toEqual(['1:15']);
    });

    it('says the result once typing rests for a second, not per digit', async () => {
      jasmine.clock().install();
      const host = await show('ratio');
      type(host, 0, '18');
      type(host, 1, '3');
      jasmine.clock().tick(600);
      type(host, 1, '300');
      jasmine.clock().tick(999);
      fixture.detectChanges();
      expect(heard(host)).toEqual(['Calculated Brew Ratio, no value']);
      jasmine.clock().tick(1);
      fixture.detectChanges();
      expect(heard(host)).toEqual(['Calculated Brew Ratio, 1 to 16.7']);
    });

    it('says the result at once when a field is left', async () => {
      jasmine.clock().install();
      const host = await show('ratio');
      type(host, 0, '18');
      type(host, 1, '300');
      host.querySelectorAll('ion-input')[1].dispatchEvent(new Event('ionBlur'));
      fixture.detectChanges();
      expect(heard(host)).toEqual(['Calculated Brew Ratio, 1 to 16.7']);
    });

    it('is a status region around a list, which the keyboard passes by', async () => {
      const host = await show('ratio');
      const result = host.querySelector('[role="status"]');
      expect(result).not.toBeNull();
      expect(result.querySelector('[tabindex], button')).toBeNull();
      // Ionic makes its items list items; their parent is a list.
      expect(result.querySelector('ion-list').getAttribute('role')).toBe(
        'list',
      );
    });

    it('moves on to the next field with Enter and closes the keyboard after the last', async () => {
      const host = await show('ratio');
      const inputs = fixture.debugElement
        .queryAll((element) => element.name === 'ion-input')
        .map((element) => element.injector.get(IonInput));
      const focus = spyOn(inputs[1], 'setFocus').and.resolveTo();
      const native = document.createElement('input');
      document.body.append(native);
      native.focus();
      spyOn(inputs[1], 'getInputElement').and.resolveTo(native);

      host
        .querySelectorAll('ion-input')[0]
        .dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      await fixture.whenStable();
      expect(focus).toHaveBeenCalled();

      host
        .querySelectorAll('ion-input')[1]
        .dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      await fixture.whenStable();
      await Promise.resolve();
      expect(document.activeElement).not.toBe(native);
      native.remove();
    });
  });

  describe('water hardness', () => {
    it('gives the hardness in °dH, mmol/l and ppm from calcium and magnesium in mg/l', async () => {
      const host = await show('hardness');
      expect(fieldName(host, 0)).toBe('Calcium, milligrams per litre');
      expect(fieldName(host, 1)).toBe('Magnesium, milligrams per litre');
      expect(shown(host)).toEqual(['–', '–', '–']);

      type(host, 0, '12');
      type(host, 1, '8');
      expect(shown(host)).toEqual(['3.5 °dH', '0.63 mmol/L', '63 ppm']);
      host.querySelectorAll('ion-input')[1].dispatchEvent(new Event('ionBlur'));
      fixture.detectChanges();
      expect(heard(host)).toEqual([
        'German Degree of Hardness, 3.5 degrees of German hardness',
        'Total Hardness, 0.63 millimoles per litre',
        'Total Hardness, 63 parts per million as calcium carbonate',
      ]);
    });

    it('counts a missing mineral as nothing', async () => {
      const host = await show('hardness');
      type(host, 1, '10');
      expect(shown(host)).toEqual(['2.3 °dH', '0.41 mmol/L', '41 ppm']);
    });
  });

  it('opens the brew ratio without a kind', async () => {
    const host = await show();
    expect(host.querySelectorAll('.field-value').length).toBe(1);
  });
});
