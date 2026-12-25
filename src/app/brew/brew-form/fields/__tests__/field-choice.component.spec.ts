import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { FieldView } from '../../../../../stores/brews/field-view';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import type { Told } from '../../told';
import { FieldChoiceComponent } from '../field-choice.component';
import { missing, TOOLS, VESSEL, WATER } from './example-fields';

@Component({
  imports: [FieldChoiceComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page bq-page" [style.width.px]="width()" [dir]="dir()">
    <app-field-choice [view]="view()" (told)="told.push($event)" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly view = signal<FieldView>(WATER);
  public readonly told: Told[] = [];
}

describe('FieldChoiceComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const key = () => page.find<HTMLButtonElement>('button');
  /** By what stands in it, as whoever taps by voice says what is to be seen. */
  const said = () => {
    expect(key().ariaLabel).toBeNull();
    return accessibleName(key());
  };
  const described = () =>
    document
      .getElementById(key().getAttribute('aria-describedby') ?? '')
      ?.textContent.trim();

  async function show(view: FieldView): Promise<void> {
    page.host.view.set(view);
    await page.drawn();
  }

  it('is a box with its name and what is chosen, and leads on to its sheet', () => {
    expect(page.find('.bq-pick-label').textContent.trim()).toBe('Wasser');
    expect(page.find('.bq-pick-value').textContent.trim()).toBe(
      'Pure Coffee Water',
    );
    expect(said()).toBe('Wasser, Pure Coffee Water');
    expect(key().getAttribute('aria-haspopup')).toBe('dialog');
    expect(key().getBoundingClientRect().height).toBe(56);
    expect(page.all('ion-icon').length).toBe(1);

    key().click();

    expect(page.host.told).toEqual([{ do: 'open', sheet: 'water' }]);
  });

  it('opens the sheet of its field', async () => {
    const opened: unknown[] = [];
    for (const field of [
      'method_of_preparation',
      'mill',
      'method_of_preparation_tool',
      'vessel',
      'set_custom_brew_time',
    ] as const) {
      await show({ ...WATER, key: field });
      key().click();
      opened.push(page.host.told.at(-1));
    }

    expect(opened).toEqual(
      ['method', 'mill', 'tools', 'vessel', 'timeOfDay'].map((sheet) => ({
        do: 'open',
        sheet,
      })),
    );
  });

  it('takes the focus with a tap, so that the sheet can give it back', () => {
    key().blur();
    key().click();

    expect(document.activeElement).toBe(key());
  });

  it('is a dash as long as nothing is chosen, and says so', async () => {
    await show(missing(TOOLS));

    expect(page.find('.bq-pick-value').textContent.trim()).toBe('–');
    expect(said()).toBe('Zubehör, leer');
  });

  it('has a quiet text beside its value, below it where both have no room', async () => {
    await show(VESSEL);
    expect(said()).toBe('Gefäß, Hario Kanne 600, 238 g abgezogen');
    const lines = () =>
      page.place('.bq-pick-note').top - page.place('.bq-pick-value').bottom;

    expect(lines()).toBeLessThan(0);
    expect(page.place('.bq-pick-note').to).toBeLessThanOrEqual(
      page.place('ion-icon').from,
    );

    await page.resize(200);
    expect(lines()).toBeGreaterThanOrEqual(0);
  });

  it('hyphenates a name only where one of its words is wider than the box', async () => {
    const inLines = () =>
      page
        .all('.bq-word')
        .map((word) => Math.round(word.getBoundingClientRect().height / 21.25));
    await show({ ...VESSEL, text: 'Espressotasse rot' });
    await page.resize(163);
    expect(inLines()).toEqual([1, 1]);

    await page.resize(110);

    expect(inLines()).toEqual([2, 1]);
    const [word] = page.all('.bq-word');
    expect(getComputedStyle(word).hyphens).toBe('auto');
    expect(word.scrollWidth).toBeLessThanOrEqual(word.clientWidth);
  });

  it('reads each of its texts in the direction of that from right to left', async () => {
    page.host.dir.set('rtl');
    await show({ ...VESSEL, text: '182\u00a0g' });
    /** Whether the first letter of a text stands left of its last one. */
    const isFromLeft = (selector: string) => {
      const texts = document.createTreeWalker(
        page.find(selector),
        NodeFilter.SHOW_TEXT,
      );
      const text = texts.nextNode() as Text;
      const [first, last] = [0, text.length - 1].map((at) => {
        const letter = document.createRange();
        letter.setStart(text, at);
        letter.setEnd(text, at + 1);
        return letter.getBoundingClientRect().left;
      });
      return first < last;
    };

    expect(isFromLeft('.bq-pick-value')).toBeTrue();
    expect(isFromLeft('.bq-pick-note')).toBeTrue();

    await page.resize(110);
    expect(page.place('.bq-pick-note').from).toBe(
      page.place('.bq-pick-label').from,
    );
  });

  it('begins each line of a broken word at the same edge, from right to left as well', async () => {
    await show({ ...VESSEL, text: 'Espressotasse rot' });
    await page.resize(110);

    for (const dir of ['ltr', 'rtl'] as const) {
      page.host.dir.set(dir);
      await page.drawn();
      const [word] = page.all('.bq-word');
      const letters = document.createRange();
      letters.selectNodeContents(word);
      const edge = ({ left, right }: DOMRect) =>
        Math.round(dir === 'rtl' ? right : left);

      const lines = [...letters.getClientRects()].map(edge);

      expect(lines.length).toBeGreaterThan(1);
      expect(new Set(lines))
        .withContext(dir)
        .toEqual(new Set([edge(word.getBoundingClientRect())]));
    }
  });

  it('takes a row of its own where it has more to say', async () => {
    const basis = () => getComputedStyle(key()).flexBasis;
    expect(basis()).not.toBe('100%');

    await show(VESSEL);
    expect(basis()).toBe('100%');
  });

  it('is locked where nothing can be chosen now, and says why', async () => {
    await show({
      ...missing(WATER),
      state: 'locked',
      note: 'keins zur Auswahl',
    });

    expect(key().ariaDisabled).toBe('true');
    expect(key().getAttribute('aria-haspopup')).toBeNull();
    expect(said()).toBe('Wasser, leer, keins zur Auswahl');
    expect(page.find('.bq-pick-note').textContent.trim()).toBe(
      'keins zur Auswahl',
    );
    expect(page.all('ion-icon')).toEqual([]);
    const { borderTopColor, backgroundColor } = getComputedStyle(key());
    expect([borderTopColor, backgroundColor]).toEqual([
      'rgba(0, 0, 0, 0)',
      'rgb(247, 240, 231)',
    ]);

    key().click();
    expect(page.host.told).toEqual([]);
  });

  it('is new since the last choice for the eye and for the ear', async () => {
    const line = () =>
      getComputedStyle(page.find('.bq-pick-value > *')).backgroundImage;
    expect(line()).toBe('none');
    expect(described()).toBeUndefined();

    await show({ ...TOOLS, fresh: true });

    expect(line()).not.toBe('none');
    expect(described()).toBe('neu nach dem Wechsel');
    expect(key().getBoundingClientRect().height).toBe(56);
  });
});
