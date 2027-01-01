import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BrewMenu } from '../../../../app/brew/brew-menu';
import de from '../../../../assets/i18n/de.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { BREW_ORDER_FIELDS } from '../../../../stores/brews/brew-field-order-rules';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { CustomParameters } from '../../custom-parameter-editor';
import { BrewCardPreviewComponent } from '../brew-card-preview.component';

/** Every field in the form; on the card rating and dose in compact, quantity and time. */
function withCard<T extends CustomParameters>(data: T): T {
  const form = data.manage_parameters as unknown as Record<string, boolean>;
  for (const key of BREW_ORDER_FIELDS) {
    form[key] = true;
  }
  const card = data.visible_list_view_parameters as unknown as Record<
    string,
    boolean
  >;
  for (const key of Object.keys(card)) {
    card[key] = [
      'rating',
      'grind_weight',
      'brew_quantity',
      'brew_time',
    ].includes(key);
  }
  (data as { card_view?: object }).card_view = {
    compact: ['rating', 'grind_weight'],
    detailed: ['brew_temperature'],
  };
  return data;
}

function method(uuid: string, name: string): Preparation {
  const preparation = withCard(new Preparation());
  preparation.config.uuid = uuid;
  preparation.name = name;
  preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  preparation.use_custom_parameters = true;
  return preparation;
}

