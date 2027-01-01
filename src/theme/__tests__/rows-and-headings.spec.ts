import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideIonicAngular } from '@ionic/angular';
import { defineCustomElement as defineButton } from '@ionic/core/components/ion-button.js';
import { defineCustomElement as defineItem } from '@ionic/core/components/ion-item.js';
import { defineCustomElement as defineList } from '@ionic/core/components/ion-list.js';
import { defineCustomElement as defineRange } from '@ionic/core/components/ion-range.js';
import { defineCustomElement as defineSegmentButton } from '@ionic/core/components/ion-segment-button.js';
import { defineCustomElement as defineSegment } from '@ionic/core/components/ion-segment.js';
import { defineCustomElement as defineToggle } from '@ionic/core/components/ion-toggle.js';

import { until } from '../../test-utils/settings-section-harness';

/** A page and a sheet of settings with the styles of the app. */
@Component({
  selector: 'test-host',
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../bq-tokens.scss', '../../app/app.scss', '../_bq-blocks.scss'],
  template: ``,
})
class HostComponent {}

describe('a card of rows and the heading above it', () => {
  // No test before may have started Ionic, which marks the page and draws its elements so.
  beforeEach(() => {
    document.documentElement.classList.add('md');
    defineButton();
    defineItem();
    TestBed.configureTestingModule({
      providers: [provideIonicAngular({ mode: 'md' })],
    });
  });

  async function show(markup: string): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.nativeElement as HTMLElement;
    host.innerHTML = markup;
    // An element of Ionic and what lies in it have their style once it has rendered.
    const parts = [...host.querySelectorAll('*')];
    const isDrawn = (part: Element) =>
      getComputedStyle(part).display !== '' &&
      (!part.localName.startsWith('ion-') ||
        part.classList.contains('hydrated'));
    for (let frame = 0; frame < 60 && !parts.every(isDrawn); frame++) {
      await new Promise((done) => requestAnimationFrame(done));
    }
    return host;
  }

  afterEach(() =>
    document.documentElement.classList.remove('ion-palette-dark'),
  );

  for (const dark of [false, true]) {
    it(`shows a switch that is on in red on a page and in a sheet (${dark ? 'dark' : 'light'})`, async () => {
      document.documentElement.classList.toggle('ion-palette-dark', dark);
      const rows =
        '<ion-list class="bq-rows"><ion-item><ion-toggle></ion-toggle></ion-item></ion-list>';
      const host = await show(
        `${rows}<ion-modal class="bq-sheet" style="display: block">${rows}</ion-modal>`,
      );

      const seen = [...host.querySelectorAll('ion-toggle')].map((toggle) => {
        const style = getComputedStyle(toggle);
        return [
          style.getPropertyValue('--track-background-checked').trim(),
          style.getPropertyValue('--handle-background-checked').trim(),
        ];
      });
      expect(seen).toEqual([
        ['#c73545', '#ffffff'],
        ['#c73545', '#ffffff'],
      ]);
    });
  }

  it('gives every row of a sheet the height of a choice', async () => {
    const host = await show(
      '<ion-modal class="bq-sheet" style="display: block"><ion-list class="bq-rows"><ion-item><ion-checkbox>In stock</ion-checkbox></ion-item></ion-list></ion-modal>',
    );
    const row = getComputedStyle(host.querySelector('ion-item'));
    const box = getComputedStyle(host.querySelector('ion-checkbox'));

    expect(row.getPropertyValue('--min-height').trim()).toBe('52px');
    expect(box.getPropertyValue('--size').trim()).toBe('22px');
  });

  it('keeps the chevron of a row at 20 at large text', async () => {
    const host = await show(
      '<ion-list class="bq-rows"><ion-item button detail="true"><ion-label>Scale</ion-label></ion-item></ion-list>',
    );
    const chevron = host
      .querySelector('ion-item')
      .shadowRoot.querySelector('.item-detail-icon');
    const normal = getComputedStyle(chevron).fontSize;
    document.documentElement.style.fontSize = '200%';
    const large = getComputedStyle(chevron).fontSize;
    document.documentElement.style.fontSize = '';

    expect([normal, large]).toEqual(['20px', '20px']);
  });

  it('sets the heading larger and stronger than the names it leads, in full ink', async () => {
    const host = await show(
      '<h2 class="bq-section-title">Devices</h2><ion-list class="bq-rows"><ion-item><ion-label>Scale</ion-label></ion-item></ion-list>',
    );
    const heading = getComputedStyle(host.querySelector('h2'));

    expect(heading.fontSize).toBe('18px');
    expect(heading.fontWeight).toBe('650');
    expect(heading.color).toBe('rgb(33, 25, 20)');
    expect(parseFloat(heading.fontSize)).toBeGreaterThan(
      parseFloat(getComputedStyle(host.querySelector('ion-label')).fontSize),
    );
  });

  describe('in the card of a section', () => {
    const CARD = `<div class="bq-page"><section class="bq-section-card">
      <app-section-title><h2 class="bq-section-head">Timer</h2></app-section-title>
      <ion-list class="bq-rows">
        <ion-item><ion-label>Language</ion-label></ion-item>
        <ion-item><ion-label>Fields<p class="bq-state">Which fields</p></ion-label></ion-item>
      </ion-list></section></div>`;

    it('leaves the rows of a group of a detail to their own styles', async () => {
      const weight = async (card: string) => {
        const host = await show(card);
        return getComputedStyle(host.querySelector('ion-label')).fontWeight;
      };
      const group = CARD.replace('<section', '<app-detail-group><section');

      expect(await weight(CARD)).toBe('500');
      expect(
        await weight(
          group.replace('</section>', '</section></app-detail-group>'),
        ),
      ).toBe('400');
    });

    it('makes a row 52 high, with its name stronger than what it says below', async () => {
      const host = await show(CARD);
      const [row, second] = host.querySelectorAll('ion-item');
      const name = getComputedStyle(row.querySelector('ion-label'));
      const line = getComputedStyle(second.querySelector('p'));

      expect(
        getComputedStyle(row).getPropertyValue('--min-height').trim(),
      ).toBe('52px');
      expect([name.fontSize, name.fontWeight, name.marginTop]).toEqual([
        '16px',
        '500',
        '12px',
      ]);
      expect([line.fontSize, line.fontWeight, line.marginTop]).toEqual([
        '14px',
        '400',
        '4px',
      ]);
    });

    it('draws a line below each row but the last of the card, whichever component a row comes from', async () => {
      defineList();
      const row = '<ion-item><ion-label>Row</ion-label></ion-item>';
      const host = await show(
        `<div class="bq-page"><ion-accordion-group class="bq-fold"><ion-list class="bq-rows" inset>${row}${row}
        <app-values>${row}${row}</app-values><app-log>${row}</app-log><app-reset>${row}</app-reset></ion-list></ion-accordion-group></div>`,
      );
      await until(() => !!host.querySelector('ion-list.list-inset'));

      expect(
        [...host.querySelectorAll('ion-item')].map((item) =>
          getComputedStyle(item).getPropertyValue('--border-width').trim(),
        ),
      ).toEqual(['0 0 1px', '0 0 1px', '0 0 1px', '0 0 1px', '0 0 1px', '0']);
    });

    it('leaves a switch 12 off its name', async () => {
      const host = await show(
        '<div class="bq-page"><section class="bq-section-card"><ion-list class="bq-rows"><ion-item><ion-toggle justify="space-between">Stay connected</ion-toggle></ion-item></ion-list></section></div>',
      );
      const name = host
        .querySelector('ion-toggle')
        .shadowRoot.querySelector('.label-text-wrapper');
      expect(getComputedStyle(name).marginInlineEnd).toBe('12px');
    });

    it('draws a line below the heading and between two rows, none below the last', async () => {
      const host = await show(CARD);
      const widths = [...host.querySelectorAll('ion-item')].map((item) =>
        getComputedStyle(item).getPropertyValue('--border-width').trim(),
      );

      expect(getComputedStyle(host.querySelector('h2')).borderBottomWidth).toBe(
        '1px',
      );
      expect(widths).toEqual(['0 0 1px', '0']);
    });

    it('draws a line below the last row of its own before rows that components bring along, none at the end', async () => {
      defineList();
      const row = '<ion-item></ion-item>';
      const host = await show(
        `<div class="bq-page"><section class="bq-section-card"><ion-list class="bq-rows" inset>${row}${row}<app-rating-scale>${row}${row}</app-rating-scale><app-device-reset>${row}${row}</app-device-reset></ion-list></section></div>`,
      );
      const widths = [...host.querySelectorAll('ion-item')].map((item) =>
        getComputedStyle(item).getPropertyValue('--border-width').trim(),
      );
      expect(widths).toEqual([...Array<string>(5).fill('0 0 1px'), '0']);
    });

    /** A card as wide as on the smallest phone, in a row of 256 at large text. */
    const card = (rows: string, page = '', lang = 'de') =>
      `<div lang="${lang}" class="bq-page ${page}" style="width: 288px; --bq-section-pad: 12px"><section class="bq-section-card"><ion-list class="bq-rows">${rows}</ion-list></section></div>`;
    const slider = (label: string, value: string) =>
      `<ion-item><ion-range class="in-item" label-placement="stacked" label="${label}"><span slot="end" class="bq-figure">${value}</span></ion-range></ion-item>`;
    const box = (part: Element) => part.getBoundingClientRect();

    afterEach(() => (document.documentElement.style.fontSize = ''));

    it('keeps a slider with a long name and its value within the card of a small phone', async () => {
      defineRange();
      const host = await show(
        card(
          slider('Sprechgeschwindigkeit', '10') +
            slider('Heartbeat-Timer, nur Acaia', '1000<small> ms</small>'),
        ),
      );
      const inside = box(host.querySelector('section'));
      for (const range of host.querySelectorAll('ion-range')) {
        const value = box(range.querySelector('span'));
        expect(value.right).toBeCloseTo(inside.right - 12, 0);
        const words = document.createRange();
        words.selectNodeContents(
          range.shadowRoot.querySelector('.label-text-wrapper'),
        );
        expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(
          value.left,
        );
      }
    });

    it('draws the knob of a slider 26 wide at rest, on the track of a bar', async () => {
      defineRange();
      const host = await show(card(slider('Tonhöhe', '1')));
      const { shadowRoot } = host.querySelector('ion-range');
      const bar = shadowRoot.querySelector('.range-bar');
      expect(box(shadowRoot.querySelector('.range-knob')).width).toBe(26);
      expect(getComputedStyle(bar).backgroundColor).toBe('rgb(230, 216, 199)');
      // Its shadow takes it on to the edges of the words.
      expect(box(bar).left - 13).toBeCloseTo(
        box(host.querySelector('section')).left + 12,
        0,
      );
    });

    /** Where the parts of the one slider in `host` are drawn. */
    const drawn = (host: HTMLElement, card = 'section') => {
      const { shadowRoot } = host.querySelector('ion-range');
      const name = document.createRange();
      name.selectNodeContents(shadowRoot.querySelector('.label-text'));
      const edges = box(host.querySelector(card));
      return {
        name: name.getBoundingClientRect(),
        value: box(host.querySelector('ion-range > span')),
        bar: box(shadowRoot.querySelector('.range-bar')),
        knob: box(shadowRoot.querySelector('.range-knob')),
        // The card without the room at its sides.
        left: edges.left + 12,
        right: edges.right - 12,
      };
    };

    it('sets the value of a slider at the end of its row, also from right to left', async () => {
      defineRange();
      const row = card(slider('Tonhöhe', '0.0–16.0'));
      const ltr = drawn(await show(row));
      expect(ltr.value.right).toBeCloseTo(ltr.right, 0);
      expect(ltr.value.left).toBeGreaterThan(ltr.name.right);

      const rtl = drawn(await show(`<div dir="rtl">${row}</div>`));
      expect(rtl.value.left).toBeCloseTo(rtl.left, 0);
      expect(rtl.value.right).toBeLessThan(rtl.name.left);
    });

    for (const dir of ['ltr', 'rtl'] as const) {
      it(`sets the value of a slider below its name at large text and leaves the bar the whole row, ${dir}`, async () => {
        defineRange();
        document.documentElement.style.fontSize = '200%';
        const row = card(slider('Sprechgeschwindigkeit', '1'), 'bq-large');
        const { name, value, bar, knob, left, right } = drawn(
          await show(`<div dir="${dir}">${row}</div>`),
        );
        expect(value.top).toBeGreaterThanOrEqual(name.bottom);
        expect(value.bottom).toBeLessThanOrEqual(knob.top);
        if (dir === 'ltr') {
          expect(value.left).toBeCloseTo(left, 0);
        } else {
          expect(value.right).toBeCloseTo(right, 0);
        }
        // Its shadow takes it on to the edges of the words.
        expect([bar.left - 13, bar.right + 13]).toEqual([left, right]);
      });
    }

    it('breaks the name of a slider that is wider than its row at large text where no dictionary can hyphenate it', async () => {
      defineRange();
      document.documentElement.style.fontSize = '200%';
      const host = await show(
        card(slider('Sprechgeschwindigkeit', '1'), 'bq-large', 'zxx'),
      );
      const { name, bar, right } = drawn(host);
      expect(name.right).toBeLessThanOrEqual(right);
      expect(bar.right + 13).toBe(right);
    });

    it('draws the arrows of a card in one size, which grows with the text', async () => {
      const rows = card(
        '<ion-item button detail="true"><ion-label>Felder</ion-label></ion-item><ion-item><ion-label>Sprachtest</ion-label><ion-icon slot="end"></ion-icon></ion-item>',
      );
      const sizes = (host: HTMLElement) =>
        [
          host.querySelector('ion-item').shadowRoot.querySelector('ion-icon'),
          host.querySelector('ion-icon'),
        ].map((sign) => getComputedStyle(sign).fontSize);
      expect(sizes(await show(rows))).toEqual(['20px', '20px']);

      document.documentElement.style.fontSize = '200%';
      expect(sizes(await show(rows))).toEqual(['40px', '40px']);
    });

    it('sets the rows folded under a head as those of a section at large text, with the arrow of the head as large as theirs', async () => {
      defineRange();
      document.documentElement.style.fontSize = '200%';
      const host = await show(
        `<div class="bq-page" style="width: 320px"><ion-accordion-group class="bq-fold bq-large" style="--bq-section-pad: 12px"><ion-item><ion-icon class="ion-accordion-toggle-icon"></ion-icon></ion-item><ion-list class="bq-rows">${slider('Heartbeat-Timer, nur Acaia', '1000<small> ms</small>')}</ion-list></ion-accordion-group></div>`,
      );
      const group = box(host.querySelector('ion-accordion-group'));
      const { name, value, bar } = drawn(host, 'ion-accordion-group');
      expect(value.top).toBeGreaterThanOrEqual(name.bottom);
      expect(bar.right + 13).toBeLessThanOrEqual(group.right);
      expect(getComputedStyle(host.querySelector('ion-icon')).fontSize).toBe(
        '40px',
      );
    });

    it('sets a switch beside the first line of its name at large text, in a card only', async () => {
      defineToggle();
      document.documentElement.style.fontSize = '200%';
      const toggle =
        '<ion-toggle class="in-item" justify="space-between" alignment="start"><span class="field-label">Wasser</span><p class="bq-state">Rezepte</p></ion-toggle>';
      const host = await show(
        card(`<ion-item>${toggle}</ion-item>`, 'bq-large') +
          `<div class="bq-large">${toggle}</div>`,
      );
      const [inCard, inForm] = [...host.querySelectorAll('ion-toggle')].map(
        (each) => ({
          name: box(each.querySelector('.field-label')),
          track: each.shadowRoot.querySelector('.toggle-icon'),
        }),
      );
      const middle = ({ top, bottom }: DOMRect) => (top + bottom) / 2;
      expect(
        Math.abs(middle(box(inCard.track)) - middle(inCard.name)),
      ).toBeLessThanOrEqual(1);
      expect(getComputedStyle(inCard.track).position).toBe('absolute');
      expect(getComputedStyle(inForm.track).position).not.toBe('absolute');
    });

    it('sets a stepper that can be switched off beside its name in the column of a tablet, below it on a phone', async () => {
      const row =
        '<div class="bq-stepper-row"><span class="bq-stepper-label">Timer</span><app-stepper class="can-switch-off" style="height: 44px; min-width: 186px"></app-stepper></div>';
      const host = await show(
        `<div style="width: 520px">${row}</div><div style="width: 398px">${row}</div>`,
      );
      const below = [...host.querySelectorAll('.bq-stepper-row')].map(
        (each) =>
          box(each.querySelector('app-stepper')).top >=
          box(each.querySelector('.bq-stepper-label')).bottom,
      );
      expect(below).toEqual([false, true]);
    });

    it('gives the row a search led to an area of its own', async () => {
      const host = await show(
        card(
          '<ion-item class="bq-jump-target"></ion-item><ion-item></ion-item>',
        ),
      );
      const grounds = [...host.querySelectorAll('ion-item')].map((row) =>
        getComputedStyle(row).getPropertyValue('--background').trim(),
      );
      expect(grounds[0]).not.toBe('transparent');
      expect(grounds[1]).toBe('transparent');
    });

    it('sets the arrow beside the name, and gives the hint the whole row at large text', async () => {
      const row =
        '<ion-item button detail="true"><ion-label>Felder<p class="bq-state">Welche Felder eine Brühung erfasst und zeigt</p></ion-label></ion-item>';
      const middleOff = (host: HTMLElement) => {
        const item = host.querySelector('ion-item');
        const words = document.createRange();
        words.selectNodeContents(item.querySelector('ion-label').firstChild);
        const name = words.getBoundingClientRect();
        const arrow = box(item.shadowRoot.querySelector('.item-detail-icon'));
        return Math.abs(
          (arrow.top + arrow.bottom) / 2 - (name.top + name.bottom) / 2,
        );
      };
      expect(middleOff(await show(card(row)))).toBeLessThanOrEqual(1);

      // The state of a device is no explanation: the arrow stands in the middle of both.
      expect(
        middleOff(
          await show(card(row.replace('bq-state', 'bq-state bq-state--value'))),
        ),
      ).toBeGreaterThan(5);

      document.documentElement.style.fontSize = '200%';
      const host = await show(card(row, 'bq-large'));
      expect(middleOff(host)).toBeLessThanOrEqual(1);
      expect(box(host.querySelector('p')).width).toBeCloseTo(
        box(host.querySelector('section')).width - 24,
        0,
      );
    });

    it('shows a chosen colour 44 high at every size of the text', async () => {
      document.documentElement.style.fontSize = '200%';
      const host = await show(card('<input type="color">'));
      expect(box(host.querySelector('input')).height).toBe(44);
    });

    it('leaves the sign out at large text', async () => {
      const host = await show(
        CARD.replace('"bq-page"', '"bq-page bq-large"').replace(
          'Timer',
          '<ion-icon></ion-icon>Timer',
        ),
      );
      expect(getComputedStyle(host.querySelector('ion-icon')).display).toBe(
        'none',
      );
    });
  });

  it('keeps the headings of a group and of a state larger than the names they lead at large text, the others below the title', async () => {
    document.documentElement.style.fontSize = '200%';
    const host = await show(
      ['page-title', 'section', 'group-head', 'state-head', 'form-head', 'body']
        .map((name) => `<b style="font-size: var(--bq-type-${name})"></b>`)
        .join(''),
    );
    const sizes = [...host.querySelectorAll('b')].map(
      (part) => getComputedStyle(part).fontSize,
    );
    document.documentElement.style.fontSize = '';

    expect(sizes).toEqual(['32px', '30px', '40px', '36px', '26px', '32px']);
  });

  describe('beside each other while they fit', () => {
    const SMALLEST = 288;
    /** Left edge, top edge and width of each part, rounded. */
    const places = (host: HTMLElement, parts: string) =>
      [...host.querySelectorAll(parts)].map((part) => {
        const { left, top, width } = part.getBoundingClientRect();
        return { left, top, width: Math.round(width) };
      });
    const answers = (width: number, main = 'Freeze 4 portions') =>
      `<div style="width: ${width}px"><div class="bq-page"><div class="bq-answers"><ion-button class="bq-secondary" fill="outline">Cancel</ion-button><ion-button class="bq-primary" color="accent">${main}</ion-button></div></div></div>`;
    const segment = `<div style="width: ${SMALLEST}px"><ion-segment value="list"><ion-segment-button value="list"><ion-label>Felder</ion-label></ion-segment-button><ion-segment-button value="preview"><ion-label>Vorschau</ion-label></ion-segment-button></ion-segment></div>`;

    afterEach(() => {
      document.documentElement.style.fontSize = '';
      document.documentElement.classList.remove('bq-tablet');
    });

    it('draws the answers of a sheet alike in width, on a tablet, too', async () => {
      document.documentElement.classList.add('bq-tablet');
      const [cancel, freeze] = places(
        await show(answers(472)),
        '.bq-answers ion-button',
      );
      expect(cancel.width).toBe(232);
      expect(freeze.width).toBe(232);
      expect(freeze.top).toBe(cancel.top);
      expect(freeze.left).toBeGreaterThan(cancel.left);
    });

    it('never breaks the words of an answer: it takes the room it needs, else its own line', async () => {
      const long = '4 Portionen einfrieren';
      const wide = await show(answers(358, long));
      const [cancel, freeze] = places(wide, '.bq-answers ion-button');
      expect(freeze.top).toBe(cancel.top);
      expect(freeze.width).toBeGreaterThan(cancel.width);

      const small = await show(answers(SMALLEST, long));
      const [first, second] = places(small, '.bq-answers ion-button');
      expect([first.width, second.width]).toEqual([SMALLEST, SMALLEST]);
      expect(second.top).toBeGreaterThan(first.top);
    });

    it('gives each answer the whole width at large text', async () => {
      document.documentElement.style.fontSize = '200%';
      const [cancel, freeze] = places(
        await show(answers(SMALLEST)),
        '.bq-answers ion-button',
      );
      expect([cancel.width, freeze.width]).toEqual([SMALLEST, SMALLEST]);
      expect(freeze.top).toBeGreaterThan(cancel.top);
    });

    it('stacks the parts of a segment of Ionic at large text', async () => {
      defineSegment();
      defineSegmentButton();
      const [list, preview] = places(await show(segment), 'ion-segment-button');
      expect(preview.top).toBe(list.top);

      document.documentElement.style.fontSize = '200%';
      const [first, second] = places(await show(segment), 'ion-segment-button');
      expect(second.top).toBeGreaterThan(first.top);
      expect(second.left).toBe(first.left);
      expect(first.width).toBeGreaterThan(SMALLEST - 40);
    });

    it('gives the parts of a stacked segment the height of app-segment', async () => {
      defineSegment();
      defineSegmentButton();
      document.documentElement.style.fontSize = '200%';
      const host = await show(segment);
      const heights = [...host.querySelectorAll('ion-segment-button')].map(
        (part) => part.getBoundingClientRect().height,
      );
      // A line of 37.5 with 6 above and below.
      expect(heights).toEqual([49.5, 49.5]);
    });

    it('keeps the name of a stepper within its row at large text', async () => {
      document.documentElement.style.fontSize = '200%';
      const host = await show(
        '<div lang="de" style="width: 262px"><div class="bq-stepper-row"><span class="bq-stepper-label">Standardzielgewichtseinstellung</span></div></div>',
      );
      const label = host.querySelector('.bq-stepper-label');
      expect(places(host, '.bq-stepper-label')[0].width).toBeLessThanOrEqual(
        262,
      );
      expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    });
  });
});
