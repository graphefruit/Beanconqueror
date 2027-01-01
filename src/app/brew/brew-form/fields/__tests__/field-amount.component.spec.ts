import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { FieldView } from '../../../../../stores/brews/field-view';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { buttonsIn, tap } from '../../../../../test-utils/tap';
import type { Told } from '../../told';
import { FieldAmountComponent } from '../field-amount.component';
import { BEVERAGE, missing, TDS, YIELD } from './example-fields';

@Component({
  imports: [FieldAmountComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../theme/_outline-pill.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [dir]="dir()" [style.width.px]="width()">
    <app-field-amount [view]="view()" (told)="told.push($event)" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly view = signal<FieldView>(TDS);
  public readonly told: Told[] = [];
}

const BRIX = 'Brix in TDS umrechnen';
const READ = 'Vom Refraktometer lesen';
const CHART = 'Diagramm zur Extraktion anzeigen';

describe('FieldAmountComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const names = () => buttonsIn(page.find('.page')).map(({ name }) => name);
  const keys = () => page.all<HTMLButtonElement>('button');
  const words = () => keys().map(({ textContent }) => textContent.trim());

  async function show(view: FieldView): Promise<void> {
    page.host.view.set(view);
    await page.drawn();
  }

  it('says beside its number what helps to find it, each in a word of its own', async () => {
    expect(words()).toEqual(['Brix', 'Lesen']);
    expect(names()).toEqual([BRIX, READ]);
    expect(page.all('ion-icon').length).toBe(1);

    await show(YIELD);
    expect(words()).toEqual(['Diagramm']);
    expect(names()).toEqual([CHART]);
  });

  // Whoever speaks to the phone says the word that stands on the key.
  it('has the word of each key in its name', async () => {
    for (const view of [TDS, YIELD]) {
      await show(view);
      for (const { ariaLabel, textContent } of keys()) {
        expect(ariaLabel.toLowerCase().split(' ')).toContain(
          textContent.trim().toLowerCase(),
        );
      }
    }
  });

  it('has only the keys that are of use now', async () => {
    await show({ ...missing(TDS), tools: ['brixCalculator'] });
    expect(words()).toEqual(['Brix']);

    // Its calculator stands at the end of the card, with the units.
    await show({ ...BEVERAGE, tools: ['amounts'] });
    expect(keys()).toEqual([]);

    await show({ ...missing(YIELD), tools: [] });
    expect(keys()).toEqual([]);
  });

  it('tells what was tapped, and which of the keys open something', async () => {
    tap(page.find('.page'), BRIX);
    tap(page.find('.page'), READ);
    expect(keys().map(({ ariaHasPopup }) => ariaHasPopup)).toEqual([
      'dialog',
      null,
    ]);

    await show(YIELD);
    tap(page.find('.page'), CHART);

    expect(page.host.told).toEqual([
      { do: 'open', sheet: 'brix' },
      { do: 'take', field: 'tds', from: 'refractometer' },
      { do: 'open', sheet: 'extraction' },
    ]);
  });

  it('says that the refractometer reads, and takes no second tap until it has', async () => {
    await show({ ...TDS, isReading: true });
    const [brix, read] = keys();

    expect(read.textContent.trim()).toBe('liest …');
    expect(read.ariaLabel).toBe('Refraktometer liest');
    expect([brix.ariaDisabled, read.ariaDisabled]).toEqual([null, 'true']);

    read.click();
    expect(page.host.told).toEqual([]);
  });

  it('is typed in like any other field', () => {
    const field = page.find<HTMLInputElement>('input');
    field.focus();
    field.value = '1,4';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.blur();

    expect(page.host.told).toEqual([
      { do: 'enter', field: 'tds', text: '1,4' },
    ]);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`keeps its keys at the end of the line, 36 high and touched on 44 (${dir})`, async () => {
      page.host.dir.set(dir);
      await page.drawn();

      const box = page.place('app-cell');
      expect(box.bottom - box.top).toBe(56);
      const [brix, read] = keys().map((key) => page.place(key));
      expect(brix.to).toBeLessThan(read.from);
      expect(read.to).toBeLessThan(box.to);
      for (const { from, to, top, bottom } of [brix, read]) {
        expect(bottom - top).toBe(36);
        const middle = (from + to) / 2;
        const across = dir === 'rtl' ? page.host.width() - middle : middle;
        expect(page.at(across, top - 4).closest('button')).not.toBeNull();
        expect(page.at(across, bottom + 3).closest('button')).not.toBeNull();
      }
    });
  }

  it('takes its keys below the number where a line has no room for both, as with large text', async () => {
    await page.resize(272, 200);

    const number = page.place('.figure');
    for (const key of keys()) {
      const { from, to, top } = page.place(key);
      expect(top).toBeGreaterThanOrEqual(number.bottom);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThanOrEqual(272);
    }
  });
});