describe('BrewCardPreviewComponent', () => {
  let fixture: ComponentFixture<BrewCardPreviewComponent>;
  let element: HTMLElement;
  let usage: ReturnType<typeof signal<Map<string, unknown>>>;
  let entries: ReturnType<typeof signal<DeepReadonly<IPreparation>[]>>;

  beforeEach(() => {
    // The text size of this page, not one a spec before left measured: at
    // 200 % the pairs of the recipe become their parts.
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
    usage = signal(new Map());
    entries = signal([]);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: BrewUsageStore, useValue: { byPreparation: usage } },
        { provide: PreparationStore, useValue: { entries } },
        {
          provide: BrewMenu,
          useValue: {
            nameOf: () => 'Kiambu AA',
            whenParts: () => ['Heute', '08:14'],
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(data: CustomParameters): Promise<void> {
    fixture = TestBed.createComponent(BrewCardPreviewComponent);
    fixture.componentRef.setInput('data', data);
    element = fixture.nativeElement as HTMLElement;
    // A phone of 390: two columns of values.
    element.style.display = 'block';
    element.style.width = '390px';
    await fixture.whenStable();
  }

  /** What `part` shows, without what only a screen reader reads. */
  const shown = (part: Element) => {
    const copy = part.cloneNode(true) as Element;
    copy.querySelectorAll('.visually-hidden').forEach((one) => one.remove());
    return (copy.textContent ?? '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  /** "Label value" of each value shown in `scope`. */
  const cells = (scope = '.values') =>
    [...element.querySelectorAll(`${scope} .bq-card-value`)]
      .filter((cell) => getComputedStyle(cell).display !== 'none')
      .map((cell) => [...cell.children].map(shown).join(' '));

  /** The rating in the head, as shown. */
  const rating = () => {
    const mark = element.querySelector('.marks app-card-rating');
    return mark ? shown(mark) : undefined;
  };

  const choose = async (label: string) => {
    [...element.querySelectorAll<HTMLButtonElement>('[role=radio]')]
      .find((chip) => chip.textContent?.trim() === label)
      ?.click();
    await fixture.whenStable();
  };

  it('shows examples without a brew of the method, and says so', async () => {
    await render(method('kalita', 'Kalita Wave'));

    expect(element.querySelector('h2')?.textContent?.trim()).toBe(
      de.FIELDS_CARD_QUESTION,
    );
    expect(element.querySelector('.sample')?.textContent?.trim()).toBe(
      'Noch keine Brühung mit Kalita Wave – die Vorschau zeigt Beispielwerte.',
    );
    expect(element.querySelector('app-list-row')?.classList).toContain(
      'bq-sample-card',
    );
    expect(element.querySelector('.title')?.textContent).toContain(
      de.BREW_CARD_PREVIEW_BEAN,
    );
    expect(rating()).toBe('★ 4,5');
    expect(cells()).toEqual([
      `${de.BREW_CARD_DOSE_AMOUNT} 15 g → 250 g`,
      `${de.BREW_CARD_RATIO_TIME} 1 : 16,7 · 2:30`,
    ]);
  });

  it('shows the values of the chosen view, a labelled group of chips', async () => {
    await render(method('kalita', 'Kalita Wave'));
    expect(
      element.querySelector('[role=radiogroup]')?.getAttribute('aria-label'),
    ).toBe(de.CARD_PREVIEW_LEVEL);

    await choose(de.CARD_LEVEL_COMPACT);
    expect(cells()).toEqual([]);
    expect(rating()).toBe('★ 4,5');
    expect(shown(element.querySelector('app-brew-line'))).toBe(
      `15 g ${de.BREW_CARD_GRIND_WEIGHT}`,
    );

    await choose(de.CARD_LEVEL_DETAILED);
    expect(cells()).toContain(`${de.BREW_DATA_BREW_TEMPERATURE} 94 °C`);
  });

  it('is only to look at: no stop for the keyboard or a screen reader in the card', async () => {
    await render(method('kalita', 'Kalita Wave'));
    expect(element.querySelector('app-list-row')?.hasAttribute('inert')).toBe(
      true,
    );
    expect(cells('.extra')).toEqual([]);
  });

  it('opens with the note once the card shows it, and only while the form has it', async () => {
    const preparation = method('kalita', 'Kalita Wave');
    preparation.visible_list_view_parameters.note = true;
    await render(preparation);
    expect(cells('.extra')).toContain(
      `${de.BREW_DATA_NOTES} ${de.PREPARATION_FIELDS_PREVIEW_SAMPLE_NOTE}`,
    );
    expect(cells('.extra')).toContain(`${de.BREW_DATA_BREW_TEMPERATURE} 94 °C`);

    preparation.manage_parameters.note = false;
    fixture.componentRef.setInput('version', 1);
    await fixture.whenStable();
    expect(cells('.extra')).toEqual([]);
  });

  it('shows the last brew of the method with its values', async () => {
    usage.set(
      new Map([
        [
          'v60',
          {
            lastBrew: {
              config: { uuid: 'b', unix_timestamp: 10 },
              method_of_preparation: 'v60',
              rating: 4,
              grind_weight: 18,
              brew_quantity: 300,
              brew_quantity_type: 'GR',
            },
          },
        ],
      ]),
    );
    await render(method('v60', 'V60'));

    expect(element.querySelector('.sample')).toBeNull();
    expect(element.querySelector('.title')?.textContent).toContain('Kiambu AA');
    expect(
      [...element.querySelectorAll('.sub .part')].map((part) =>
        part.textContent?.trim(),
      ),
    ).toEqual(['Heute 08:14', 'V60']);
    expect(rating()).toBe('★ 4');
    // The time the brew lacks keeps its place.
    expect(cells()).toEqual([
      `${de.BREW_CARD_DOSE_AMOUNT} 18 g → 300 g`,
      `${de.BREW_CARD_RATIO_TIME} 1 : 16,7 · –`,
    ]);
  });

  it('takes for the template the latest brew of the methods that follow it', async () => {
    const follows = (uuid: string, name: string) =>
      ({
        ...method(uuid, name),
        use_custom_parameters: false,
      }) as unknown as DeepReadonly<IPreparation>;
    entries.set([
      follows('a', 'AeroPress'),
      follows('c', 'Chemex'),
      method('e', 'Espresso'),
    ]);
    const brew = (uuid: string, at: number, rating: number) => ({
      lastBrew: {
        config: { uuid, unix_timestamp: at },
        method_of_preparation: uuid,
        rating,
      },
    });
    usage.set(
      new Map([
        ['a', brew('a', 5, 3)],
        ['c', brew('c', 9, 2)],
        ['e', brew('e', 20, 5)],
      ]),
    );
    const template = withCard(new Settings());
    await render(template);

    expect(rating()).toBe('★ 2');
    expect(element.querySelector('.sub')?.textContent).toContain('Chemex');
  });

  it('says of the template without a brew only that it shows examples', async () => {
    const espresso = method('e', 'Espresso');
    espresso.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    espresso.visible_list_view_parameters.brew_beverage_quantity = true;
    await render(withCard(new Settings()));
    expect(element.querySelector('.sample')?.textContent?.trim()).toBe(
      de.BREW_CARD_PREVIEW_SAMPLE_NONE,
    );

    await render(espresso);
    // Of an espresso the quantity is the beverage.
    expect(cells()).toContain(`${de.BREW_CARD_DOSE_BEVERAGE} 15 g → 230 g`);
  });
});
