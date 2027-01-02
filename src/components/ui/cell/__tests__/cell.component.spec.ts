import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  ISuggestion,
  Suggest,
} from '../../../../interfaces/suggestion/iSuggestion';
import { CellComponent } from '../cell.component';

@Component({
  imports: [CellComponent],
  template: `<app-cell
    label="BEAN_DATA_WEIGHT"
    [(value)]="value"
    [kind]="kind()"
    [multiline]="multiline()"
    [literal]="literal()"
    [terms]="terms()"
    [unit]="unit()"
    [unitSaid]="unitSaid()"
    [labelSaid]="labelSaid()"
    [scaleLabel]="scaleLabel()"
    [scaleDisabled]="scaleDisabled()"
    [source]="source()"
    [describedFrom]="describedFrom()"
    [required]="required()"
    [error]="error()"
    [readonly]="readonly()"
    [beside]="beside()"
    [recognised]="recognised()"
    [suggest]="suggest()"
    [suggestOnFocus]="suggestOnFocus()"
    (suggestionCount)="counts.push($event)"
    [format]="format()"
    (left)="leaves = leaves + 1"
    (scalePressed)="scalePresses = scalePresses + 1"
  />`,
})
class HostComponent {
  public readonly value = signal('');
  public readonly kind = signal<'decimal' | 'text' | 'url'>('decimal');
  public readonly multiline = signal(false);
  public readonly literal = signal(false);
  public readonly terms = signal(false);
  public readonly unit = signal('g');
  public readonly unitSaid = signal('');
  public readonly labelSaid = signal('');
  public readonly scaleLabel = signal('');
  public readonly scaleDisabled = signal(false);
  public readonly source = signal('');
  public readonly describedFrom = signal('');
  public readonly required = signal(false);
  public readonly error = signal('');
  public readonly readonly = signal(false);
  public readonly beside = signal(false);
  public readonly recognised = signal(false);
  public readonly suggest = signal<Suggest | undefined>(undefined);
  public readonly suggestOnFocus = signal(false);
  public readonly counts: number[] = [];
  public readonly format = signal<((typed: string) => string) | null>(null);
  public scalePresses = 0;
  public leaves = 0;
}

