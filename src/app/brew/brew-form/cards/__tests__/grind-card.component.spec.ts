import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { FieldView } from '../../../../../stores/brews/field-view';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { typeText } from '../../../../../test-utils/type-into';
import { GRIND } from '../../fields/__tests__/example-fields';
import type { EarlierGrinds } from '../../plate/grind-view';
import type { Told } from '../../told';
import { GrindCardComponent } from '../grind-card.component';

const SENTENCE: FieldView = {
  ...GRIND,
  text: 'zwischen 3 und 4, eher Richtung 3',
  unit: undefined,
};
const NONE: EarlierGrinds = { last: [], isOfOtherBean: false };

function last(...texts: string[]): EarlierGrinds {
  const grinds = texts.map((text) => ({ text, said: text, stored: text }));
  return { ...NONE, last: grinds };
}

@Component({
  imports: [GrindCardComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-grind-card
      [size]="size"
      [earlier]="earlier()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly size = SENTENCE;
  public readonly earlier = signal(last('etwas unter 4'));
  public readonly told: Told[] = [];
}

describe('GrindCardComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const field = () => page.find<HTMLTextAreaElement>('textarea');
  const keys = () => page.all<HTMLButtonElement>('app-earlier-grinds button');
  const card = () => page.place('app-grind-card');
  const box = () => page.place('app-cell');

  it('has the whole sentence in a box as wide as the card, and tells what is typed', () => {
    expect(page.find('.label').textContent.trim()).toBe('Mahlgrad');
    expect(field().value).toBe(SENTENCE.text);
    expect([box().from, box().to, box().top]).toEqual([12, 346, 12]);

    typeText(field(), 'knapp unter 3');
    expect(page.host.told).toEqual([
      { do: 'enter', field: 'grind_size', text: 'knapp unter 3' },
    ]);
  });

  it('has those before it below, down to its own end', () => {
    expect(keys().map((key) => key.innerText.trim())).toEqual([
      jasmine.stringMatching(/^zuletzt/),
      'etwas unter 4',
    ]);
    for (const { top, bottom } of keys().map((key) => page.place(key))) {
      expect(top).toBe(box().bottom);
      expect(bottom).toBe(card().bottom);
    }

    keys()[0].click();
    keys()[1].click();
    expect(page.host.told).toEqual([
      { do: 'open', sheet: 'grindHistory' },
      {
        do: 'take',
        field: 'grind_size',
        from: 'last',
        text: 'etwas unter 4',
      },
    ]);
  });

  it('is the box alone where there is nothing to compare it with', async () => {
    page.host.earlier.set(NONE);
    await page.drawn();
    expect(keys()).toEqual([]);
    expect(card().bottom).toBe(box().bottom + 12);
  });

  it('cuts none of them on a narrow phone with large text, each to be touched', async () => {
    page.host.earlier.set(
      last('etwas unter 4', 'zwischen 3 und 4, zuletzt eher zu fein', '22'),
    );
    for (const dir of ['ltr', 'rtl'] as const) {
      page.host.dir.set(dir);
      await page.resize(296, 200);

      expect(keys().length).toBe(4);
      for (const key of keys()) {
        const { from, to, top, bottom } = page.place(key);
        expect(to - from).toBeGreaterThanOrEqual(44);
        expect(bottom - top).toBeGreaterThanOrEqual(44);
        const text = page.place(key.querySelector('.text'));
        expect(text.from).toBeGreaterThanOrEqual(12);
        expect(text.to).toBeLessThanOrEqual(284);
      }
    }
  });
});
