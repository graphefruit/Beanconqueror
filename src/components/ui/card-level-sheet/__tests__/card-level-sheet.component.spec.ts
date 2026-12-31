import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RadioGroupCustomEvent } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import {
  CardGroup,
  CardLevelSection,
} from '../../../../interfaces/parameter/iCardLevel';
import { LIVE_REGION } from '../../../../services/a11y/live-region';
import { CardLevelName } from '../../card-level-list/card-level-list.component';
import {
  CardLevelSheetComponent,
  CardLevelSheetHost,
} from '../card-level-sheet.component';

type Key = 'a' | 'b' | 'c' | 'd';

const row = (key: Key, inForm = true, placed = false) => ({
  key,
  inForm,
  placed,
});

/** Compact full with a; b, c (fixed place) and d (out of the form) in standard. */
const SECTIONS: CardLevelSection<Key>[] = [
  {
    group: 'compact',
    rows: [row('a'), row('e' as Key)],
    count: 2,
    max: 2,
    full: true,
  },
  {
    group: 'standard',
    rows: [row('c', true, true), row('b'), row('d', false)],
    count: 3,
    max: 4,
    full: false,
  },
  { group: 'detailed', rows: [], count: 0, max: undefined, full: false },
  { group: 'none', rows: [], count: 0, max: undefined, full: false },
];

class Host implements CardLevelSheetHost<Key> {
  public readonly sections = signal(SECTIONS);
  public readonly names = signal(
    new Map<Key, CardLevelName>([
      ['b', { name: 'Dosis', hint: 'braucht das Feld Bohne' }],
      ['d', { name: 'Blooming-Zeit', hint: 'braucht nichts' }],
    ]),
  );
  public readonly chosen: [Key, CardGroup][] = [];
  public readonly moved: [Key, number][] = [];

  public allowed(_key: Key, to: CardGroup): boolean {
    return to !== 'compact';
  }

  public choose(key: Key, to: CardGroup): Promise<void> {
    this.chosen.push([key, to]);
    return Promise.resolve();
  }

  public move(key: Key, by: number): Promise<void> {
    this.moved.push([key, by]);
    return Promise.resolve();
  }
}

describe('CardLevelSheetComponent', () => {
  let fixture: ComponentFixture<CardLevelSheetComponent<Key>>;
  let element: HTMLElement;
  let host: Host;

  async function render(key: Key): Promise<void> {
    fixture = TestBed.createComponent(CardLevelSheetComponent<Key>);
    fixture.componentRef.setInput('host', host);
    fixture.componentRef.setInput('key', key);
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  }

  interface Sheet {
    choose(event: RadioGroupCustomEvent<CardGroup>): void;
    chooseByKey(event: KeyboardEvent): void;
  }
  const sheet = () => fixture.componentInstance as unknown as Sheet;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: LIVE_REGION, useValue: { announce: () => 0 } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    host = new Host();
  });

  it('is named after the value, with its hint, and offers the four groups, the chosen one checked', async () => {
    await render('b');
    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Dosis');
    expect(element.querySelector('.sub')?.textContent?.trim()).toBe(
      'braucht das Feld Bohne',
    );
    expect(
      element
        .querySelector('ion-radio-group ion-list-header')
        ?.textContent?.trim(),
    ).toBe('Auf der Karte zeigen');
    const radios = [...element.querySelectorAll('ion-radio')];
    expect(
      radios.map((radio) => radio.textContent?.replace(/\s+/g, ' ').trim()),
    ).toEqual([
      'Ab Kompakt Voll, 2 von 2',
      'Ab Standard',
      'Nur in Ausführlich',
      'Nicht auf der Karte',
    ]);
    expect(radios.map((radio) => radio.disabled)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(
      element.querySelector<HTMLIonRadioGroupElement>('ion-radio-group')?.value,
    ).toBe('standard');
  });

  it('says first that a value is out of the form', async () => {
    await render('d');
    expect(element.querySelector('.sub')?.textContent?.trim()).toBe(
      'Im Formular aus – erscheint nicht',
    );
  });

  it('takes a group on a tap, Space or Enter, never on an arrow key or the chosen one', async () => {
    await render('b');
    const change = (value: CardGroup, event?: Event) =>
      ({ detail: { value, event } }) as RadioGroupCustomEvent<CardGroup>;
    sheet().choose(change('detailed', new KeyboardEvent('keydown')));
    expect(host.chosen).toEqual([]);
    sheet().choose(change('detailed', new PointerEvent('click')));
    sheet().choose(change('standard', new PointerEvent('click')));

    const radio = element.querySelectorAll('ion-radio')[3] as HTMLElement;
    const enter = new KeyboardEvent('keydown', { key: 'Enter' });
    Object.defineProperty(enter, 'target', { value: radio });
    sheet().chooseByKey(enter);
    const arrow = new KeyboardEvent('keydown', { key: 'ArrowDown' });
    Object.defineProperty(arrow, 'target', { value: radio });
    sheet().chooseByKey(arrow);

    expect(host.chosen).toEqual([
      ['b', 'detailed'],
      ['b', 'none'],
    ]);
  });

  it('moves the value among those of its group that can move', async () => {
    await render('b');
    expect(element.querySelector('.position')?.textContent?.trim()).toBe(
      'Position 1 von 2',
    );
    element
      .querySelectorAll<HTMLElement>('app-reorder-buttons ion-button')[1]
      ?.click();
    await fixture.whenStable();
    expect(host.moved).toEqual([['b', 1]]);
  });

  it('says how many values a view over its limit has and for how many it has room', async () => {
    host.sections.set([
      { ...SECTIONS[0], rows: [row('b')], count: 3, full: true },
    ]);
    await render('d');
    expect(
      element.querySelector('ion-radio')?.textContent?.replace(/\s+/g, ' '),
    ).toContain('Ab Kompakt 3 Werte, Platz für 2');
  });

  it('offers no place for a value with a fixed place, alone in its view or not on the card', async () => {
    await render('c');
    expect(element.querySelector('app-move-group')).toBeNull();
    // Alone in its view it has no other place.
    host.sections.set([
      { ...SECTIONS[1], rows: [row('c', true, true), row('b')] },
    ]);
    await render('b');
    expect(element.querySelector('app-move-group')).toBeNull();
    host.sections.set([
      {
        group: 'none',
        rows: [row('b')],
        count: 1,
        max: undefined,
        full: false,
      },
    ]);
    await render('b');
    expect(element.querySelector('app-move-group')).toBeNull();
  });

  it('names an unknown value by its key and closes without a sheet around it', async () => {
    await render('a');
    expect(element.querySelector('h1')?.textContent?.trim()).toBe('a');
    element.querySelector<HTMLButtonElement>('button.close')?.click();
    await fixture.whenStable();
    expect(host.chosen).toEqual([]);
  });
});
