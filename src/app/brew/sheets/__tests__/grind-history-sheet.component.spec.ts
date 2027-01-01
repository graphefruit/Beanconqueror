import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { GroundBrew } from '../../../../stores/brews/grind-step-rules';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { buttonName } from '../../../../test-utils/tap';
import type { GrindHistoryView, GroundRow } from '../grind-history-rules';
import {
  BURRS_ROLE,
  GrindHistorySheetComponent,
} from '../grind-history-sheet.component';

const SET: GroundRow = {
  brew: 'b1',
  stored: '14.5',
  grind: [{ number: '14,5', unit: '' }],
  isInWords: false,
  result: [{ number: '36,4', unit: 'g' }, ' in ', { number: '0:28', unit: '' }],
  when: ['Heute', ', ', { number: '07:42', unit: '' }, ' · eingestellt'],
  rating: { text: '4,5', stars: 4.5 },
  isBest: true,
  isSet: true,
  name: 'Mahlgrad 14,5 übernehmen, heute, 07:42, eingestellt',
};
const CLICKS: GroundRow = {
  ...SET,
  brew: 'b2',
  stored: '23',
  grind: [{ number: '23', unit: 'Klicks' }],
  when: ['Gestern', ', ', { number: '15:20', unit: '' }],
  rating: { text: '8/10' },
  isBest: false,
  isSet: false,
  name: 'Mahlgrad 23 Klicks übernehmen, gestern, 15:20',
};
const SENTENCE: GroundRow = {
  ...CLICKS,
  brew: 'b3',
  stored: 'zwischen 3 und 4, zuletzt eher zu fein',
  grind: 'zwischen 3 und 4, zuletzt eher zu fein',
  isInWords: true,
};
const BARE: GroundRow = {
  ...CLICKS,
  brew: 'b4',
  result: undefined,
  rating: undefined,
};
const OF = ['Daterra Sweet Collection', 'Niche Zero', 'Sanremo YOU'];

/** These rows in the place of what the rule writes of their brews. */
function historyOf(
  rows: readonly GroundRow[],
  from?: GrindHistoryView['from'],
): GrindHistoryView {
  return {
    of: OF,
    others: [],
    brews: rows.map(({ brew }) => ({ brew }) as GroundBrew),
    rowOf: ({ brew }) => rows.find((row) => row.brew === brew),
    ...(from && { from }),
  };
}

/** A sheet of a phone of 390 has as much, one of 320 as much of that. */
const PHONE = 390;

