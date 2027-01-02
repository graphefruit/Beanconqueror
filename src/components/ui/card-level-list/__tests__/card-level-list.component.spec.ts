import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ItemReorderEventDetail } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { applyAndroidTextZoom } from '../../../../classes/angular/text-scale';
import { CardLevelSection } from '../../../../interfaces/parameter/iCardLevel';
import {
  CardLevelListComponent,
  CardLevelMove,
  CardLevelName,
} from '../card-level-list.component';

type Key = 'a' | 'b' | 'c' | 'd' | 'e';

const row = (key: Key, inForm = true, placed = false) => ({
  key,
  inForm,
  placed,
});

/** Compact full, standard with one more, nothing in detailed, one value off the card. */
const SECTIONS: CardLevelSection<Key>[] = [
  {
    group: 'compact',
    rows: [row('a'), row('b')],
    count: 2,
    max: 2,
    full: true,
  },
  {
    group: 'standard',
    rows: [row('c', true, true), row('d', false)],
    count: 2,
    max: 4,
    full: false,
  },
  { group: 'detailed', rows: [], count: 0, max: undefined, full: false },
  { group: 'none', rows: [row('e')], count: 1, max: undefined, full: false },
];

const NAMES = new Map<Key, CardLevelName>([
  ['a', { name: 'Bewertung' }],
  ['b', { name: 'Dosis' }],
  ['c', { name: 'Mahlgrad', hint: 'Feste Stelle' }],
  ['d', { name: 'Blooming-Zeit', hint: 'wird nicht gezeigt' }],
]);

