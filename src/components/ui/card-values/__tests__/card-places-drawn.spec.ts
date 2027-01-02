import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { CardValue, CardValuesComponent } from '../card-values.component';

@Component({
  imports: [CardValuesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
  ],
  // As the card of a grinder sets its units and words.
  styles: `
    app-card-values {
      --bq-values-unit: var(--bq-type-label);
      --bq-values-unit-weight: 500;
      --bq-values-words: var(--bq-type-caption);
    }
  `,
  template: `<div class="page" [style.width.px]="width()">
    <app-card-values labels="before" [places]="2" [values]="values()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(254);
  public readonly values = signal<readonly CardValue[]>([]);
}

@Component({
  imports: [CardValuesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-card-values stackable [places]="3" [values]="values()" />
  </div>`,
})
class StackableHostComponent {
  public readonly width = signal(326);
  public readonly values = signal<readonly CardValue[]>([]);
}

describe('the places of a last success, as drawn', () => {
  const part = new DrawnPart<StackableHostComponent>();

  beforeEach(() => part.open(StackableHostComponent));
  afterEach(() => part.close());

  const place = (key: string, shown: string, isNumber = true): CardValue => ({
    key,
    label: key,
    shown,
    figure: isNumber ? { number: shown, unit: '' } : undefined,
  });

  for (const [words, isStacked] of [
    ['mittelgrob', false],
    ['mittel, eher grob', false],
    ['etwas feiner als Filter, kurz vor der Kerbe', true],
    ['zwischenstufengrob eingestellt, kurz vor der Kerbe', true],
  ] as const) {
    it(`${isStacked ? 'gives the width to' : 'keeps beside the others'} "${words}"`, async () => {
      for (const width of [256, 326]) {
        part.host.values.set([
          place('recipe', '30'),
          place('time', '4:00'),
          place('grind', words, false),
        ]);
        await part.resize(width);
        await part.drawn();
        expect(part.find('app-card-values').classList.contains('list'))
          .withContext(`${width}`)
          .toBe(isStacked);
      }
    });
  }
});

/** The places of a grinder or a method in the words and the fonts of the app. */
describe('the places with their labels before them, as drawn', () => {
  const part = new DrawnPart<HostComponent>();

  const brews = (number: string): CardValue => ({
    key: 'brews',
    label: 'Brühungen',
    shown: number,
    figure: { number, unit: '' },
  });
  const text = (label: string, shown: string): CardValue => ({
    key: 'second',
    label,
    shown,
  });
  const clicks: CardValue = {
    ...text('Mahlgrad', '24'),
    figure: { number: '24', unit: 'Klicks' },
  };

  async function draw(
    width: number,
    values: readonly CardValue[],
    textSize = 100,
  ): Promise<void> {
    part.host.values.set(values);
    await part.resize(width, textSize);
    refreshTextScale(document);
    await part.drawn();
  }

  /** The words of a cell as drawn: where they begin and end, and their lines. */
  const words = (key: string, of: 'dt' | 'dd') => {
    const range = document.createRange();
    range.selectNodeContents(part.find(`[data-key=${key}] ${of}`));
    const { left, right, top, bottom } = range.getBoundingClientRect();
    const from = part.find('.page').getBoundingClientRect().left;
    return { left: left - from, right: right - from, top, bottom };
  };
  const isBeside = (key: string) =>
    words(key, 'dd').left > words(key, 'dt').right - 0.5 &&
    words(key, 'dd').top < words(key, 'dt').bottom;

  beforeEach(() => part.open(HostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  // The card of a phone 390 wide, and the one beside the detail of a tablet.
  for (const width of [254, 247]) {
    it(`keeps long counts of brews off the line before the second place, ${width} wide`, async () => {
      for (const count of ['224', '1.312', '9.999', '10.639', '28.888']) {
        await draw(width, [brews(count), clicks]);

        expect(isBeside('brews')).withContext(count).toBeTrue();
        expect(isBeside('second')).withContext(count).toBeTrue();
        const line = part.place('[data-key=second]').from;
        expect(line - words('brews', 'dd').right)
          .withContext(count)
          .toBeGreaterThanOrEqual(6);
      }
    });

    it(`keeps a word of nine letters behind its label, ${width} wide`, async () => {
      for (const word of ['mittelfei', 'sehr fein', 'mittelgro', 'Filter V6']) {
        await draw(width, [brews('7'), text('Mahlgrad', word)]);
        expect(isBeside('second')).withContext(word).toBeTrue();
      }
    });
  }

  it('leaves a long count its size on a narrow card, where it has the line to itself', async () => {
    for (const count of ['7', '10.639']) {
      await draw(208, [brews(count), clicks]);
      expect(getComputedStyle(part.find('[data-key=brews] dd')).fontSize)
        .withContext(count)
        .toBe('20px');
      expect(isBeside('brews')).withContext(count).toBeTrue();
    }
  });

  it('sets each value right behind its label at 200 %', async () => {
    for (const [label, shown] of [
      ['zuletzt', 'heute'],
      ['zuletzt', 'gestern'],
      ['zuletzt', '19. Dez.'],
      ['Mahlgrad', '14,5'],
    ]) {
      await draw(264, [brews('129'), text(label, shown)], 200);
      for (const key of ['brews', 'second']) {
        expect(isBeside(key)).withContext(shown).toBeTrue();
        expect(words(key, 'dd').left - words(key, 'dt').right)
          .withContext(shown)
          .toBeLessThan(8);
      }
    }
    await draw(264, [brews('129'), clicks], 200);
    expect(isBeside('second')).toBeTrue();
  });
});