describe('CellComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function field(): HTMLInputElement | HTMLTextAreaElement {
    return element().querySelector('input, textarea');
  }

  /** The name of the field, as aria-labelledby gives it. */
  function fieldName(): string {
    return field()
      .getAttribute('aria-labelledby')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.trim())
      .join(' ');
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      BEAN_DATA_WEIGHT: 'Weight',
      BEAN_FORM_SCALE: 'Weight from the scale',
      BEAN_DATA_NAME_REQUIRED: 'Please enter a name.',
      A11Y: {
        CELL_VALUE: '{{label}}: {{value}}',
        CELL_EMPTY: 'empty',
        CELL_RECOGNISED: 'recognised',
      },
      SUGGESTIONS_OWN: 'Yours',
      SUGGESTIONS_KNOWN: 'Known',
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
  });

  afterEach(() => element().remove());

  it('is a field named by its label that shows "–" when empty, without its unit', () => {
    expect(field().tagName).toBe('INPUT');
    expect(field().getAttribute('inputmode')).toBe('decimal');
    expect(field().placeholder).toBe('–');
    expect(fieldName()).toBe('Weight');
    expect(element().querySelector('label')?.getAttribute('for')).toBe(
      field().id,
    );
    expect(element().querySelector('.unit')).toBeNull();
  });

  it('shows the unit once there is a value, and says it in words', async () => {
    host.unitSaid.set('grams');
    host.value.set('250');
    await render();

    expect(field().value).toBe('250');
    expect(element().querySelector('.unit')?.textContent?.trim()).toBe('g');
    expect(fieldName()).toBe('Weight grams');
  });

  it('adds words for screen readers to the name of the field', async () => {
    host.labelSaid.set('in grams');
    await render();

    expect(fieldName()).toBe('Weight in grams');
  });

  it('gives what is typed to the form', async () => {
    field().value = '12,5';
    field().dispatchEvent(new Event('input'));
    await render();

    expect(host.value()).toBe('12,5');
    expect(element().querySelector('.unit')).not.toBeNull();
  });

  it('shows what is typed as the form formats it, also when that is the value before', async () => {
    host.format.set((typed) => typed.replace(/\D/g, ''));
    host.value.set('12');
    await render();
    field().value = '12x';
    field().dispatchEvent(new Event('input'));
    await render();

    expect(field().value).toBe('12');
    expect(host.value()).toBe('12');
  });

  it('says when the field is left', () => {
    field().dispatchEvent(new Event('blur'));

    expect(host.leaves).toBe(1);
  });

  it('marks a required field for the eye and for the screen reader', async () => {
    host.required.set(true);
    await render();

    expect(field().getAttribute('aria-required')).toBe('true');
    const star = element().querySelector('.required');
    expect(star?.textContent).toBe('*');
    expect(star?.getAttribute('aria-hidden')).toBe('true');
  });

  it('says where the value came from, and what is wrong with it instead', async () => {
    host.source.set('from the scale');
    await render();
    const note = () =>
      document.getElementById(field().getAttribute('aria-describedby'));
    expect(note()?.textContent).toBe('from the scale');
    expect(field().getAttribute('aria-invalid')).toBeNull();

    host.error.set('BEAN_DATA_NAME_REQUIRED');
    await render();
    expect(note()?.textContent).toBe('Please enter a name.');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(element().querySelector('app-cell')?.classList).toContain('error');
  });

  it('takes the weight from the scale with a named button', async () => {
    host.scaleLabel.set('BEAN_FORM_SCALE');
    await render();
    const scale = element().querySelector<HTMLButtonElement>('.scale');

    expect(scale.getAttribute('aria-label')).toBe('Weight from the scale');
    expect(scale.querySelector('ion-icon')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    scale.click();
    expect(host.scalePresses).toBe(1);
    expect(document.activeElement).not.toBe(field());
  });

  it('is described by a line outside it, which also tells why the scale gives nothing', async () => {
    host.scaleLabel.set('BEAN_FORM_SCALE');
    host.source.set('from the scale');
    host.describedFrom.set('why');
    await render();
    const described = (selector: string) =>
      element().querySelector(selector).getAttribute('aria-describedby');
    expect(described('input')).toMatch(/^bq-cell-\d+-note why$/);
    expect(described('.scale')).toBeNull();

    host.scaleDisabled.set(true);
    await render();
    expect(described('.scale')).toBe('why');
  });

  it('takes nothing from a scale that has nothing to give, and keeps the focus', async () => {
    host.scaleLabel.set('BEAN_FORM_SCALE');
    await render();
    const scale = element().querySelector<HTMLButtonElement>('.scale');
    expect(scale.hasAttribute('aria-disabled')).toBeFalse();
    scale.focus();

    host.scaleDisabled.set(true);
    await render();
    expect(scale.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(scale);
    scale.click();
    expect(host.scalePresses).toBe(0);
    expect(document.activeElement).toBe(scale);

    host.scaleDisabled.set(false);
    await render();
    scale.click();
    expect(host.scalePresses).toBe(1);
  });

  it('puts the cursor in the field on a tap anywhere in the cell', () => {
    element().querySelector<HTMLElement>('.line').click();

    expect(document.activeElement).toBe(field());
  });

  it('wraps a text over several lines in a field that grows with its lines', async () => {
    host.kind.set('text');
    host.multiline.set(true);
    host.value.set('Sweet,\nlong finish');
    await render();

    expect(field().tagName).toBe('TEXTAREA');
    expect(field().value).toBe('Sweet,\nlong finish');
    expect(fieldName()).toBe('Weight');
  });

  it('leaves such a text to the help of the phone, unless it counts as it is typed', async () => {
    const help = () =>
      ['autocapitalize', 'autocorrect', 'spellcheck'].map((name) =>
        field().getAttribute(name),
      );
    host.kind.set('text');
    host.multiline.set(true);
    await render();
    expect(help()).toEqual([null, null, null]);

    host.literal.set(true);
    await render();

    expect(help()).toEqual(['none', 'off', 'false']);
  });

  it('keeps any other text free of line breaks, a web address with its keyboard', async () => {
    host.kind.set('text');
    host.value.set('Kiambu AA');
    await render();

    expect(field().value).toBe('Kiambu AA');
    expect(field().getAttribute('inputmode')).toBeNull();

    // Pasted with a break in it.
    field().value = 'Kiambu\nAA';
    field().dispatchEvent(new Event('input'));
    await render();
    expect([field().value, host.value()]).toEqual(['Kiambu AA', 'Kiambu AA']);

    host.kind.set('url');
    await render();
    expect(field().getAttribute('inputmode')).toBe('url');
    expect(field().getAttribute('autocapitalize')).toBeNull();

    // What is typed as it is stays on its line.
    host.literal.set(true);
    await render();
    expect(field().tagName).toBe('INPUT');
    expect(
      ['autocapitalize', 'autocorrect', 'spellcheck'].map((name) =>
        field().getAttribute(name),
      ),
    ).toEqual(['none', 'off', 'false']);
  });

  it('begins names and terms with a capital, but lets the phone correct none of them', async () => {
    host.kind.set('text');
    host.terms.set(true);
    await render();

    expect(
      ['autocapitalize', 'autocorrect', 'spellcheck'].map((name) =>
        field().getAttribute(name),
      ),
    ).toEqual(['sentences', 'off', 'false']);
  });

  it('ends a name with Enter, as in every form, and breaks a note', async () => {
    const enter = (init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...init,
      });
      field().focus();
      field().dispatchEvent(event);
      return [event.defaultPrevented, document.activeElement === field()];
    };
    host.kind.set('text');
    await render();
    expect(field().getAttribute('enterkeyhint')).toBe('done');
    // A keyboard that still puts a word together.
    expect(enter({ isComposing: true })).toEqual([false, true]);
    expect(enter()).toEqual([true, false]);

    host.multiline.set(true);
    await render();
    expect(field().getAttribute('enterkeyhint')).toBeNull();
    expect(enter()).toEqual([false, true]);
  });

  it('shows a stored line break as a space and keeps it until the text is typed in', async () => {
    host.kind.set('text');
    host.value.set('Kiambu\nAA');
    await render();

    expect(field().value).toBe('Kiambu AA');
    expect(host.value()).toBe('Kiambu\nAA');

    field().value = 'Kiambu AAA';
    field().dispatchEvent(new Event('input'));
    await render();
    expect(host.value()).toBe('Kiambu AAA');
  });

  it('shows a value to read as a group named with label and value', async () => {
    host.readonly.set(true);
    host.unitSaid.set('grams');
    await render();
    const group = () => element().querySelector('[role="group"]');

    expect(field()).toBeNull();
    expect(element().querySelector('label')).toBeNull();
    expect(group()?.getAttribute('aria-label')).toBe('Weight: empty');
    expect(element().querySelector('.value')?.textContent).toBe('–');

    host.value.set('120');
    await render();
    expect(group()?.getAttribute('aria-label')).toBe('Weight: 120 grams');
    expect(element().querySelector('.value')?.textContent).toBe('120');
    const [hidden, ...shown] = [...group().children];
    expect(hidden.className).toBe('visually-hidden');
    expect(hidden.textContent).toBe('Weight: 120 grams');
    expect(
      shown.every((part) => part.getAttribute('aria-hidden') === 'true'),
    ).toBeTrue();
  });

  it('shows a single value as a row, its label beside the value', async () => {
    host.beside.set(true);
    await render();
    const cell = element().querySelector<HTMLElement>('app-cell');
    const label = element().querySelector('label').getBoundingClientRect();
    const value = field().getBoundingClientRect();

    expect(getComputedStyle(cell).display).toBe('flex');
    expect(value.left).toBeGreaterThanOrEqual(label.right);
    expect(value.top).toBeLessThan(label.bottom);
  });

  it('marks a value an import filled in with a tick, said as "recognised"', async () => {
    host.recognised.set(true);
    await render();

    expect(
      element().querySelector('.label app-recognised-mark'),
    ).not.toBeNull();
    expect(fieldName()).toBe('Weight, recognised');
  });

  /** A field for words with one suggestion, once it is ready for it. */
  async function suggestingField() {
    const option: ISuggestion = {
      value: 'Kenya',
      text: 'Kenya',
      before: '',
      match: 'Ke',
      after: 'nya',
      alias: '',
      count: 2,
    };
    host.kind.set('text');
    host.suggest.set(() => ({ own: [option], known: [] }));
    await render();
    await fixture.whenStable();
    return field();
  }

  it('suggests values while typing in a text and takes the one picked', async () => {
    const text = await suggestingField();
    // A combobox is a line, never a text area (ARIA).
    expect(text.tagName).toBe('INPUT');
    expect(text.getAttribute('role')).toBe('combobox');

    text.focus();
    text.value = 'Ke';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    await render();
    expect(host.counts).toEqual([1]);
    element()
      .querySelector<HTMLElement>('[role="option"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await render();

    expect(host.value()).toBe('Kenya');
    expect(host.counts).toEqual([1, 0]);
  });

  it('suggests them with the focus where asked to, else with the first letter', async () => {
    const text = await suggestingField();
    text.focus();
    await render();
    expect(host.counts).toEqual([]);

    text.blur();
    host.suggestOnFocus.set(true);
    await render();
    text.focus();
    await render();
    expect(host.counts).toEqual([1]);
  });
});
