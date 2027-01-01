import {
  Component,
  computed,
  signal,
  ViewEncapsulation,
  WritableSignal,
} from '@angular/core';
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
  BrewOrderField,
} from '../../../../stores/brews/brew-field-order-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewFieldPreviewComponent } from '../../brew-field-preview/brew-field-preview.component';
import {
  CustomParameters,
  injectTakeOver,
} from '../../custom-parameter-editor';
import { BrewFormPreviewComponent } from '../brew-form-preview.component';

@Component({
  imports: [BrewFormPreviewComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  styles: `
    /* As the body of the app, which also hides what is only said. */
    .page {
      font-family: Inter;
      line-height: 1.4;
    }

    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      white-space: nowrap;
    }
  `,
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-brew-field-preview [data]="data()" [takes]="takes()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly data = signal<CustomParameters>(new Settings());
  public readonly version = signal(0);
  private readonly takeOverOf = injectTakeOver();
  protected readonly takes = computed(() => {
    this.version();
    return this.takeOverOf(this.data());
  });
}

/** Has these fields and no others, all taken over from the last brew. */
function withFields<T extends Preparation | Settings>(
  data: T,
  fields: readonly BrewOrderField[],
): T {
  for (const key of BREW_ORDER_FIELDS) {
    data.manage_parameters[key] = fields.includes(key);
    Object.assign(data.default_last_coffee_parameters, { [key]: true });
  }
  data.manage_parameters.set_last_coffee_brew = true;
  return data;
}

function method(
  fields: readonly BrewOrderField[] = BREW_ORDER_FIELDS,
  style = PREPARATION_STYLE_TYPE.POUR_OVER,
): Preparation {
  const preparation = withFields(new Preparation(), fields);
  preparation.name = 'V60 02';
  preparation.style_type = style;
  preparation.use_custom_parameters = true;
  return preparation;
}

describe('The preview of the form that is built anew', () => {
  let fixture: ComponentFixture<HostComponent>;
  let settings: WritableSignal<Settings>;

  beforeEach(() => {
    settings = signal(new Settings());
    TestBed.configureTestingModule({
      imports: [HostComponent, BrewFieldPreviewComponent],
      providers: [
        provideTranslateService(),
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.setTranslation('en', en);
    translate.use('de');
  });
  afterEach(() => {
    (fixture.nativeElement as HTMLElement).remove();
    document.documentElement.style.fontSize = '';
  });

  async function show(data: CustomParameters): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.componentInstance.data.set(data);
    await fixture.whenStable();
  }

  const all = (selector: string, within: ParentNode = root()) => [
    ...within.querySelectorAll<HTMLElement>(selector),
  ];
  const root = () => fixture.nativeElement as HTMLElement;
  const textOf = (part: Element) =>
    part.textContent.replace(/\s+/g, ' ').replaceAll('\u00ad', '').trim();
  /** "Mahlgrad: 24 Klicks" of each box, as somebody sees it. */
  const boxesIn = (part: ParentNode) =>
    all('.box', part).map((box) =>
      all('.name, .value', box).map(textOf).join(': '),
    );
  const cards = () =>
    all('.card').map((card) => textOf(card.querySelector('h2')));
  const cardOf = (heading: string) =>
    all('.card').find((card) => textOf(card.querySelector('h2')) === heading);

  it('shows the form of the type for an old method without a style', async () => {
    const espresso = method(BREW_ORDER_FIELDS, PREPARATION_STYLE_TYPE.ESPRESSO);
    await show(espresso);
    const expected = boxesIn(root());
    fixture.destroy();
    root().remove();

    const old = method(BREW_ORDER_FIELDS, undefined);
    old.type = PREPARATION_TYPES.PORTAFILTER;
    old.style_type = undefined;
    await show(old);
    expect(boxesIn(root())).toEqual(expected);
  });

  it('shows on the dark head what a brew begins with, in the rows of the form', async () => {
    await show(method());

    expect(all('.head.bq-on-head').length).toBe(1);
    expect(all('.head .boxes').map(boxesIn)).toEqual([
      ['Bohnensorte: Kiambu AA'],
      ['Zubereitung: V60 02', 'Mühle: Comandante C40'],
      [
        'Mahlgrad: 24 Klicks',
        'Dosis: 15 g',
        'Ziel: 250 g',
        'Wassermenge: 250 g',
      ],
      ['Brühverhältnis: 1 : 16,7', 'Brühtemperatur: 94 °C'],
    ]);
  });

  it('shows below it the cards of the form with their fields', async () => {
    await show(method());

    expect(cards()).toEqual([
      'Brühen',
      'Messen',
      'Mahlen',
      'Ausrüstung',
      'Ergebnis',
      'Bewertung',
    ]);
    expect(boxesIn(cardOf('Mahlen'))).toEqual([
      'Bohnenmenge: 15 g',
      'Mühlengeschwindigkeit: 800 U/min',
      'Mühlen Timer: 0:12',
    ]);
    expect(boxesIn(cardOf('Ergebnis'))).toEqual([
      'Getränkemenge: 230 g',
      'Brühzeit: 2:30',
      'Erster Tropfen: 0:08',
      'Kaffeebezugszeit: 2:22',
      'Kaffee je Liter: 60 g/l',
      'Blooming / Preinfusion: 0:30',
      'TDS: 1,35 %',
      'Extraktionsausbeute: 20,7 %',
      'Temperatur Zeit: 0:45',
    ]);
    expect(boxesIn(cardOf('Bewertung')).slice(0, 2)).toEqual([
      'Notizen: Süß, klar',
      'Kaffeetyp: Filter',
    ]);
  });

  it('brings along where a long name breaks, or it would do so in the middle of a word', async () => {
    await show(method());

    const broken = all('.name')
      .map((name) => name.dataset.name)
      .filter((name) => name.includes('\u00ad'));
    expect(broken).toEqual([
      'Mühlen\u00adgeschwindigkeit',
      'Kaffee\u00adbezugszeit',
    ]);
  });

  it('shows a number in digits with its unit beside it, and words as such', async () => {
    await show(method());

    const [bean, , , grind, dose] = all('.head .value');
    expect(bean.classList).toContain('words');
    for (const [value, unit] of [
      [grind, 'Klicks'],
      [dose, 'g'],
    ] as const) {
      expect(value.classList).toContain('bq-figure');
      expect(textOf(value.querySelector('small'))).toBe(unit);
    }
  });

  it('shows a dash where nothing is taken over', async () => {
    const empty = method(['brew_time', 'grind_size']);
    empty.manage_parameters.set_last_coffee_brew = false;
    await show(empty);

    expect(boxesIn(root())).toEqual([
      'Bohnensorte: –',
      'Zubereitung: V60 02',
      'Mahlgrad: –',
      'Geräte: –',
      'Brühzeit: –',
    ]);
    expect(all('.src')).toEqual([]);
  });

  /** What is worked out, so nobody types it: in the result as well as on the head. */
  const worked = () =>
    all('.read').map((box) => all('.name, .value', box).map(textOf).join(': '));

  it('goes by the beverage of an espresso, as it has no water', async () => {
    await show(method(BREW_ORDER_FIELDS, PREPARATION_STYLE_TYPE.ESPRESSO));

    expect(all('.head .read')).toEqual([]);
    expect(worked()).toEqual([
      'Brühverhältnis: 1 : 15,3',
      'Kaffeebezugszeit: 2:22',
      'Kaffee je Liter: 65,2 g/l',
      'Extraktionsausbeute: 20,7 %',
    ]);
  });

  it('goes by all the water of an immersion for what is drawn from the coffee', async () => {
    await show(
      method(BREW_ORDER_FIELDS, PREPARATION_STYLE_TYPE.FULL_IMMERSION),
    );

    expect(worked()).toContain('Extraktionsausbeute: 22,5 %');
  });

  it('works out only what the last brew hands over everything for, and leaves the ratio its place', async () => {
    const [ratio, time, coffee, yielded] = [
      'Brühverhältnis: 1 : 16,7',
      'Kaffeebezugszeit: 2:22',
      'Kaffee je Liter: 60 g/l',
      'Extraktionsausbeute: 20,7 %',
    ];
    for (const [missing, left] of [
      ['brew_time', [ratio, coffee, yielded]],
      ['coffee_first_drip_time', [ratio, coffee, yielded]],
      ['tds', [ratio, time, coffee]],
      ['brew_beverage_quantity', [ratio, time, coffee]],
      ['brew_quantity', ['Brühverhältnis: –', time, yielded]],
      ['grind_weight', ['Brühverhältnis: –', time]],
    ] as const) {
      const preparation = method();
      preparation.default_last_coffee_parameters[missing] = false;
      await show(preparation);

      expect(worked())
        .withContext(missing)
        .toEqual([...left]);
    }
  });

  it('works nothing out of a field that the form does not have', async () => {
    await show(method(['coffee_first_drip_time']));

    expect(boxesIn(cardOf('Ergebnis'))).toEqual(['Erster Tropfen: 0:08']);
  });

  describe('has the rating in the line of its heading', () => {
    const rating = () => cardOf('Bewertung').querySelector('.rating');
    const said = () => textOf(rating().querySelector('.visually-hidden'));
    const filled = () => rating().querySelectorAll('.fill').length;
    const places = () =>
      ['h2', 'app-star-rating'].map((part) =>
        cardOf('Bewertung').querySelector(part).getBoundingClientRect(),
      );

    it('as five stars that nobody can tap, and in no box of its own', async () => {
      await show(method(['rating']));

      expect(rating().querySelectorAll('button').length).toBe(5);
      expect(filled()).toBe(4);
      expect(rating().querySelector('button').closest('[inert]')).toBeTruthy();
      expect(said()).toBe('Bewertung: 4, vorbelegt');
      expect(cardOf('Bewertung').querySelectorAll('.box').length).toBe(0);
      expect(cardOf('Bewertung').querySelector('[role=list]')).toBeNull();
    });

    it('as empty ones where nothing is taken over', async () => {
      const empty = method(['rating']);
      empty.manage_parameters.set_last_coffee_brew = false;
      await show(empty);

      expect(filled()).toBe(0);
      expect(said()).toBe('Bewertung: leer');
    });

    it('as a number where the scale is another one than five stars', async () => {
      settings.set(Object.assign(new Settings(), { brew_rating: 10 }));
      await show(method(['rating']));

      expect(rating().querySelector('app-star-rating')).toBeNull();
      expect(textOf(rating().querySelector('.value'))).toBe('4');
      expect(said()).toBe('Bewertung: 4, vorbelegt');
    });

    it('beside its heading, and below it where both have no room', async () => {
      await show(method(['rating']));
      const [heading, stars] = places();
      expect(stars.top).toBeLessThan(heading.top);
      expect(stars.left).toBeGreaterThan(heading.right);

      fixture.componentInstance.width.set(320);
      await fixture.whenStable();
      const [above, below] = places();
      expect(below.top).toBeGreaterThanOrEqual(above.bottom);
    });

    it('not at all without its field, where the card is one of notes', async () => {
      await show(method(['note']));

      const card = cardOf('Notizen');
      expect(card.querySelector('.rating')).toBeNull();
      expect(boxesIn(card)).toEqual(['Notizen: Süß, klar']);
    });
  });

  it('has the machine of a method above its brew profile', async () => {
    const espresso = method(['pressure_profile']);
    await show(espresso);
    expect(boxesIn(cardOf('Brühen'))).toEqual(['Brühprofil: 4 Aufgüsse']);

    espresso.connectedPreparationDevice.type =
      PreparationDeviceType.SANREMO_YOU;
    fixture.componentInstance.version.set(1);
    await fixture.whenStable();
    expect(boxesIn(cardOf('Brühen'))).toEqual([
      'Maschine: Sanremo YOU',
      'Brühprofil: 4 Aufgüsse',
    ]);
  });

  it('names what is not on the page but in its menu', async () => {
    await show(method(['set_custom_brew_time']));
    expect(all('.menu').map(textOf)).toEqual([
      'Im Menü „…“ der Brühung: Uhrzeit',
    ]);

    fixture.componentInstance.data.set(method([]));
    await fixture.whenStable();
    expect(all('.menu')).toEqual([]);
  });

  it('is the form of the template, which has no method and no machine', async () => {
    await show(withFields(new Settings(), ['bean_type', 'mill']));

    expect(boxesIn(root())).toEqual([
      'Bohnensorte: Kiambu AA',
      'Zubereitung: –',
      'Mühle: Comandante C40',
      'Geräte: –',
    ]);
  });

  it('takes over what the template says where the own switch is off', async () => {
    const preparation = method(['mill', 'water']);
    preparation.manage_parameters.set_last_coffee_brew = false;
    const template = new Settings();
    template.manage_parameters.set_last_coffee_brew = true;
    settings.set(template);
    await show(preparation);

    expect(boxesIn(root())).toContain('Mühle: Comandante C40');
    expect(boxesIn(cardOf('Ausrüstung'))).toEqual(['Wasser: –']);
  });

  it('counts as many preset fields as the preview of the form of today', async () => {
    for (const fields of [
      BREW_ORDER_FIELDS,
      ['bean_type', 'method_of_preparation', 'mill'] as const,
    ]) {
      await show(method(fields));
      const today = TestBed.createComponent(BrewFieldPreviewComponent);
      today.componentRef.setInput('data', method(fields));
      today.componentRef.setInput(
        'takes',
        TestBed.runInInjectionContext(injectTakeOver)(method(fields)),
      );
      await today.whenStable();

      expect(all('.src').map(textOf)).toEqual([
        textOf((today.nativeElement as HTMLElement).querySelector('.src')),
      ]);
    }
  });

  it('is a list for the head and one for each card, whose entries say what is in a field', async () => {
    await show(method(['bean_type', 'mill', 'water', 'rating']));

    const lists = all('[role=list]');
    // The title of its sheet names the head.
    expect(lists[0].getAttribute('aria-labelledby')).toBe(
      'brew-field-preview-title',
    );
    expect(
      lists
        .slice(1)
        .map((list) =>
          textOf(document.getElementById(list.getAttribute('aria-labelledby'))),
        ),
    ).toEqual(['Messen', 'Ausrüstung']);
    expect(
      all('[role=listitem] .visually-hidden').map((said) => textOf(said)),
    ).toEqual([
      'Bohnensorte: Kiambu AA, vorbelegt',
      'Zubereitung: V60 02',
      'Mühle: Comandante C40, vorbelegt',
      'Geräte: leer',
      'Wasser: Volvic, vorbelegt',
    ]);
    for (const part of all('.name, .value, ion-icon')) {
      expect(part.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('follows a change of the method it is told of, and the language of the app', async () => {
    const preparation = method([]);
    await show(preparation);
    expect(cards()).toEqual(['Messen']);

    preparation.manage_parameters.water = true;
    fixture.componentInstance.version.set(1);
    TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(cards()).toEqual(['Measuring', 'Equipment']);
    expect(boxesIn(cardOf('Equipment'))).toEqual(['Water: Volvic']);
  });

  /** On a small phone and at large text as well. */
  async function inEachSize(check: (size: string) => void): Promise<void> {
    for (const [width, textSize] of [
      [390, 100],
      [320, 100],
      [320, 200],
      [820, 100],
    ]) {
      document.documentElement.style.fontSize = `${textSize}%`;
      fixture.componentInstance.width.set(width);
      await fixture.whenStable();
      check(`${width}, ${textSize} %`);
    }
  }

  it('stands within its page', async () => {
    await show(method());
    await inEachSize((size) => {
      const page = root().querySelector('.page').getBoundingClientRect();
      const out = all('.page *').filter((part) => {
        const { left, right } = part.getBoundingClientRect();
        return left < page.left - 0.5 || right > page.right + 0.5;
      });
      expect(out).withContext(size).toEqual([]);
    });
  });

  it('has two boxes beside each other, but at large text and for a clock, whose keys need room in the form', async () => {
    const empty = method([
      'water',
      'method_of_preparation_tool',
      'bean_weight_in',
      'mill_timer',
    ]);
    empty.manage_parameters.set_last_coffee_brew = false;
    await show(empty);
    const rowsIn = (heading: string) =>
      new Set(
        all('.box', cardOf(heading)).map(
          (box) => box.getBoundingClientRect().top,
        ),
      ).size;
    await inEachSize((size) => {
      expect(rowsIn('Ausrüstung'))
        .withContext(size)
        .toBe(size === '320, 200 %' ? 2 : 1);
      expect(rowsIn('Mahlen')).withContext(size).toBe(2);
    });
  });
});