@Component({
  imports: [GrindHistorySheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  styles: `
    .page > app-grind-history-sheet {
      display: flex;
      flex-direction: column;
      height: 700px;
    }
  `,
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-grind-history-sheet [history]="history()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(PHONE);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly history = signal(historyOf([SET, CLICKS, SENTENCE, BARE]));
}

describe('GrindHistorySheetComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const rows = () => page.all<HTMLButtonElement>('.row');
  const partOf = (row: Element, selector: string) =>
    row.querySelector<HTMLElement>(selector);
  const placeOf = (row: Element, selector: string) =>
    page.place(partOf(row, selector));

  it('says what all of the brews have in common below its title', () => {
    expect(page.find('h1').textContent).toBe('Mahlgrade');
    expect(
      page.all('.of .piece').map(({ textContent }) => textContent),
    ).toEqual(OF);
  });

  it('has a key for each brew, which says all that it shows', () => {
    expect(rows().map((row) => buttonName(row))).toEqual(
      [SET, CLICKS, SENTENCE, BARE].map(({ name }) => name),
    );
    expect(page.find('ul').children.length).toBe(4);
  });

  it('shows the grind size large, what it has brought beside it, and the rating at the end', () => {
    const [set] = rows();
    const grind = placeOf(set, '.grind');
    const brought = placeOf(set, '.brought');
    const rated = placeOf(set, '.rated');

    expect(getComputedStyle(partOf(set, '.grind')).fontSize).toBe('32px');
    expect(grind.from).toBe(16);
    expect(brought.from).toBeCloseTo(111.2, 0);
    expect(rated.to).toBe(PHONE - 16);
    expect(page.place(set)).toEqual(
      jasmine.objectContaining({ from: 8, to: PHONE - 8 }),
    );
    expect(set.getBoundingClientRect().height).toBe(64);
    expect(partOf(set, '.best').textContent.trim()).toBe('Beste');
    expect(partOf(rows()[1], '.best')).toBeNull();
  });

  it('has stars only where one rates with them', () => {
    expect(partOf(rows()[0], 'app-star-line')).not.toBeNull();
    expect(partOf(rows()[1], 'app-star-line')).toBeNull();
    expect(partOf(rows()[1], '.rating').textContent.trim()).toBe('8/10');
    expect(partOf(rows()[3], '.rating')).toBeNull();
    expect(partOf(rows()[3], '.result')).toBeNull();
  });

  it('gives a sentence the row to itself', () => {
    const sentence = rows()[2];
    const words = placeOf(sentence, '.grind');
    expect(getComputedStyle(partOf(sentence, '.grind')).fontSize).toBe('16px');
    expect(words.to).toBeGreaterThan(PHONE - 100);
    expect(placeOf(sentence, '.brought').top).toBeGreaterThan(words.bottom);
    expect(placeOf(sentence, '.brought').from).toBe(16);
  });

  it('has the rating of a sentence beside what it has brought, on a phone of 320 as well', async () => {
    for (const width of [PHONE, 320]) {
      await page.resize(width);
      const sentence = rows()[2];
      const rated = placeOf(sentence, '.rated');
      const brought = placeOf(sentence, '.brought');
      expect(rated.top).withContext(`${width}`).toBeLessThan(brought.bottom);
      expect(rated.to)
        .withContext(`${width}`)
        .toBe(width - 16);
    }
  });

  it('has all of it on any phone, one part below the other as the text gets larger', async () => {
    const down = (row: Element) =>
      ['.grind', '.brought', '.rated']
        .map((part) => ({ part, ...placeOf(row, part) }))
        .sort((one, other) => one.top - other.top || one.from - other.from);

    for (const [width, textSize, order] of [
      [320, 100, '.rated .grind .brought'],
      [390, 130, '.grind .rated .brought'],
      [320, 200, '.grind .brought .rated'],
    ] as const) {
      for (const dir of ['ltr', 'rtl'] as const) {
        page.host.dir.set(dir);
        await page.resize(width, textSize);
        const context = `${width}, ${textSize} %, ${dir}`;
        const parts = down(rows()[0]);
        expect(parts.at(-1).part)
          .withContext(context)
          .toBe(order.split(' ').at(-1));
        for (const row of rows()) {
          for (const part of row.querySelectorAll('*')) {
            const { from, to } = page.place(part);
            expect(from).withContext(context).toBeGreaterThanOrEqual(8);
            expect(to)
              .withContext(context)
              .toBeLessThanOrEqual(width - 8);
          }
        }
      }
    }
  });

  it('closes with the grind size as it is stored, and without one by the one that is set and by ✕', () => {
    const answers: unknown[] = [];
    const modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: (data: unknown) => Promise.resolve(answers.push(data)),
    });
    modal.append(page.find('app-grind-history-sheet'));
    const inSheet = (selector: string) => [
      ...modal.querySelectorAll<HTMLElement>(selector),
    ];

    inSheet('.row')[2].click();
    inSheet('.row')[0].click();
    inSheet('app-sheet-head .close')[0].click();
    expect(answers).toEqual([SENTENCE.stored, undefined, undefined]);
  });

  it('has those of other burrs below, which a key takes and no row', async () => {
    page.host.history.set({
      ...historyOf([SET]),
      burrs: { name: 'Original', note: 'gewählt, eingebaut' },
      others: [
        {
          burr: 'nitro',
          name: 'Nitro Blade',
          note: '',
          rows: [CLICKS, SENTENCE],
          take: 'Nitro Blade nehmen',
        },
      ],
    });
    await page.drawn();

    expect(page.all('h2').map((head) => head.innerText.trim())).toEqual([
      'Original gewählt, eingebaut',
      'Nitro Blade',
    ]);
    expect(page.all('button.row').length).toBe(1);
    expect(page.all('.other .row').length).toBe(2);
    expect(page.find('.bq-outline-pill').offsetHeight).toBeGreaterThanOrEqual(
      44,
    );
    const answers: unknown[] = [];
    const modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: (...answer: unknown[]) => Promise.resolve(answers.push(answer)),
    });
    modal.append(page.find('app-grind-history-sheet'));
    modal.querySelector<HTMLElement>('.bq-outline-pill')?.click();
    expect(answers).toEqual([['nitro', BURRS_ROLE]]);
  });

  it('says that there is none yet, and from which other bean the one comes that is set', async () => {
    const from = [
      '14,5 kommt von Kiambu AA, gestern, ',
      { number: '15:20', unit: '' },
      '.',
    ];
    page.host.history.set(historyOf([], from));
    await page.drawn();
    expect(page.all('ul')).toEqual([]);
    expect(page.all('p').map((text) => accessibleName(text))).toEqual([
      'Mit dieser Bohne, Mühle und Zubereitung noch keine Brühung.',
      '14,5 kommt von Kiambu AA, gestern, 15:20 .',
    ]);

    page.host.history.set(historyOf([]));
    await page.drawn();
    expect(page.all('p').length).toBe(1);

    // Also above those of its own, none of which is set then.
    page.host.history.set(historyOf([CLICKS], from));
    await page.drawn();
    expect(page.all('p:not(.of)').map((text) => accessibleName(text))).toEqual([
      '14,5 kommt von Kiambu AA, gestern, 15:20 .',
    ]);
    expect(page.place('p:not(.of)').bottom).toBeLessThanOrEqual(
      page.place('ul').top,
    );
  });

  it('draws the newest first, and older ones as they are asked for', async () => {
    const many = Array.from({ length: 120 }, (_, at) => ({
      ...CLICKS,
      brew: `b${at}`,
    }));
    const history = historyOf(many);
    const rowOf = jasmine.createSpy('rowOf', history.rowOf).and.callThrough();
    page.host.history.set({ ...history, rowOf });
    await page.drawn();
    expect(rows().length).toBe(50);
    // To write all of them would hold up the tap that opens the sheet.
    expect(rowOf).toHaveBeenCalledTimes(50);
    expect(page.find('.older').innerText.trim()).toBe('70 ältere ansehen');

    page.find('.older').click();
    await page.drawn();
    expect(rows().length).toBe(100);
    // The focus is on the first of them, as the key can have gone.
    expect(document.activeElement).toBe(rows()[50]);

    page.find('.older').click();
    await page.drawn();
    expect(rows().length).toBe(120);
    expect(page.all('.older')).toEqual([]);
    expect(document.activeElement).toBe(rows()[100]);
  });
});
