import { Component, signal, ViewEncapsulation } from '@angular/core';

import { DrawnPart } from '../../../../test-utils/drawn-part';
import { CardAction, CardActionsComponent } from '../card-actions.component';

const REBUY: CardAction = {
  id: 'rebuy',
  label: 'BEAN_ACTION_REBUY',
  icon: 'heart-outline',
};
const BREW: CardAction = {
  id: 'brew',
  label: 'BEAN_ACTION_BREW',
  primary: true,
};
const EDIT: CardAction = {
  id: 'edit',
  label: 'EDIT',
  icon: 'ellipsis-horizontal',
  iconOnly: true,
};

@Component({
  imports: [CardActionsComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_outline-pill.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-card-actions
      name="Kiambu AA"
      [actions]="actions()"
      [details]="details()"
      (action)="chosen.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly actions = signal<readonly CardAction[]>([REBUY, BREW, EDIT]);
  public readonly details = signal(false);
  public readonly chosen: string[] = [];
}

describe('CardActionsComponent with a main action and symbols', () => {
  const part = new DrawnPart<HostComponent>();
  const keys = () =>
    part.all<HTMLButtonElement>('button').filter((key) => key.offsetWidth > 0);
  const named = (key: HTMLElement) =>
    key.getAttribute('aria-label') ?? key.textContent.trim();
  const width = (key: HTMLElement) => part.place(key).to - part.place(key).from;

  beforeEach(() => part.open(HostComponent));
  afterEach(() => part.close());

  it('stands in one line that the words fill, a symbol alone as round as "…"', () => {
    expect(keys().map(named)).toEqual([
      'Nachkaufen',
      'Brühen',
      'Bearbeiten',
      'Weitere Aktionen für Kiambu AA',
    ]);
    const places = keys().map((key) => part.place(key));
    expect(new Set(places.map((place) => place.top)).size).toBe(1);
    expect(places.at(-1).to).toBe(334);
    expect(keys().slice(2).map(width)).toEqual([44, 44]);
    expect(part.place(keys()[0]).bottom - places[0].top).toBe(44);
    expect(
      keys().map((key) => key.querySelector('ion-icon')?.ariaHidden),
    ).toEqual(['true', undefined, 'true', 'true']);
  });

  it('keeps the longest words of a bean, "Nachkaufen" and "Auftauen", in one line with both symbols', async () => {
    part.host.actions.set([
      REBUY,
      { ...BREW, label: 'BEAN_ACTION_THAW' },
      EDIT,
    ]);
    await part.drawn();
    expect(new Set(keys().map((key) => part.place(key).top)).size).toBe(1);
  });

  it('fills one key in red, the first of two that ask for it', async () => {
    spyOn(console, 'warn');
    part.host.actions.set([{ ...REBUY, primary: true }, BREW, EDIT]);
    await part.drawn();

    const red = getComputedStyle(part.find('.page')).getPropertyValue(
      '--bq-action-primary',
    );
    expect(red).not.toBe('');
    expect(part.all('.bq-primary').map(named)).toEqual(['Nachkaufen']);
    expect(getComputedStyle(part.find('.bq-primary')).color).toBe(
      'rgb(255, 255, 255)',
    );
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('leaves out the symbols on a narrow card, and keeps all words in one line', async () => {
    await part.resize(264);

    expect(keys().map(named)).toEqual([
      'Nachkaufen',
      'Brühen',
      'Weitere Aktionen für Kiambu AA',
    ]);
    expect(part.find('.pill ion-icon').offsetWidth).toBe(0);
    expect(new Set(keys().map((key) => part.place(key).top)).size).toBe(1);
    expect(part.place(keys().at(-1)).to).toBe(264);

    await part.resize(288);
    expect(keys().length).toBe(3);
    await part.resize(290);
    expect(keys().length).toBe(4);
  });

  for (const page of [264, 334]) {
    it(`puts the words below each other at 200 % on ${page}, "…" beside the last, nothing cut`, async () => {
      await part.resize(page, 200);

      const [rebuy, brew, more] = keys().map((key) => part.place(key));
      expect(keys().map(named)).toEqual([
        'Nachkaufen',
        'Brühen',
        'Weitere Aktionen für Kiambu AA',
      ]);
      expect([rebuy.from, rebuy.to]).toEqual([0, page]);
      expect(brew.top).toBeGreaterThanOrEqual(rebuy.bottom);
      expect(more.top).toBeLessThan(brew.bottom);
      expect(more.to).toBe(page);
      for (const key of keys()) {
        expect(key.scrollWidth).toBeLessThanOrEqual(key.clientWidth);
      }
    });
  }

  it('gives a word too long beside "…" the whole line at 200 %, "…" below it', async () => {
    part.host.actions.set([
      { id: 'edit', label: 'EDIT' },
      { ...BREW, label: 'NAV_BARISTA_MODE' },
    ]);
    await part.resize(264, 200);

    const [, barista, more] = keys().map((key) => part.place(key));
    expect([barista.from, barista.to]).toEqual([0, 264]);
    const words = document.createRange();
    words.selectNodeContents(part.find('.bq-primary'));
    expect(words.getClientRects().length).toBe(1);
    expect(more.top).toBeGreaterThanOrEqual(barista.bottom);
    expect(more.to).toBe(264);
  });

  it('has a row to all details above the keys, first in the order of Tab, that reports DETAIL', async () => {
    expect(keys().length).toBe(4);
    part.host.details.set(true);
    await part.drawn();

    const [details, rebuy] = keys();
    expect(named(details)).toBe('Alle Details');
    const place = part.place(details);
    expect([place.from, place.to, place.bottom - place.top]).toEqual([
      0, 334, 52,
    ]);
    expect(part.place(rebuy).top).toBe(place.bottom);

    details.click();
    rebuy.click();
    expect(part.host.chosen).toEqual(['DETAIL', 'rebuy']);
  });

  it('lets a single word below that row fill the line up to "…"', async () => {
    part.host.details.set(true);
    part.host.actions.set([{ id: 'EDIT', label: 'BEAN_ACTION_REBUY' }]);
    await part.drawn();

    const [, word, more] = keys().map((key) => part.place(key));
    expect([word.from, word.to]).toEqual([0, 334 - 44 - 8]);
    expect(more.to).toBe(334);
  });
});
