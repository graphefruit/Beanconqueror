import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import {
  BREW_ORDER_FIELDS,
  newInstallBrewOrder,
} from '../../../../stores/brews/brew-field-order-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { injectTakeOver } from '../../custom-parameter-editor';
import { BrewFieldPreviewComponent } from '../brew-field-preview.component';

describe('BrewFieldPreviewComponent', () => {
  let template: Settings;

  beforeEach(() => {
    template = new Settings();
    TestBed.configureTestingModule({
      imports: [BrewFieldPreviewComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: SettingsStore, useValue: { settings: signal(template) } },
      ],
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
    preparation.use_custom_parameters = true;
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
    data: Preparation | Settings,
  ): Promise<ComponentFixture<BrewFieldPreviewComponent>> {
    const fixture = TestBed.createComponent(BrewFieldPreviewComponent);
    fixture.componentRef.setInput('data', data);
    tell(fixture, data);
    await fixture.whenStable();
    return fixture;
  }

  /** What a new brew takes over, worked out anew after a change of `data`. */
  function tell(
    fixture: ComponentFixture<BrewFieldPreviewComponent>,
    data: Preparation | Settings,
  ): void {
    fixture.componentRef.setInput(
      'takes',
      TestBed.runInInjectionContext(injectTakeOver)(data),
    );
  }

  /** An old method that was stored before it had a style. */
  function oldPortafilter(): Preparation {
    const preparation = method();
    preparation.type = PREPARATION_TYPES.PORTAFILTER;
    preparation.style_type = undefined;
    preparation.manage_parameters.brew_quantity = true;
    return preparation;
  }

  const texts = (fixture: ComponentFixture<unknown>, selector: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll(selector)].map(
      (element) => element.textContent?.replace(/\s+/g, ' ').trim(),
    );

  it('shows the form of the type for an old method without a style', async () => {
    const fixture = await render(oldPortafilter());

    // An espresso has no brew quantity.
    expect(texts(fixture, '.field .label')).not.toContain(
      de.BREW_DATA_BREW_QUANTITY,
    );
  });

  it('shows the fields of the form in its order, the blocks before the first measured one', async () => {
    const fixture = await render(method());

    expect(texts(fixture, '.field .label')).toEqual([
      de.BREW_DATA_BEAN_TYPE,
      de.BREW_DATA_GRIND_SIZE,
      de.BREW_DATA_PREPARATION_METHOD,
      // Without a machine only the devices.
      de.PREPARATION_MACHINE_DEVICES,
      de.BREW_DATA_TIME,
      de.BREW_DATA_RATING,
    ]);
    // The method is the one of the preview; the others are empty.
    expect(texts(fixture, '.field .value')).toEqual([
      '–',
      '–',
      'V60 02',
      '–',
      '–',
      '–',
    ]);
    expect(texts(fixture, '.src')).toEqual([]);
  });

  it('shows the form of the template, which has no method and no machine', async () => {
    const template = new Settings();
    for (const key of BREW_ORDER_FIELDS) {
      (template.manage_parameters as unknown as Record<string, boolean>)[key] =
        ['bean_type', 'method_of_preparation', 'brew_time'].includes(key);
    }
    const fixture = await render(template);

    expect(texts(fixture, '.field .label')).toEqual([
      de.BREW_DATA_BEAN_TYPE,
      de.BREW_DATA_PREPARATION_METHOD,
      de.PREPARATION_MACHINE_DEVICES,
      de.BREW_DATA_TIME,
    ]);
    // The method is the one each brew chooses.
    expect(texts(fixture, '.field .value')).toEqual(['–', '–', '–', '–']);
  });

  it('names each field once for screen readers, as an entry of a list', async () => {
    const preparation = method();
    preparation.manage_parameters.set_last_coffee_brew = true;
    const fixture = await render(preparation);
    const element = fixture.nativeElement as HTMLElement;
    // One list like the one form, no list per card.
    const lists = element.querySelectorAll<HTMLElement>('[role="list"]');
    const entries = [...lists[0].querySelectorAll<HTMLElement>('.field')];

    expect(lists.length).toBe(1);
    expect(lists[0].getAttribute('aria-labelledby')).toBe(
      'brew-field-preview-title',
    );
    expect(entries.length).toBe(6);
    expect(entries.every((entry) => entry.role === 'listitem')).toBeTrue();
    expect(texts(fixture, '.field .visually-hidden').slice(0, 3)).toEqual([
      `${de.BREW_DATA_BEAN_TYPE}: Kiambu AA, vorbelegt`,
      `${de.BREW_DATA_GRIND_SIZE}: 24 Klicks, vorbelegt`,
      `${de.BREW_DATA_PREPARATION_METHOD}: V60 02`,
    ]);
    expect(texts(fixture, '.field .visually-hidden')).toContain(
      `${de.BREW_DATA_RATING}: leer`,
    );
    expect(
      [...element.querySelectorAll('.field .label, .field .value')].every(
        (part) => part.closest('[aria-hidden="true"]'),
      ),
    ).toBeTrue();
  });

  it('shows as preset what the template takes over where the own switch is off', async () => {
    template.manage_parameters.set_last_coffee_brew = true;
    template.default_last_coffee_parameters.brew_time = false;
    const fixture = await render(method());

    expect(texts(fixture, '.src')).toEqual([
      'Vorbelegt wie letzte Brühung · 2 Felder',
    ]);
    expect(texts(fixture, '.field .value').slice(0, 2)).toEqual([
      'Kiambu AA',
      '24 Klicks',
    ]);
  });

  it('leaves out the first drip of a filter that follows the template, as its form does', async () => {
    const preparation = method();
    preparation.manage_parameters.coffee_first_drip_time = true;
    expect(texts(await render(preparation), '.field .label')).toContain(
      de.BREW_DATA_COFFEE_FIRST_DRIP_TIME,
    );

    preparation.use_custom_parameters = false;
    expect(texts(await render(preparation), '.field .label')).not.toContain(
      de.BREW_DATA_COFFEE_FIRST_DRIP_TIME,
    );
  });

  it('names the block after the machine of the method', async () => {
    const preparation = method();
    preparation.connectedPreparationDevice.type = PreparationDeviceType.XENIA;
    const fixture = await render(preparation);

    expect(texts(fixture, '.field .label')).toContain(
      `${de.PREPARATION_FORM_MACHINE} · ${de.PREPARATION_MACHINE_DEVICES}`,
    );
  });

  it('shows example values of all preset fields under one line of where they come from', async () => {
    const preparation = method();
    preparation.manage_parameters.set_last_coffee_brew = true;
    for (const key of ['mill', 'water', 'vessel', 'mill_speed']) {
      (preparation.manage_parameters as unknown as Record<string, boolean>)[
        key
      ] = true;
      (
        preparation.default_last_coffee_parameters as unknown as Record<
          string,
          boolean
        >
      )[key] = true;
    }
    const fixture = await render(preparation);
    const value = (label: string) =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('.field')]
        .find((field) => field.querySelector('.label')?.textContent === label)
        ?.querySelector('.value')?.textContent;

    expect(texts(fixture, '.src')).toEqual([
      'Vorbelegt wie letzte Brühung · 7 Felder',
    ]);
    expect(value(de.BREW_DATA_BEAN_TYPE)).toBe('Kiambu AA');
    expect(value(de.BREW_DATA_GRIND_SIZE)).toBe('24 Klicks');
    expect(value(de.BREW_DATA_MILL)).toBe('Comandante C40');
    expect(value(de.BREW_DATA_MILL_SPEED)).toBe('800 U/min');
    expect(value(de.BREW_DATA_TIME)).toBe('2:30');
    expect(value(de.BREW_DATA_WATER)).toBe('Volvic');
    expect(value(de.BREW_DATA_VESSEL)).not.toBe('–');
    expect(texts(fixture, '.field .meta')).toEqual([]);
  });

  /** The method with ground coffee, water and brew temperature preset. */
  function withRatioExamples(): Preparation {
    const preparation = method();
    Object.assign(preparation.brew_order, newInstallBrewOrder());
    preparation.manage_parameters.set_last_coffee_brew = true;
    for (const key of ['grind_weight', 'brew_quantity', 'brew_temperature']) {
      (preparation.manage_parameters as unknown as Record<string, boolean>)[
        key
      ] = true;
      (
        preparation.default_last_coffee_parameters as unknown as Record<
          string,
          boolean
        >
      )[key] = true;
    }
    return preparation;
  }

  it('shows ground coffee, water and brew temperature side by side with the ratio of the examples', async () => {
    const preparation = withRatioExamples();
    const fixture = await render(preparation);

    expect(texts(fixture, '.card.grid .field .label')).toEqual([
      de.BREW_DATA_GRIND_WEIGHT,
      de.BREW_DATA_BREW_QUANTITY,
      de.BREW_INFORMATION_BREW_RATIO,
      de.BREW_DATA_BREW_TEMPERATURE,
    ]);
    expect(texts(fixture, '.card.grid .field .value')).toEqual([
      '15 g',
      '250 g',
      '1:16,7',
      '94 °C',
    ]);

    (
      preparation.default_last_coffee_parameters as unknown as Record<
        string,
        boolean
      >
    ).brew_quantity = false;
    tell(fixture, preparation);
    await fixture.whenStable();
    expect(texts(fixture, '.card.grid .field .value')[2]).toBe('–');
  });

  it('says the preview anew when the language of the app changes', async () => {
    const fixture = await render(withRatioExamples());
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);

    translate.use('en');
    await fixture.whenStable();

    expect(texts(fixture, '.card.grid .field .label')[0]).toBe(
      en.BREW_DATA_GRIND_WEIGHT,
    );
    expect(texts(fixture, '.card.grid .field .value')[2]).toBe('1:16.7');
  });

  it('shows the ratio in Traditional Chinese, whose app language Intl does not take as it is', async () => {
    TestBed.inject(TranslateService).use('zh_TW');
    const fixture = await render(withRatioExamples());

    expect(texts(fixture, '.card.grid .field .value')[2]).toBe('1:16.7');
  });

  it('says one field where one is preset', async () => {
    const preparation = method();
    preparation.manage_parameters.set_last_coffee_brew = true;
    for (const key of ['bean_type', 'grind_size']) {
      (
        preparation.default_last_coffee_parameters as unknown as Record<
          string,
          boolean
        >
      )[key] = false;
    }
    const fixture = await render(preparation);

    expect(texts(fixture, '.src')).toEqual([
      'Vorbelegt wie letzte Brühung · 1 Feld',
    ]);
  });

  it('follows a change of the method it is told of', async () => {
    const preparation = method();
    const fixture = await render(preparation);

    preparation.manage_parameters.note = true;
    tell(fixture, preparation);
    await fixture.whenStable();

    expect(texts(fixture, '.field .label')).toContain(de.BREW_DATA_NOTES);
  });
});
