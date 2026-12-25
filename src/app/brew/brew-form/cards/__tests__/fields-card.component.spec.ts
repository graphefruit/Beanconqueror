import { Component, signal, ViewEncapsulation } from '@angular/core';

import { CARD_HEADS } from '../../../../../stores/brews/brew-card-heads';
import type { FieldView } from '../../../../../stores/brews/field-view';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { typeText } from '../../../../../test-utils/type-into';
import {
  BEANS_IN,
  BLOOM,
  BREW_TIME,
  GRIND,
  missing,
  RATIO,
  SPEED,
} from '../../fields/__tests__/example-fields';
import type { Told } from '../../told';
import { FieldsCardComponent } from '../fields-card.component';

const RESULT = [missing(BEANS_IN), missing(BREW_TIME), RATIO, missing(BLOOM)];

@Component({
  imports: [FieldsCardComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-fields-card
      [title]="title()"
      [icon]="icon"
      [views]="views()"
      [endsWithUnits]="endsWithUnits()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly title = signal(CARD_HEADS.result.title);
  public readonly icon = CARD_HEADS.result.icon;
  public readonly views = signal<readonly FieldView[]>(RESULT);
  public readonly endsWithUnits = signal(false);
  public readonly told: Told[] = [];
}

describe('FieldsCardComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const boxes = () => page.all('app-cell').map((box) => page.place(box));
  const names = () =>
    page.all('.label').map((label) => label.textContent.trim());

  it('has a heading with its sign, and its fields below it in their order', () => {
    const heading = page.find('h2');
    expect(heading.textContent.trim()).toBe('Ergebnis');
    expect(heading.querySelector('ion-icon').getAttribute('name')).toBe(
      'beanconqueror-nodo-coffee',
    );
    expect(heading.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(page.place(heading).from).toBe(0);
    expect(names()).toEqual([
      'Bohnenmenge',
      'Brühzeit',
      'Brühverhältnis',
      'Blooming-Zeit / Preinfusion',
    ]);
  });

  it('lies on white with round corners, its boxes 12 in from its sides', () => {
    const card = getComputedStyle(page.find('app-fields-card'));
    expect(card.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(card.borderRadius).toBe('12px');

    const [first, second] = boxes();
    expect(first.from).toBe(12);
    expect(second.to).toBe(346);
    expect(page.place('app-fields-card').bottom).toBe(boxes()[3].bottom + 13);
  });

  it('has two fields beside each other, 8 apart, and one that is left over alone in its row', async () => {
    const [first, second, third] = boxes();
    expect([first.top, first.to + 8]).toEqual([second.top, second.from]);
    expect(first.to - first.from).toBeCloseTo(163, 0);
    expect(third.top).toBe(first.bottom + 8);

    // Never three, however wide the card is.
    await page.resize(552);
    expect(boxes()[2].top).toBe(boxes()[0].bottom + 8);

    await page.resize(358);
    page.host.views.set([SPEED]);
    await page.drawn();
    expect(boxes()[0].to).toBe(346);
  });

  it('has them one below the other where two find no room', async () => {
    const inRows = () => new Set(boxes().map(({ top }) => top)).size;
    for (const [width, textSize, rows] of [
      [358, 130, 2],
      [358, 150, 4],
      [358, 200, 4],
      [296, 100, 2],
      [296, 130, 4],
      [296, 200, 4],
      [552, 100, 2],
      [552, 200, 2],
    ]) {
      await page.resize(width, textSize);
      expect(inRows()).withContext(`${width} at ${textSize} %`).toBe(rows);
      for (const box of boxes()) {
        expect(box.to).toBeLessThanOrEqual(width - 11.9);
      }
    }
  });

  it('begins at the other side from right to left', async () => {
    page.host.dir.set('rtl');
    await page.drawn();
    const [first, second] = boxes();

    expect(first.from).toBe(12);
    expect(second.from).toBe(first.to + 8);
  });

  it('has a lone field without a heading for a grind size in words', async () => {
    page.host.title.set('');
    page.host.views.set([{ ...GRIND, text: 'etwas unter 4', unit: undefined }]);
    await page.drawn();

    expect(page.all('h2')).toEqual([]);
    const [box] = boxes();
    expect([box.from, box.top, box.to]).toEqual([12, 12, 346]);
    expect(page.place('app-fields-card').bottom).toBe(box.bottom + 12);
  });

  it('tells what its fields tell', () => {
    typeText(page.find<HTMLInputElement>('input'), '18,6');

    expect(page.host.told).toEqual([
      { do: 'enter', field: 'bean_weight_in', text: '18,6' },
    ]);
  });

  it('ends with the way to the units of its amounts where that is wanted', async () => {
    expect(page.all('app-units-line')).toEqual([]);

    page.host.endsWithUnits.set(true);
    await page.drawn();

    const key = page.find('app-units-line button');
    expect(page.place('app-units-line').top).toBe(boxes()[3].bottom + 8);
    expect(page.place('app-fields-card').bottom).toBe(
      page.place(key).bottom + 4,
    );
    key.click();
    expect(page.host.told).toEqual([{ do: 'open', sheet: 'amounts' }]);
  });

  it('leaves a field that is typed in where it is as another one comes or goes', async () => {
    const field = page.all<HTMLInputElement>('input')[1];
    field.focus();

    page.host.views.set([SPEED, ...RESULT.slice(0, 2)]);
    await page.drawn();

    expect(document.activeElement).toBe(field);
    expect(field.labels[0].textContent.trim()).toBe('Brühzeit');
    expect(names().slice(0, 3)).toEqual([
      'Mühlen\u00adgeschwindigkeit',
      'Bohnenmenge',
      'Brühzeit',
    ]);
  });
});
