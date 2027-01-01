import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideIonicAngular } from '@ionic/angular';
import { defineCustomElement as defineInput } from '@ionic/core/components/ion-input.js';
import { defineCustomElement as defineTextarea } from '@ionic/core/components/ion-textarea.js';

/** Fields of Ionic with the styles of the app. */
@Component({
  selector: 'test-host',
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../bq-tokens.scss', '../../app/app.scss', '../_bq-blocks.scss'],
  template: ``,
})
class HostComponent {}

describe('a field of a form in the input of Ionic', () => {
  beforeEach(() => {
    document.documentElement.classList.add('md');
    TestBed.configureTestingModule({
      providers: [provideIonicAngular({ mode: 'md' })],
    });
    defineInput();
    defineTextarea();
  });

  async function show(markup: string): Promise<HTMLElement> {
    const host = TestBed.createComponent(HostComponent)
      .nativeElement as HTMLElement;
    host.style.cssText = 'display: block; width: 326px';
    host.innerHTML = markup;
    const field = host.firstElementChild as HTMLElement;
    for (
      let frame = 0;
      frame < 60 &&
      !(field.matches('.hydrated') && field.querySelector('.native-wrapper'));
      frame++
    ) {
      await new Promise((done) => requestAnimationFrame(done));
    }
    return field;
  }

  function part(field: HTMLElement, selector: string): HTMLElement {
    return field.querySelector<HTMLElement>(selector);
  }

  it('is a box of 56 with its name in it, like the other fields', async () => {
    const field = await show(
      '<ion-input class="bq-field" label="Name" label-placement="stacked" value="Kiambu AA"></ion-input>',
    );
    const box = part(field, '.input-wrapper');
    const { top, bottom, left } = box.getBoundingClientRect();
    const look = getComputedStyle(box);
    const name = part(field, '.label-text');
    const value = part(field, 'input');

    expect(Math.round(box.offsetHeight)).toBe(56);
    expect([look.borderTopWidth, look.borderTopLeftRadius]).toEqual([
      '1px',
      '12px',
    ]);
    expect(look.borderTopColor).toBe('rgb(138, 116, 100)');
    expect(look.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(name.getBoundingClientRect().top - top).toBeCloseTo(6, 0);
    expect(name.getBoundingClientRect().left - left).toBeCloseTo(11, 0);
    expect(getComputedStyle(name).fontSize).toBe('13px');
    expect(bottom - value.getBoundingClientRect().bottom).toBeCloseTo(5, 0);
    expect(getComputedStyle(value).fontSize).toBe('17px');
    expect(getComputedStyle(value).fontWeight).toBe('500');
  });

  it('shows the focus as a ring around the box', async () => {
    const field = await show(
      '<ion-input class="bq-field has-focus" label="Name" label-placement="stacked"></ion-input>',
    );
    field.classList.add('has-focus');
    const look = getComputedStyle(part(field, '.input-wrapper'));

    expect([look.outlineStyle, look.outlineWidth]).toEqual(['solid', '3px']);
    expect(look.borderTopColor).toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(field).outlineStyle).toBe('none');
  });

  it('says what is wrong below the box, whose edge is red', async () => {
    const field = await show(
      '<ion-input class="bq-field ion-touched ion-invalid" label="Name" label-placement="stacked" error-text="Please enter a name." required></ion-input>',
    );
    field.classList.add('ion-touched', 'ion-invalid', 'has-focus');
    const box = part(field, '.input-wrapper');
    const error = part(field, '.error-text');

    // Its name keeps its colour.
    expect(getComputedStyle(part(field, '.label-text')).color).toBe(
      'rgb(74, 56, 44)',
    );
    field.classList.remove('has-focus');
    expect(getComputedStyle(box).borderTopColor).toBe('rgb(158, 45, 69)');
    expect(getComputedStyle(error, '::before').width).toBe('17.5px');
    expect(getComputedStyle(error).color).toBe('rgb(158, 45, 69)');
    expect(error.getBoundingClientRect().top).toBeCloseTo(
      box.getBoundingClientRect().bottom + 4,
      0,
    );
  });

  it('sets a number in the digits of values, and is 44 high beside its name', async () => {
    const field = await show(
      '<ion-input class="bq-field" inputmode="decimal" aria-label="Alkalinity" value="65"></ion-input>',
    );
    const value = getComputedStyle(part(field, 'input'));

    expect(part(field, '.input-wrapper').offsetHeight).toBe(44);
    expect(value.fontFamily).toContain('BQ Digits');
    expect(value.fontSize).toBe('20px');
  });

  it('has its value where a field that opens a choice has it', async () => {
    const middle = (box: HTMLElement, value: HTMLElement) => {
      const { top, height } = value.getBoundingClientRect();
      return top + height / 2 - box.getBoundingClientRect().top;
    };
    const pick = await show(
      '<button class="bq-pick hydrated"><span class="bq-pick-label">Model</span><span class="bq-pick-line native-wrapper"><span class="bq-pick-value">Niche Zero</span></span></button>',
    );
    const place = middle(pick, part(pick, '.bq-pick-value'));
    expect(place).toBeCloseTo(40.4, 0);

    for (const kind of ['ion-input', 'ion-textarea']) {
      const field = await show(
        `<${kind} class="bq-field one-line" label="Name" label-placement="stacked" rows="1" value="Niche"></${kind}>`,
      );
      const at = middle(
        part(field, '.input-wrapper, .textarea-wrapper'),
        part(field, 'input, textarea'),
      );
      expect(Math.abs(at - place))
        .withContext(kind)
        .toBeLessThan(1);
    }
  });

  it('grows with the lines of a note', async () => {
    const field = await show(
      '<ion-textarea class="bq-field" label="Notes" label-placement="stacked" auto-grow="true" rows="1" value="Sweet\nlong\nfinish"></ion-textarea>',
    );
    const text = part(field, 'textarea');
    // Ionic hands the text to the element that sizes the field in a later frame.
    while (!part(field, '.native-wrapper').dataset['replicatedValue']) {
      await new Promise((done) => requestAnimationFrame(done));
    }

    expect(getComputedStyle(text).fontSize).toBe('17px');
    expect(getComputedStyle(text).fontWeight).toBe('400');
    expect(getComputedStyle(text).lineHeight).toBe('24.65px');
    expect(text.scrollHeight).toBeLessThanOrEqual(text.clientHeight + 1);
    expect(
      part(field, '.textarea-wrapper').getBoundingClientRect().bottom -
        text.getBoundingClientRect().bottom,
    ).toBeCloseTo(5, 0);
  });

  it('shows a name of one line as the other values, and all of one that is longer', async () => {
    for (const [name, lines] of [
      ['Kiambu AA', 1],
      ['Ethiopia Gesha Village Lot 74 Anaerobic Natural', 2],
    ] as const) {
      const field = await show(
        `<ion-textarea class="bq-field one-line" label="Name" label-placement="stacked" auto-grow="true" rows="1" value="${name}"></ion-textarea>`,
      );
      const text = part(field, 'textarea');
      while (!part(field, '.native-wrapper').dataset['replicatedValue']) {
        await new Promise((done) => requestAnimationFrame(done));
      }

      expect(getComputedStyle(text).fontSize).toBe('17px');
      expect(getComputedStyle(text).fontWeight).toBe('500');
      expect(text.scrollHeight).toBeLessThanOrEqual(text.clientHeight + 1);
      expect(part(field, '.textarea-wrapper').offsetHeight).toBe(
        lines === 1 ? 56 : Math.round(6 + 17.55 + 2 * 21.25 + 5),
      );
    }
  });
});
