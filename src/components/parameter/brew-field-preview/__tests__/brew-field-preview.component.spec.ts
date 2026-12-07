import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BREW_ORDER_FIELDS } from '../../../../stores/brews/brew-field-order-rules';
import { BrewFieldPreviewComponent } from '../brew-field-preview.component';

describe('BrewFieldPreviewComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [BrewFieldPreviewComponent, TranslateModule.forRoot()],
      providers: [provideZonelessChangeDetection()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  /** A pour-over with bean, method, grind size, time and rating only. */
  function method(): Preparation {
    const preparation = new Preparation();
    preparation.name = 'V60 02';
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    for (const key of BREW_ORDER_FIELDS) {
      (preparation.manage_parameters as unknown as Record<string, boolean>)[
        key
      ] = [
        'bean_type',
        'method_of_preparation',
        'grind_size',
        'brew_time',
        'rating',
      ].includes(key);
    }
    return preparation;
  }

  async function render(
    data: Preparation,
  ): Promise<ComponentFixture<BrewFieldPreviewComponent>> {
    const fixture = TestBed.createComponent(BrewFieldPreviewComponent);
    fixture.componentRef.setInput('data', data);
    await fixture.whenStable();
    return fixture;
  }

  const texts = (fixture: ComponentFixture<unknown>, selector: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll(selector)].map(
      (element) => element.textContent?.replace(/\s+/g, ' ').trim(),
    );

  it('shows the fields of the form in its order, the blocks before the first measured one', async () => {
    const fixture = await render(method());

    expect(texts(fixture, 'h2')).toEqual(['Vorschau · V60 02']);
    expect(texts(fixture, '.cap')).toEqual([`So sieht „${de.ADD_BREW}“ aus.`]);
    expect(texts(fixture, '.field .label')).toEqual([
      de.BREW_DATA_BEAN_TYPE,
      de.BREW_DATA_GRIND_SIZE,
      de.BREW_DATA_PREPARATION_METHOD,
      `${de.PREPARATION_FORM_MACHINE} · ${de.PREPARATION_MACHINE_DEVICES}`,
      de.BREW_DATA_TIME,
      de.BREW_DATA_RATING,
    ]);
    expect(texts(fixture, '.field .value')).toEqual([
      '–',
      '–',
      '–',
      '–',
      '–',
      '–',
    ]);
    expect(texts(fixture, '.src')).toEqual([]);
  });

  it('shows example values of the preset fields and says they are preset', async () => {
    const preparation = method();
    preparation.manage_parameters.set_last_coffee_brew = true;
    const fixture = await render(preparation);

    // Grind size, bean and time are preset by default, the method never.
    expect(texts(fixture, '.src')).toEqual([
      'Ausgefüllt wie letzte Brühung · 3 Felder',
    ]);
    expect(texts(fixture, '.field .value')).toEqual([
      '–',
      '24',
      '–',
      '–',
      '2:30',
      '–',
    ]);
    expect(texts(fixture, '.field .meta').length).toBe(3);
  });

  it('follows a change of the method it is told of', async () => {
    const preparation = method();
    const fixture = await render(preparation);

    preparation.manage_parameters.note = true;
    fixture.componentRef.setInput('version', 1);
    await fixture.whenStable();

    expect(texts(fixture, '.field .label')).toContain(de.BREW_DATA_NOTES);
  });
});