describe('CardLevelListComponent', () => {
  let fixture: ComponentFixture<CardLevelListComponent<Key>>;
  let element: HTMLElement;

  afterEach(() => applyAndroidTextZoom(document, 100));

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(CardLevelListComponent<Key>);
    fixture.componentRef.setInput('sections', SECTIONS);
    fixture.componentRef.setInput('names', NAMES);
    fixture.componentRef.setInput('idPrefix', 'level-');
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  });

  /** Each heading as shown and as said. */
  const heads = () =>
    [...element.querySelectorAll('h2')].map((head) => [
      [...head.children].map((part) => part.textContent?.trim()).join(' '),
      head.getAttribute('aria-label'),
    ]);

  it('heads each group with its count, said in words, and "full" at its limit', () => {
    expect(heads()).toEqual([
      ['Kompakt 2 von 2 · voll', 'Kompakt, 2 von 2 Werten, voll'],
      ['Standard 2 von 4', 'Standard, 2 von 4 Werten'],
      ['Ausführlich 0 Werte', 'Ausführlich, 0 Werte'],
      ['Nicht auf der Karte 1 Wert', 'Nicht auf der Karte, 1 Wert'],
    ]);
    expect(
      element
        .querySelector('#level-standard')
        ?.closest('section')
        ?.getAttribute('aria-labelledby'),
    ).toBe('level-standard');
  });

  it('shows the place of a row in an empty group', () => {
    const empty = element.querySelectorAll('.empty');
    expect(empty.length).toBe(1);
    expect(empty[0].textContent?.trim()).toBe('Noch kein Wert.');
    expect(empty[0].closest('section')?.getAttribute('aria-labelledby')).toBe(
      'level-detailed',
    );
  });

  it('opens from an empty group the sheet of the first value off the card, if there is one', async () => {
    const opened: string[] = [];
    fixture.componentInstance.opened.subscribe((key) => opened.push(key));
    const empty = () => element.querySelector<HTMLElement>('.empty');

    expect(empty().getAttribute('aria-label')).toBe(
      'Noch kein Wert. Einen Wert für „Ausführlich“ auswählen',
    );
    empty().click();
    expect(opened).toEqual(['e']);

    fixture.componentRef.setInput(
      'sections',
      SECTIONS.map((section) =>
        section.group === 'none' ? { ...section, rows: [], count: 0 } : section,
      ),
    );
    await fixture.whenStable();
    expect(element.querySelectorAll('.empty').length).toBe(2);
    expect(element.querySelector('button.empty')).toBeNull();
  });

  it('offers "All one level down" for a view with a value, named with where they go', () => {
    const buttons = [...element.querySelectorAll<HTMLElement>('button.down')];
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Alle aus Kompakt eine Stufe tiefer, nach Standard',
      'Alle aus Standard eine Stufe tiefer, nach Ausführlich',
      'Alle aufnehmen: alle Werte, die nicht auf der Karte sind, nach Ausführlich',
    ]);
    expect(buttons[0].textContent?.trim()).toBe('Alle eine Stufe tiefer');

    const moved: string[] = [];
    fixture.componentInstance.movedAll.subscribe((group) => moved.push(group));
    buttons[1].click();
    expect(moved).toEqual(['standard']);
  });

  it('ends "All one level down" at the edge of the card, beside its heading and below it, and starts with the heading at large text', async () => {
    const root = document.documentElement.style;
    root.setProperty('--bq-gutter', '16px');
    root.setProperty('--bq-group-before', '26px');
    root.setProperty('--bq-space-2', '8px');
    const head = element.querySelector<HTMLElement>('.head');
    const button = head.querySelector<HTMLElement>('.down');
    const frames = async () => {
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
      }
      await fixture.whenStable();
    };
    /** How far the words of the button are off the edges of the card. */
    const words = () => {
      const range = document.createRange();
      range.selectNodeContents(button);
      const text = range.getBoundingClientRect();
      const card = head.getBoundingClientRect();
      return {
        start: text.left - (card.left + 16),
        end: card.right - 16 - text.right,
        below:
          button.getBoundingClientRect().top >=
          head.querySelector('h2').getBoundingClientRect().bottom - 1,
      };
    };

    for (const [width, below] of [
      ['600px', false],
      ['260px', true],
    ] as const) {
      element.style.width = width;
      await frames();
      expect(words().below).toBe(below);
      expect(Math.abs(words().end)).toBeLessThan(1);
    }

    applyAndroidTextZoom(document, 200);
    await frames();
    expect(words().below).toBeTrue();
    expect(Math.abs(words().start)).toBeLessThan(1);
    root.removeProperty('--bq-gutter');
    root.removeProperty('--bq-group-before');
    root.removeProperty('--bq-space-2');
  });

  it('offers "Add all" off the card while a value is there, also one out of the form', async () => {
    const button = () =>
      element.querySelector<HTMLElement>(
        'section[aria-labelledby="level-none"] button.down',
      );
    expect(button()?.textContent?.trim()).toBe('Alle aufnehmen');
    const moved: string[] = [];
    fixture.componentInstance.movedAll.subscribe((group) => moved.push(group));
    button()?.click();
    expect(moved).toEqual(['none']);

    fixture.componentRef.setInput('sections', [
      ...SECTIONS.slice(0, 3),
      { group: 'none', rows: [row('e', false)], count: 1, full: false },
    ]);
    await fixture.whenStable();
    expect(button()?.textContent?.trim()).toBe('Alle aufnehmen');

    fixture.componentRef.setInput('sections', [
      ...SECTIONS.slice(0, 3),
      { group: 'none', rows: [], count: 0, full: false },
    ]);
    await fixture.whenStable();
    expect(button()).toBeNull();
  });

  it('offers "Remove all" in detailed, as its values go off the card', async () => {
    fixture.componentRef.setInput('sections', [
      ...SECTIONS.slice(0, 2),
      { group: 'detailed', rows: [row('e')], count: 1, full: false },
    ]);
    await fixture.whenStable();

    const buttons = element.querySelectorAll<HTMLElement>('button.down');
    const button = buttons[buttons.length - 1];
    expect(button.textContent?.trim()).toBe('Alle herausnehmen');
    expect(button.getAttribute('aria-label')).toBe(
      'Alle aus Ausführlich von der Karte nehmen',
    );
  });

  it('shows a value out of the form grey, says so instead of its hint, and opens the sheet of a row', () => {
    const off = element.querySelector('#level-d');
    expect(off?.classList).toContain('off');
    expect(off?.querySelector('.hint')?.textContent?.trim()).toBe(
      'Im Formular aus – erscheint nicht',
    );
    expect(off?.querySelector('.open')?.getAttribute('aria-label')).toBe(
      'Blooming-Zeit, Im Formular aus – erscheint nicht, Ab Standard. Stufe ändern',
    );
    expect(element.querySelector('#level-c .hint')?.textContent?.trim()).toBe(
      'Feste Stelle',
    );
    // Not on the card: grey too, and named by its key without a name.
    expect(element.querySelector('#level-e')?.classList).toContain('off');
    expect(element.querySelector('#level-e .name')?.textContent).toBe('e');

    const button = element.querySelector<HTMLButtonElement>('#level-b .open');
    expect(button?.getAttribute('aria-label')).toBe(
      'Dosis, Ab Kompakt. Stufe ändern',
    );
    const opened: Key[] = [];
    fixture.componentInstance.opened.subscribe((key) => opened.push(key));
    button?.click();
    expect(opened).toEqual(['b']);
  });

  it('reports a drag as places among the values that can move', () => {
    const moved: CardLevelMove<Key>[] = [];
    fixture.componentInstance.moved.subscribe((move) => moved.push(move));
    const complete = jasmine.createSpy('complete');
    const drag = (group: 'compact' | 'standard', from: number, to: number) =>
      (
        fixture.componentInstance as unknown as {
          reorder(
            group: string,
            event: CustomEvent<ItemReorderEventDetail>,
          ): void;
        }
      ).reorder(group, {
        detail: { from, to, complete },
      } as unknown as CustomEvent<ItemReorderEventDetail>);

    drag('compact', 0, 1);
    // Dropped above the value with a fixed place: still first of the others.
    drag('standard', 1, 0);
    drag('compact', 1, 1);
    expect(moved).toEqual([{ key: 'a', by: 1 }]);
    expect(complete).toHaveBeenCalledTimes(3);
  });

  it('focuses the heading of a group', () => {
    fixture.componentInstance.focusHead('detailed');
    expect(document.activeElement?.id).toBe('level-detailed');
  });

  it('says how many values a view over its limit has and for how many it has room', async () => {
    fixture.componentRef.setInput('sections', [
      { ...SECTIONS[1], count: 6, max: 6, full: true },
      { ...SECTIONS[1], group: 'compact', count: 8, max: 6, full: true },
    ]);
    await fixture.whenStable();
    expect(heads()).toEqual([
      ['Standard 6 von 6 · voll', 'Standard, 6 von 6 Werten, voll'],
      ['Kompakt 8 Werte, Platz für 6', 'Kompakt, 8 Werte, Platz für 6'],
    ]);
    expect(element.querySelector('.over')).toBeNull();
  });

  it('gives the handle a full target', () => {
    const root = document.documentElement.style;
    root.setProperty('--bq-touch-target', '44px');
    const { width, height } = element
      .querySelector('#level-a ion-reorder')
      .getBoundingClientRect();
    expect(width).toBeCloseTo(44, 0);
    expect(height).toBeCloseTo(44, 0);
    root.removeProperty('--bq-touch-target');
  });

  it('gives a name at large text the room up to its arrow', async () => {
    const root = document.documentElement.style;
    root.setProperty('--bq-touch-target', '44px');
    root.setProperty('--bq-space-6', '24px');
    root.setProperty('--bq-space-2', '8px');
    element.style.width = '288px';
    const before = () =>
      element.querySelector('#level-c .opens').getBoundingClientRect().right -
      element.querySelector('#level-c .name').getBoundingClientRect().right;
    const frames = async () => {
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
      }
      await fixture.whenStable();
    };
    await frames();
    expect(before()).toBeCloseTo(44, 0);

    applyAndroidTextZoom(document, 200);
    await frames();
    // The arrow of 24 and what is after it, as much as before.
    expect(before()).toBeCloseTo(34, 0);
    for (const name of ['touch-target', 'space-6', 'space-2']) {
      root.removeProperty(`--bq-${name}`);
    }
  });

  it('gives only values that can change places a handle, the others an arrow', async () => {
    const handle = (key: Key) =>
      element.querySelector(`#level-${key} ion-reorder`) !== null;
    const arrow = (key: Key) =>
      element.querySelector(`#level-${key} ion-icon.opens`) !== null;
    const drawn = () =>
      (['a', 'b', 'c', 'd', 'e'] as const).map((key) => [
        key,
        handle(key),
        arrow(key),
      ]);
    // c has a fixed place, d is alone beside it, e is not on the card.
    expect(drawn()).toEqual([
      ['a', true, false],
      ['b', true, false],
      ['c', false, true],
      ['d', false, true],
      ['e', false, true],
    ]);
  });
});
