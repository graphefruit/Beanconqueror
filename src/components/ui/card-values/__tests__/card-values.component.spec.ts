import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { CardValue, CardValuesComponent } from '../card-values.component';

const FIGURE = (number: string, unit = '') => ({ number, unit });

const DOSE: CardValue = {
  key: 'dose',
  label: 'Dosis',
  shown: '18 g',
  figure: FIGURE('18', 'g'),
};

@Component({
  imports: [CardValuesComponent],
  template: `<div [style.width.px]="width()">
    <app-card-values [values]="values()" (opened)="opened.push($event)" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(326);
  public readonly opened: string[] = [];
  public readonly values = signal<readonly CardValue[]>([
    {
      key: 'rating',
      label: 'Bewertung',
      shown: '4',
      figure: FIGURE('4'),
      star: true,
    },
    DOSE,
    { key: 'mill', label: 'Mühle', shown: 'Comandante', wide: true },
    {
      key: 'ratio',
      label: 'Verhältnis',
      shown: '1:16',
      figure: FIGURE('1:16'),
    },
    { key: 'time', label: 'Brühzeit', shown: '0:27', figure: FIGURE('0:27') },
    { key: 'grind', label: 'Mahlgrad', shown: '12', figure: FIGURE('12') },
  ]);
}

/** Two cards, as in a list. */
@Component({
  imports: [CardValuesComponent],
  template: `<div style="width: 326px">
    <app-card-values [values]="first()" />
    <app-card-values [values]="second()" />
  </div>`,
})
class ListHostComponent {
  public readonly first = signal<readonly CardValue[]>([]);
  public readonly second = signal<readonly CardValue[]>([]);
}

describe('CardValuesComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function host(): HTMLElement {
    return element().querySelector('app-card-values');
  }

  function cell(key: string): HTMLElement {
    return element().querySelector(`[data-key="${key}"]`);
  }

  /** Spans the full width of its grid. */
  function full(key: string): boolean {
    const grid = element().querySelector('dl').getBoundingClientRect();
    return Math.abs(cell(key).getBoundingClientRect().width - grid.width) < 1;
  }

  function columns(root: HTMLElement = element()): number {
    return getComputedStyle(root.querySelector('dl')).gridTemplateColumns.split(
      ' ',
    ).length;
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function textSize(size: string): void {
    document.documentElement.style.fontSize = size;
    refreshTextScale(document);
  }

  const TOKENS = {
    '--bq-space-1': '4px',
    '--bq-space-2': '8px',
    '--bq-space-3': '12px',
    '--bq-type-caption': '0.875rem',
    '--bq-type-label': '0.8125rem',
    '--bq-type-body': '1rem',
    '--bq-type-value': '1.0625rem',
    '--bq-leading-caption': '1.4',
    '--bq-leading-subhead': '1.3',
  };

  // The class of the app (app.scss), which tests do not load.
  const hidden = document.createElement('style');
  hidden.textContent =
    '.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }';

  beforeEach(async () => {
    document.head.append(hidden);
    for (const [name, value] of Object.entries(TOKENS)) {
      document.documentElement.style.setProperty(name, value);
    }
    textSize('');
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  afterEach(() => {
    hidden.remove();
    for (const name of Object.keys(TOKENS)) {
      document.documentElement.style.removeProperty(name);
    }
    textSize('');
  });

  it('lists each value under its term, without a colon', () => {
    const terms = [...element().querySelectorAll('dl dt')].map(
      (dt) => dt.textContent,
    );
    expect(terms).toEqual([
      'Bewertung',
      'Dosis',
      'Mühle',
      'Verhältnis',
      'Brühzeit',
      'Mahlgrad',
    ]);
    expect(cell('dose').querySelector('dd').textContent.trim()).toBe('18 g');
    expect(cell('rating').querySelector('ion-icon.star')).not.toBeNull();
  });

  it('sets a number 17/600 in tabular figures, its unit 14/400, a text 16/400 and the label 13', () => {
    const dose = cell('dose').querySelector('dd');
    expect(getComputedStyle(dose).fontSize).toBe('17px');
    expect(getComputedStyle(dose).fontWeight).toBe('600');
    expect(getComputedStyle(dose).fontVariantNumeric).toBe('tabular-nums');
    const unit = dose.querySelector('.unit');
    expect(unit.textContent).toBe('g');
    expect(getComputedStyle(unit).fontSize).toBe('14px');
    expect(getComputedStyle(unit).fontWeight).toBe('400');
    const mill = cell('mill').querySelector('dd');
    expect(getComputedStyle(mill).fontSize).toBe('16px');
    expect(getComputedStyle(mill).fontWeight).toBe('400');
    const label = cell('dose').querySelector('dt');
    expect(getComputedStyle(label).fontSize).toBe('13px');
    expect(getComputedStyle(label).hyphens).toBe('manual');
  });

  it('sets what the formatter calls a number as one, in any language, and the rest as text', async () => {
    fixture.componentInstance.values.set([
      { key: 'mill', label: 'Mühle', shown: '1Zpresso JX' },
      { key: 'age', label: '年齢', shown: '12日', figure: FIGURE('12', '日') },
    ]);
    await settle();
    expect(cell('mill').querySelector('dd').classList).not.toContain('figure');
    const age = cell('age').querySelector('dd');
    expect(age.classList).toContain('figure');
    expect(age.querySelector('.unit').textContent).toBe('日');
  });

  it('shows two columns on a phone, the grinder and a single leftover over the full width', () => {
    expect(columns()).toBe(2);
    const left = cell('rating').getBoundingClientRect();
    const right = cell('dose').getBoundingClientRect();
    expect(right.top).toBe(left.top);
    expect(right.left - left.right).toBe(12);
    expect(full('mill')).toBeTrue();
    // ratio, time, grind after the grinder: the grind is left over.
    expect(full('grind')).toBeTrue();
    expect(full('time')).toBeFalse();
    // Rows 10 apart.
    expect(cell('mill').getBoundingClientRect().top - left.bottom).toBeCloseTo(
      10,
      0,
    );
  });

  it('shows three columns from 520 px, two leftovers in columns one and two', async () => {
    fixture.componentInstance.width.set(560);
    await settle();
    expect(columns()).toBe(3);
    // ratio, time, grind fill a row of three; rating and dose stay apart.
    expect(full('grind')).toBeFalse();
    expect(full('dose')).toBeFalse();
  });

  it('draws a wide card with three columns from its first frame', () => {
    const wide = TestBed.createComponent(HostComponent);
    wide.componentInstance.width.set(560);
    wide.detectChanges();
    expect(columns(wide.nativeElement as HTMLElement)).toBe(3);
  });

  it('keeps two columns on a phone at 130 % text', async () => {
    textSize('130%');
    fixture.componentInstance.width.set(347);
    await settle();
    expect(columns()).toBe(2);
    expect(host().classList).not.toContain('list');
  });

  it('lists the values one below the other at 200 % text, also on a wide card', async () => {
    textSize('200%');
    fixture.componentInstance.width.set(560);
    await settle();
    expect(host().classList).toContain('list');
    const rating = cell('rating').getBoundingClientRect();
    const dose = cell('dose').getBoundingClientRect();
    expect(dose.top).toBeGreaterThanOrEqual(rating.bottom);
  });

  describe('a pair of values', () => {
    const RECIPE: CardValue[] = [
      {
        key: 'recipe',
        label: 'Dosis → Getränk',
        labelSaid: 'Dosis und Getränk',
        shown: '18 g → 36 g',
        parts: [
          { shown: '18 g', figure: FIGURE('18', 'g') },
          { shown: '36 g', figure: FIGURE('36', 'g') },
        ],
        joint: '→',
        spoken: 'Dosis 18 Gramm, Getränkemenge 36 Gramm',
        hiddenIn: ['narrow', 'three'],
      },
      { ...DOSE, hiddenIn: ['two', 'list'] },
      {
        key: 'beverage',
        label: 'Getränk',
        shown: '36 g',
        figure: FIGURE('36', 'g'),
        hiddenIn: ['two', 'list'],
      },
      { key: 'grind', label: 'Mahlgrad', shown: '12', figure: FIGURE('12') },
    ];

    const shownKeys = () =>
      [...element().querySelectorAll<HTMLElement>('.bq-card-value')]
        .filter((one) => getComputedStyle(one).display !== 'none')
        .map((one) => one.getAttribute('data-key'));

    beforeEach(async () => {
      fixture.componentInstance.values.set(RECIPE);
      await settle();
    });

    it('shows the pair in two columns, said with its names, the arrow as "and"', () => {
      expect(shownKeys()).toEqual(['recipe', 'grind']);
      const recipe = cell('recipe');
      expect(recipe.querySelector('dt [aria-hidden="true"]').textContent).toBe(
        'Dosis → Getränk',
      );
      expect(recipe.querySelector('dt .visually-hidden').textContent).toBe(
        'Dosis und Getränk',
      );
      const value = recipe.querySelector('dd');
      expect(value.querySelector('[aria-hidden="true"]').textContent).toBe(
        '18\u00a0g\u00a0→ 36\u00a0g',
      );
      expect(value.querySelector('.visually-hidden').textContent).toBe(
        'Dosis 18 Gramm, Getränkemenge 36 Gramm',
      );
      expect(full('recipe')).toBeFalse();
    });

    it('shows its parts on a narrow card at 130 % text and in three columns', async () => {
      textSize('130%');
      fixture.componentInstance.width.set(256);
      await settle();
      expect(shownKeys()).toEqual(['dose', 'beverage', 'grind']);
      expect(full('grind')).toBeTrue();
      textSize('');
      fixture.componentInstance.width.set(560);
      await settle();
      expect(shownKeys()).toEqual(['dose', 'beverage', 'grind']);
      expect(full('grind')).toBeFalse();
    });

    it('shows the pair at a card of exactly 15 em, the parts below it', async () => {
      fixture.componentInstance.width.set(240);
      await settle();
      expect(shownKeys()).toEqual(['recipe', 'grind']);
      fixture.componentInstance.width.set(239);
      await settle();
      expect(shownKeys()).toEqual(['dose', 'beverage', 'grind']);
    });

    it('fits the cells of a narrow card after two columns, and back, from widths measured before', async () => {
      const BEVERAGE: CardValue = {
        key: 'beverage',
        label: 'Getränkemenge in der Tasse',
        shown: '36 g',
        figure: FIGURE('36', 'g'),
        hiddenIn: ['two', 'list'],
      };
      fixture.componentInstance.values.set([RECIPE[0], BEVERAGE, RECIPE[3]]);
      await settle();
      fixture.componentInstance.width.set(239);
      await settle();
      // Measured while hidden in two columns, its label is wider than a column.
      expect(cell('beverage').classList).toContain('full-narrow');
      fixture.componentInstance.width.set(326);
      await settle();
      expect(cell('recipe').classList).not.toContain('full2');
      fixture.componentInstance.width.set(239);
      await settle();
      expect(cell('beverage').classList).toContain('full-narrow');
    });

    it('keeps the pair in the list of large text', async () => {
      textSize('200%');
      await settle();
      expect(shownKeys()).toEqual(['recipe', 'grind']);
    });

    it('keeps a note to two lines', async () => {
      fixture.componentInstance.values.set([
        {
          key: 'note',
          label: 'Notiz',
          shown: 'Süß und rund, '.repeat(20),
          clamp: true,
        },
      ]);
      await settle();
      const note = cell('note').querySelector('dd');
      const lines = note.getBoundingClientRect().height / 22;
      expect(Math.round(lines)).toBe(2);
      expect(full('note')).toBeTrue();
    });
  });

  it('makes a linked value the button that opens it, named by its term and value', async () => {
    fixture.componentInstance.values.set([
      DOSE,
      {
        key: 'mill',
        label: 'Mühle',
        shown: 'Comandante',
        link: true,
        wide: true,
      },
      {
        key: 'ey',
        label: 'Extraktion',
        shown: '20 %',
        spoken: '20 Prozent',
        labelSaid: 'Extraktionsausbeute',
        link: true,
      },
    ]);
    await settle();
    expect(cell('dose').querySelector('button')).toBeNull();
    const button = cell('mill').querySelector<HTMLButtonElement>('dd button');
    expect(button.textContent.trim()).toBe('Comandante');
    expect(button.getAttribute('aria-label')).toBe('Mühle, Comandante');
    expect(
      cell('ey').querySelector('dd button').getAttribute('aria-label'),
    ).toBe('Extraktionsausbeute, 20 Prozent');
    expect(button.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(cell('mill').querySelector('dt').textContent).toBe('Mühle');
    button.click();
    expect(fixture.componentInstance.opened).toEqual(['mill']);
  });

  it('makes the whole cell of a link its target, its arrow at the end of the cell', async () => {
    fixture.componentInstance.values.set([
      DOSE,
      { key: 'mill', label: 'Mühle', shown: 'Comandante', link: true },
    ]);
    // The token of the app, which unit tests do not load.
    host().style.setProperty('--bq-touch-target', '44px');
    await settle();
    const mill = cell('mill');
    const button = mill.querySelector<HTMLButtonElement>('dd button');
    const box = mill.getBoundingClientRect();
    const chevron = button.querySelector('ion-icon').getBoundingClientRect();
    expect(Math.abs(chevron.right - box.right)).toBeLessThan(1);
    // A tap on the term lands on the button, as does one at the start.
    const label = mill.querySelector('dt').getBoundingClientRect();
    const at = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest('button');
    expect(at(label.left + 2, label.top + label.height / 2)).toBe(button);
    expect(at(box.left + 2, box.bottom - 2)).toBe(button);
    // At least 44 high.
    const target = getComputedStyle(button, '::after');
    expect(parseFloat(target.height)).toBeGreaterThanOrEqual(44);
  });

  it('gives a value that does not fit its cell the full width', async () => {
    fixture.componentInstance.values.set([
      DOSE,
      {
        key: 'ratio',
        label: 'Verhältnis',
        shown: '1:16',
        figure: FIGURE('1:16'),
      },
      {
        key: 'vessel',
        label: 'Gefäß',
        shown: 'Ein sehr langer Name eines Gefäßes aus Glas',
      },
    ]);
    await settle();
    expect(full('vessel')).toBeTrue();
    const vessel = cell('vessel').querySelector('dd');
    expect(vessel.scrollWidth).toBeLessThanOrEqual(vessel.clientWidth);
    // The two short values share a row, not cut off.
    expect(full('dose')).toBeFalse();
    expect(full('ratio')).toBeFalse();
  });

  it('gives a cell its column back when its value gets shorter, its label changes or the text gets smaller', async () => {
    const values = (shown: string, label = 'Herkunft'): CardValue[] => [
      DOSE,
      { key: 'origin', label, shown },
    ];
    const show = async (shown: string, label?: string) => {
      fixture.componentInstance.values.set(values(shown, label));
      await settle();
    };

    await show('Kiambu, Kenia, Ruiru, Nyeri');
    expect(full('origin')).toBeTrue();
    // An edit shortens the value.
    await show('Kenia');
    expect(full('origin')).toBeFalse();

    // Another language with a longer label, then back.
    await show('Kenia', 'Ursprungsland des Kaffees und Region');
    expect(full('origin')).toBeTrue();
    await show('Kenia');
    expect(full('origin')).toBeFalse();

    // A larger text size, then the normal one again.
    await show('Kiambu, Kenia');
    expect(full('origin')).toBeFalse();
    textSize('180%');
    await settle();
    expect(full('origin')).toBeTrue();
    textSize('');
    await settle();
    expect(full('origin')).toBeFalse();
  });

  it('measures anew when a grid first drawn without its width gets one', async () => {
    // A dialog that still opens: the grid has no width at its first render.
    fixture.componentInstance.width.set(0);
    fixture.componentInstance.values.set([
      DOSE,
      {
        key: 'origin',
        label: 'Optimales Datum für die Bohne',
        shown: '02.12.2026',
      },
    ]);
    await settle();
    fixture.componentInstance.width.set(326);
    await settle();
    // No resize of the window: the grid itself grew.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();
    expect(full('origin')).toBeTrue();
  });

  it('measures anew when the window changes the width of the card', async () => {
    fixture.componentInstance.values.set([
      DOSE,
      { key: 'origin', label: 'Herkunft', shown: 'Kiambu, Kenia, Ruiru' },
    ]);
    fixture.componentInstance.width.set(200);
    await settle();
    expect(full('origin')).toBeTrue();
    fixture.componentInstance.width.set(400);
    await settle();
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect(full('origin')).toBeFalse();
  });

  describe('in a list', () => {
    const LONG = (key: string, label: string): CardValue => ({
      key,
      label,
      shown: 'Ein sehr langer Name eines Gefäßes aus Glas',
    });

    /** Each `measuring` added to or taken from a grid, in their order. */
    function measurings(): () => string[] {
      const records: MutationRecord[] = [];
      const observer = new MutationObserver((found) => records.push(...found));
      observer.observe(document, {
        subtree: true,
        attributeFilter: ['class'],
        attributeOldValue: true,
      });
      const measuring = (classes: string | null) =>
        (classes ?? '').split(' ').includes('measuring');
      return () => {
        records.push(...observer.takeRecords());
        observer.disconnect();
        return records.flatMap((record, at) => {
          const target = record.target as Element;
          const next = records
            .slice(at + 1)
            .find((later) => later.target === target);
          const before = measuring(record.oldValue);
          const after = measuring(
            next ? next.oldValue : target.getAttribute('class'),
          );
          return before === after ? [] : [after ? 'add' : 'remove'];
        });
      };
    }

    it('does not measure a card again whose values were measured before, and cuts the same cells', async () => {
      const values = [DOSE, LONG('vessel', 'Gefäß beim Wiedersehen')];
      fixture.componentInstance.values.set(values);
      await settle();
      expect(full('vessel')).toBeTrue();
      expect(full('dose')).toBeTrue();
      fixture.destroy();

      // The same row scrolled into view again.
      const steps = measurings();
      fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.values.set(values);
      await settle();
      expect(steps()).toEqual([]);
      expect(full('vessel')).toBeTrue();
      expect(full('dose')).toBeTrue();
      // Two short cells of another card share a row as before.
      fixture.componentInstance.values.set([
        DOSE,
        { key: 'ratio', label: 'Verhältnis', shown: '1:16' },
        LONG('vessel', 'Gefäß beim Wiedersehen'),
      ]);
      await settle();
      expect(full('dose')).toBeFalse();
      expect(full('vessel')).toBeTrue();
    });

    it('measures the cards of a list together, in one layout', async () => {
      const steps = measurings();
      const list = TestBed.createComponent(ListHostComponent);
      list.componentInstance.first.set([LONG('vessel', 'Gefäß der ersten')]);
      list.componentInstance.second.set([LONG('vessel', 'Gefäß der zweiten')]);
      list.detectChanges();
      await list.whenStable();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      list.detectChanges();
      await list.whenStable();
      // Both grids measure at once, instead of one after the other.
      expect(steps()).toEqual(['add', 'add', 'remove', 'remove']);
      const cells = [
        ...(list.nativeElement as HTMLElement).querySelectorAll('dl'),
      ];
      expect(
        cells.every((grid) => !grid.classList.contains('measuring')),
      ).toBeTrue();
      list.destroy();
    });

    it('draws a card whose values were measured before right in its first frame', async () => {
      const values = [DOSE, LONG('vessel', 'Gefäß im ersten Bild')];
      fixture.componentInstance.values.set(values);
      await settle();
      expect(full('vessel')).toBeTrue();
      fixture.destroy();

      // Before the observer reports the new grid's width.
      fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.values.set(values);
      fixture.detectChanges();
      expect(cell('vessel').classList).toContain('full2');
      expect(cell('dose').classList).toContain('full2');
    });

    it('reads the layout only right after the window changed its size', async () => {
      fixture.componentInstance.values.set([DOSE, LONG('vessel', 'Gefäß')]);
      await settle();
      window.dispatchEvent(new Event('resize'));
      await settle();
      const reads = spyOn(
        HTMLElement.prototype,
        'getBoundingClientRect',
      ).and.callThrough();
      fixture.componentInstance.values.set([
        { ...DOSE },
        LONG('vessel', 'Gefäß'),
      ]);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(reads).not.toHaveBeenCalled();
    });

    it('defers initial measurement to one shared ResizeObserver without reading layout on mount', async () => {
      let observerCreations = 0;
      const OriginalObserver = window.ResizeObserver;
      class CountingResizeObserver extends OriginalObserver {
        public constructor(callback: ResizeObserverCallback) {
          super(callback);
          observerCreations++;
        }
      }
      const computedStyle = spyOn(window, 'getComputedStyle').and.callThrough();
      window.ResizeObserver = CountingResizeObserver;
      try {
        const fixtures = [0, 1, 2].map(() =>
          TestBed.createComponent(HostComponent),
        );
        for (const item of fixtures) {
          item.detectChanges();
        }
        await Promise.all(fixtures.map((item) => item.whenStable()));

        expect(computedStyle).not.toHaveBeenCalled();
        expect(observerCreations).toBeLessThanOrEqual(1);
        for (const item of fixtures) {
          item.destroy();
        }
      } finally {
        window.ResizeObserver = OriginalObserver;
      }
    });
  });
});
