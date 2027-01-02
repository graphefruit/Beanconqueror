import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Suggest } from '../../../../interfaces/suggestion/iSuggestion';
import { tapField, typeKeys } from '../../select-on-focus/__tests__/tap-field';
import { CellComponent } from '../cell.component';

/** A cell drawn as a box, with the tokens and shared classes of the app, as its measures are what counts. */
@Component({
  imports: [CellComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  // The class of the app (app.scss), which tests do not load.
  styles: '.visually-hidden { position: absolute; }',
  template: `<div
    style="display: flex"
    [dir]="dir()"
    [style.width.px]="width()"
    [style.min-height.px]="minHeight()"
  >
    <app-cell
      [label]="label()"
      [(value)]="value"
      [kind]="kind()"
      [multiline]="multiline()"
      [asValue]="asValue()"
      [rows]="rows()"
      [unit]="unit()"
      [placeholder]="placeholder()"
      [source]="source()"
      [hint]="hint()"
      [error]="error()"
      [fresh]="fresh()"
      [freshSaid]="freshSaid()"
      [readonly]="readonly()"
      [scaleLabel]="scaleLabel()"
      [wide]="wide()"
      [scaleShows]="scaleShows()"
      [taken]="taken()"
      [suggest]="suggest()"
      [format]="format()"
      [enterKeyHint]="enterKeyHint()"
    >
      @if (key()) {
        <button bqEnd type="button" class="key">Read</button>
      }
    </app-cell>
  </div>`,
})
class HostComponent {
  public readonly width = signal(163);
  /** As high as a box beside it makes the row. */
  public readonly minHeight = signal(0);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly label = signal('Weight');
  public readonly value = signal('');
  public readonly kind = signal<'decimal' | 'figure' | 'text'>('decimal');
  public readonly multiline = signal(false);
  public readonly asValue = signal(false);
  public readonly rows = signal(1);
  public readonly unit = signal('g');
  public readonly placeholder = signal('–');
  public readonly source = signal('');
  public readonly hint = signal('');
  public readonly error = signal('');
  public readonly fresh = signal(false);
  public readonly freshSaid = signal('');
  public readonly readonly = signal(false);
  public readonly scaleLabel = signal('');
  public readonly wide = signal(false);
  public readonly scaleShows = signal('');
  public readonly taken = signal<number | undefined>(undefined);
  public readonly suggest = signal<Suggest | undefined>(undefined);
  public readonly format = signal<((typed: string) => string) | null>(null);
  public readonly enterKeyHint = signal<'done' | null>(null);
  public readonly key = signal(false);
}

describe('CellComponent, as it looks', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function find(selector: string): HTMLElement {
    const found = element().querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  }

  function field(): HTMLInputElement {
    return find('.value') as HTMLInputElement;
  }

  /** Where a part lies in the box, from its outer edges. */
  function inBox(selector: string) {
    const box = find('app-cell').getBoundingClientRect();
    const part = find(selector).getBoundingClientRect();
    return {
      top: part.top - box.top,
      bottom: box.bottom - part.bottom,
      left: part.left - box.left,
      right: box.right - part.right,
    };
  }

  function height(): number {
    return find('app-cell').getBoundingClientRect().height;
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function type(text: string): Promise<void> {
    field().value = text;
    field().dispatchEvent(new Event('input', { bubbles: true }));
    await render();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      FROM_SCALE: 'Weight from the scale',
      NAME_MISSING: 'Please enter a name.',
      A11Y: { CELL_VALUE: '{{label}}: {{value}}', CELL_EMPTY: 'empty' },
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
  });

  afterEach(() => element().remove());

  for (const value of ['', '18']) {
    it(`is 56 high with ${value || 'nothing'} in it, its name on top, its value at the lower edge`, async () => {
      host.value.set(value);
      await render();

      expect(height()).toBe(56);
      expect(inBox('.label').top).toBe(6);
      expect(inBox('.value').bottom).toBeCloseTo(5, 0);
    });
  }

  it('grows with a name that wraps, its value stays at the lower edge', async () => {
    host.label.set('Blooming time / preinfusion');
    host.value.set('0:35');
    await render();

    expect(height()).toBeCloseTo(70, 0);
    expect(inBox('.value').bottom).toBeCloseTo(5, 0);
    expect(find('.label').scrollWidth).toBeLessThanOrEqual(
      find('.label').clientWidth,
    );
  });

  it('breaks a long name by its syllables, or only where the name itself says so', async () => {
    const breaks = () => getComputedStyle(find('.label > span')).hyphens;
    host.label.set('Mühlengeschwindigkeit');
    await render();
    expect(breaks()).toBe('auto');

    host.label.set('Mühlen\u00adgeschwindigkeit');
    await render();
    expect(breaks()).toBe('manual');

    host.readonly.set(true);
    await render();
    expect(breaks()).toBe('manual');
  });

  it('shows the focus as a ring around the whole box, in place of its edge', async () => {
    field().focus();
    await render();
    const box = getComputedStyle(find('app-cell'));

    expect(box.outlineStyle).toBe('solid');
    expect(box.outlineWidth).toBe('3px');
    expect(box.outlineOffset).toBe('0px');
    expect(box.borderTopColor).toBe('rgba(0, 0, 0, 0)');
    // No line under the value on top of the ring.
    expect(getComputedStyle(field()).borderBottomWidth).toBe('0px');
  });

  it('sets a number in the digits of values, as wide as it is typed, its unit right after it', async () => {
    /** The number itself, which the field is as wide as. */
    const number = () =>
      parseFloat(getComputedStyle(find('.figure'), '::after').width);
    host.value.set('18');
    await render();
    const widthOf18 = number();
    expect(find('.figure').classList).toContain('bq-figure');
    expect(inBox('.unit').left).toBeGreaterThan(inBox('.value').left);
    expect(inBox('.value').right - inBox('.unit').right).toBeLessThan(40);

    await type('1800');

    expect(number()).toBeCloseTo(2 * widthOf18, 0);
    // 2 for the caret, for which WebKit would else push the number out of
    // the field.
    expect(field().getBoundingClientRect().width).toBeCloseTo(number() + 2, 1);
    expect(inBox('.unit').left - inBox('.value').left).toBeCloseTo(
      number() + 4,
      0,
    );
    expect(height()).toBe(56);
  });

  it('starts at the other side from right to left, the unit still after the number', async () => {
    host.dir.set('rtl');
    host.value.set('18');
    host.scaleLabel.set('FROM_SCALE');
    await render();

    expect(inBox('.unit').right).toBeCloseTo(11, 0);
    expect(inBox('.value').right).toBeGreaterThan(inBox('.unit').right);
    expect(inBox('.scale').left).toBeLessThan(11);
  });

  it('grows with the lines of a text while it is typed', async () => {
    host.kind.set('text');
    host.multiline.set(true);
    await render();
    expect(height()).toBe(56);
    expect(find('.figure').classList).not.toContain('bq-figure');

    await type('Sweet\nlong\nfinish');
    const lines3 = height();
    expect(lines3).toBeCloseTo(6 + 17.55 + 3 * 24.65 + 5, 0);
    expect(field().scrollHeight).toBeLessThanOrEqual(field().clientHeight);

    // A line that is begun has its room before a letter stands in it.
    await type('Sweet\nlong\nfinish\n');
    expect(height() - lines3).toBeCloseTo(24.65, 0);

    const look = getComputedStyle(field());
    expect([look.fontSize, look.fontWeight]).toEqual(['17px', '400']);
  });

  it('has room for three lines of a note before one is written, and grows with the fourth', async () => {
    host.kind.set('text');
    host.multiline.set(true);
    host.rows.set(3);
    await render();
    const empty = height();
    expect(empty).toBeCloseTo(6 + 17.55 + 3 * 24.65 + 5, 0);

    await type('Sweet\nlong\nfinish');
    expect(height()).toBeCloseTo(empty, 0);
    await type('Sweet\nlong\nfinish\nclear');
    expect(height() - empty).toBeCloseTo(24.65, 0);
  });

  it('shows a text with breaks as strong as a value where it is one', async () => {
    host.kind.set('text');
    host.multiline.set(true);
    host.asValue.set(true);
    await render();
    await type('Plum\nhoney');

    expect(field().tagName).toBe('TEXTAREA');
    expect(host.value()).toBe('Plum\nhoney');
    expect(getComputedStyle(field()).fontWeight).toBe('500');
  });

  it('wraps a long name also while it is typed, with no line empty below it', async () => {
    host.kind.set('text');
    host.value.set('Ethiopia Gesha Village Lot 74');
    await render();
    const lines = height();
    expect(lines).toBeCloseTo(6 + 17.55 + 2 * 21.25 + 5, 0);

    field().focus();
    await render();
    expect(height()).toBe(lines);
    expect(field().clientHeight).toBeCloseTo(2 * 21.25, 0);
    expect(field().scrollHeight).toBeLessThanOrEqual(field().clientHeight);
    expect(getComputedStyle(field()).fontWeight).toBe('500');

    await type('Ethiopia Gesha Village Lot 74 Anaerobic Natural');
    expect(height() - lines).toBeGreaterThan(21);
    expect(field().scrollHeight).toBeLessThanOrEqual(field().clientHeight);

    await type('');
    expect(height()).toBe(56);
  });

  it('shows the whole of a long value with suggestions until it is typed in, then the field in its place', async () => {
    host.kind.set('text');
    host.suggest.set(() => ({ own: [], known: [] }));
    host.value.set('Ethiopia Gesha Village Lot 74');
    await render();
    const copy = () => getComputedStyle(find('.figure'), '::after');
    const lines = height();
    expect(lines).toBeGreaterThan(70);
    expect(copy().visibility).toBe('visible');
    expect(getComputedStyle(field()).opacity).toBe('0');

    field().focus();
    expect(copy().visibility).toBe('hidden');
    expect(getComputedStyle(field()).opacity).toBe('1');
    expect(height()).toBe(lines);

    // Empty it shows what belongs in it.
    await type('');
    field().blur();
    expect(getComputedStyle(field()).opacity).toBe('1');
    expect(height()).toBe(56);
  });

  it('keeps a short value right below its name where its neighbour makes the box high, a number at the lower edge', async () => {
    host.kind.set('text');
    host.value.set('Äthiopien');
    await render();
    const gap = inBox('.value').top;

    host.minHeight.set(92);
    await render();
    expect(height()).toBe(92);
    expect(inBox('.value').top).toBeCloseTo(gap, 1);

    host.kind.set('decimal');
    host.value.set('18');
    await render();
    expect(inBox('.value').bottom).toBeCloseTo(5, 0);
  });

  it('says what belongs in an empty field, "–" by default', async () => {
    expect(field().placeholder).toBe('–');

    host.placeholder.set('Add notes');
    await render();
    expect(field().placeholder).toBe('Add notes');
  });

  it('gives a hint that is no error, in place of where the value came from', async () => {
    host.source.set('from the scale');
    host.hint.set('only 9 g left in the bag');
    await render();
    const note = () =>
      document.getElementById(field().getAttribute('aria-describedby'));

    expect(note().textContent.trim()).toBe('only 9 g left in the bag');
    expect(note().querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(note().getBoundingClientRect().height).toBeGreaterThan(0);
    expect(field().getAttribute('aria-invalid')).toBeNull();
    expect(find('app-cell').classList).not.toContain('error');

    host.error.set('NAME_MISSING');
    await render();
    expect(note().textContent.trim()).toBe('Please enter a name.');
    expect(field().getAttribute('aria-invalid')).toBe('true');
  });

  it('says what is wrong below the box, with a sign and a red edge, and moves nothing in it', async () => {
    const accent = 'rgb(158, 45, 69)';
    const value = () => find('.value').getBoundingClientRect();
    const before = value();
    host.error.set('NAME_MISSING');
    await render();
    const box = find('.parts');
    const note = find('.note');

    expect(value()).toEqual(before);
    expect(box.getBoundingClientRect().height).toBe(56);
    expect(getComputedStyle(box).borderTopColor).toBe(accent);
    expect(note.getBoundingClientRect().top).toBeCloseTo(
      box.getBoundingClientRect().bottom + 4,
      0,
    );
    expect(getComputedStyle(note).color).toBe(accent);
    expect(note.querySelector('ion-icon')?.getAttribute('name')).toBe(
      'warning-outline',
    );

    field().focus();
    await render();
    expect(getComputedStyle(box).outlineWidth).toBe('3px');
    expect(getComputedStyle(find('app-cell')).outlineStyle).toBe('none');
  });

  it('marks a value that is new with a line, which moves nothing', async () => {
    host.value.set('800');
    await render();
    const before = inBox('.value');
    expect(getComputedStyle(find('.figure')).backgroundImage).toBe('none');

    host.fresh.set(true);
    await render();
    expect(getComputedStyle(find('.figure')).backgroundImage).not.toBe('none');
    expect(inBox('.value')).toEqual(before);
    expect(height()).toBe(56);
  });

  describe('beside the sign of the scale', () => {
    beforeEach(async () => {
      host.value.set('1234,5');
      host.scaleLabel.set('FROM_SCALE');
      await render();
    });

    it('flashes with each value that comes, also the same again, and not with the one it is drawn with', async () => {
      const figure = find('.figure');
      const comes = async (taken: number) => {
        host.taken.set(taken);
        await render();
      };
      const movement = (event: 'animationstart' | 'animationend') =>
        new Promise((resolve) =>
          figure.addEventListener(event, resolve, { once: true }),
        );
      expect(figure.getAnimations()).toEqual([]);

      for (const taken of [3, 4]) {
        const isThere = movement('animationstart');
        const isOver = movement('animationend');
        await comes(taken);
        await isThere;
        await isOver;
        await render();
        expect(figure.getAnimations()).toEqual([]);
      }

      // Drawn anew, such as in another card.
      host.readonly.set(true);
      await render();
      host.readonly.set(false);
      await render();
      expect(element().querySelector('.taken')).toBeNull();
    });

    it('keeps a value too long for its line and the unit clear of the sign in a row of its own', async () => {
      host.wide.set(true);
      await render();
      const box = find('app-cell').getBoundingClientRect().width;
      // Not while it is typed: then the box holds its width anyway.
      host.value.set('ungefähr dreihundert');
      await render();

      expect(find('app-cell').getBoundingClientRect().width).toBe(box);
      const sign = find('.scale').getBoundingClientRect();
      expect(find('.unit').getBoundingClientRect().right).toBeLessThanOrEqual(
        sign.left,
      );
      // The field shows its start and scrolls to the rest.
      expect(field().getBoundingClientRect().width).toBeGreaterThan(40);
      expect(field().scrollWidth).toBeGreaterThan(field().clientWidth);
    });

    for (const dir of ['ltr', 'rtl'] as const) {
      it(`says for a moment what that shows, and moves nothing (${dir})`, async () => {
        host.dir.set(dir);
        await render();
        const parts = ['.value', '.unit', '.scale', '.label'];
        const before = parts.map(inBox);

        host.scaleShows.set('-84\u00a0g');
        await render();

        const reading = find('.reading');
        expect(reading.textContent).toBe('-84\u00a0g');
        expect(reading.ariaHidden).toBe('true');
        expect(parts.map(inBox)).toEqual(before);
        // Between the number and the sign, over the unit where there is no more room.
        const place = inBox('.reading');
        const [start, end] =
          dir === 'ltr' ? [place.left, place.right] : [place.right, place.left];
        expect(start).toBeGreaterThan(11);
        expect(end).toBeGreaterThan(24);
        expect(getComputedStyle(reading).backgroundColor).toBe(
          getComputedStyle(find('app-cell')).backgroundColor,
        );
      });
    }
  });

  it('says that a value is new, beside a hint, only while it is', async () => {
    host.freshSaid.set('new after the change');
    host.hint.set('only 9 g left in the bag');
    await render();
    const said = () =>
      (field().getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent.trim());
    expect(said()).toEqual(['only 9 g left in the bag']);

    host.fresh.set(true);
    await render();
    expect(said()).toEqual([
      'only 9 g left in the bag',
      'new after the change',
    ]);

    host.readonly.set(true);
    await render();
    expect(
      [...find('[role="group"]').querySelectorAll('.visually-hidden')].map(
        ({ textContent }) => textContent.trim(),
      ),
    ).toEqual(['Weight: empty', 'new after the change']);
  });

  it('names the key that ends its line, where its form wants that', async () => {
    expect(field().getAttribute('enterkeyhint')).toBeNull();

    host.enterKeyHint.set('done');
    await render();
    expect(field().enterKeyHint).toBe('done');

    host.kind.set('text');
    host.multiline.set(true);
    await render();
    expect(find('textarea').enterKeyHint).toBe('done');
  });

  it('keeps the caret between the same digits while its form sets the colons', async () => {
    host.format.set((typed) => {
      const digits = typed.replace(/\D/g, '');
      return digits.replace(/\B(?=(?:\d{2})+$)/, ':');
    });
    host.value.set('2:45');
    await render();
    field().focus();
    field().setSelectionRange(1, 1);

    document.execCommand('delete');
    expect([host.value(), field().selectionStart]).toEqual(['45', 0]);
    typeKeys('3');

    expect([host.value(), field().selectionStart]).toEqual(['3:45', 1]);
  });

  it('takes a number with more in it from the keyboard of words', async () => {
    host.kind.set('figure');
    host.value.set('2.4.7');
    await render();

    expect(field().getAttribute('inputmode')).toBeNull();
    expect(find('.figure').classList).toContain('bq-figure');
  });

  it('takes the weight from the scale with its new sign', async () => {
    host.scaleLabel.set('FROM_SCALE');
    await render();

    expect(find('.scale ion-icon').getAttribute('name')).toBe(
      'beanconqueror-nodo-kitchen-scale',
    );
    expect(find('.scale').getBoundingClientRect().height).toBe(44);
    expect(height()).toBe(56);
  });

  for (const { what, set } of [
    { what: 'alone', set: () => undefined },
    { what: 'higher than others', set: () => host.minHeight.set(90) },
    { what: 'with a line below', set: () => host.source.set('from the scale') },
    { what: 'with what is wrong', set: () => host.error.set('WRONG') },
    { what: 'from right to left', set: () => host.dir.set('rtl') },
  ]) {
    it(`has the sign of the scale in the middle of its height, in ink and off its words, ${what}`, async () => {
      document.body.append(element());
      host.label.set('Gewicht der Bohnen nach der Röstung');
      host.value.set('1234,5');
      host.scaleLabel.set('FROM_SCALE');
      set();
      await render();
      const box = find('.parts').getBoundingClientRect();
      const sign = find('.scale ion-icon').getBoundingClientRect();
      const key = inBox('.scale');
      const words = document.createRange();
      words.selectNodeContents(find('.label > span'));
      const word = words.getBoundingClientRect();

      expect(
        Math.abs((sign.top + sign.bottom) / 2 - (box.top + box.bottom) / 2),
      ).toBeLessThanOrEqual(1);
      expect(sign.left >= word.right || sign.right <= word.left).toBeTrue();
      // The key reaches to the edge of the box.
      expect(host.dir() === 'rtl' ? key.left : key.right).toBeCloseTo(0, 0);
      expect(getComputedStyle(find('.scale')).color).toBe(
        getComputedStyle(find('.value')).color,
      );
      element().remove();
    });
  }

  it('has its number replaced by what is typed after a tap, a text corrected', async () => {
    host.value.set('18,4');
    await render();
    tapField(field(), 2);
    typeKeys('4');
    expect(host.value()).toBe('4');

    field().blur();
    find('.unit').click();
    typeKeys('5');
    expect(host.value()).toBe('5');

    field().blur();
    host.kind.set('text');
    host.value.set('mild');
    await render();
    tapField(field(), 2);
    typeKeys('l');
    expect(host.value()).toBe('milld');
  });

  it('has a place for a key at its end, which name and value leave free', async () => {
    host.label.set('Blooming time / preinfusion');
    host.key.set(true);
    await render();

    expect(inBox('.label').right).toBeGreaterThanOrEqual(
      find('app-cell').getBoundingClientRect().right -
        find('.key').getBoundingClientRect().left,
    );
    // Read after the field.
    expect(
      field().compareDocumentPosition(find('.key')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(find('app-cell').contains(find('.key'))).toBeTrue();
  });

  it('shows a value to read on a tint without an edge, as high as a field', async () => {
    host.readonly.set(true);
    host.source.set('96.5 g taken off');
    host.key.set(true);
    await render();
    const box = getComputedStyle(find('app-cell'));

    expect(box.borderTopColor).toBe('rgba(0, 0, 0, 0)');
    expect(box.backgroundColor).toBe('rgb(247, 240, 231)');
    expect(inBox('.label').top).toBe(6);
    // The group is named with label and value; what else it shows is read, too.
    expect(find('[role="group"]').getAttribute('aria-label')).toBe(
      'Weight: empty',
    );
    expect(find('.note').closest('[aria-hidden="true"]')).toBeNull();
    expect(find('.key').closest('[aria-hidden="true"]')).toBeNull();
  });

  describe('with suggestions', () => {
    /** Types into the field and gives where its box and the list lie. */
    async function open(suggestions: readonly string[]) {
      host.kind.set('text');
      host.suggest.set(() => ({
        own: suggestions.map((value) => ({
          value,
          text: value,
          before: '',
          match: value.slice(0, 1),
          after: value.slice(1),
          alias: '',
          count: 2,
        })),
        known: [],
      }));
      await render();
      await fixture.whenStable();
      field().focus();
      await type('F');
      return {
        box: find('app-cell').getBoundingClientRect(),
        list: find('[role="listbox"]').getBoundingClientRect(),
      };
    }

    it('opens them below the box, as wide as it', async () => {
      const { box, list } = await open(['Filter']);

      // Below the ring of 3 around the box.
      expect(list.top).toBeGreaterThanOrEqual(box.bottom + 3);
      expect(list.top).toBeLessThan(box.bottom + 8);
      expect(list.width).toBeCloseTo(box.width - 2, 0);
    });

    it('opens them above a box low on the screen, and none runs off its top', async () => {
      // The keyboard leaves this much of the screen.
      spyOnProperty(window.visualViewport, 'height').and.returnValue(220);
      host.label.set('Kind of coffee it was in the end');
      element().style.cssText = 'position: fixed; inset: 130px auto auto 0;';
      const { box, list } = await open(
        'Filter,Flat White,Freddo,Frappé,Fredo'.split(','),
      );

      expect(list.bottom).toBeLessThanOrEqual(box.top - 3);
      expect(list.bottom).toBeGreaterThan(box.top - 8);
      expect(list.top).toBeGreaterThanOrEqual(0);
      // What does not fit is reached by scrolling.
      expect(find('[role="listbox"]').scrollHeight).toBeGreaterThan(
        list.height,
      );
    });
  });
});
