import { Component, signal, ViewEncapsulation } from '@angular/core';

import {
  tapField,
  typeKeys,
} from '../../../../../components/ui/select-on-focus/__tests__/tap-field';
import type { Suggest } from '../../../../../interfaces/suggestion/iSuggestion';
import type { FieldView } from '../../../../../stores/brews/field-view';
import { suggestedTexts } from '../../../../../stores/core/text-suggestions';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { useSilentMoves } from '../../../../../test-utils/silent-moves';
import { typeText } from '../../../../../test-utils/type-into';
import type { Told } from '../../told';
import { FieldCellComponent } from '../field-cell.component';
import {
  BEANS_IN,
  BREW_TIME,
  COFFEE_TYPE,
  GRIND,
  missing,
  NOTE,
  RATIO,
  SPEED,
} from './example-fields';

@Component({
  imports: [FieldCellComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-field-cell
      [view]="view()"
      [suggest]="suggest()"
      (told)="told.push($event)"
    >
      @if (hasKey()) {
        <button bqEnd type="button" class="key">Read</button>
      }
    </app-field-cell>
  </div>`,
})
class HostComponent {
  public readonly width = signal(163);
  public readonly view = signal<FieldView>(SPEED);
  public readonly hasKey = signal(false);
  public readonly suggest = signal<Suggest | undefined>(undefined);
  public readonly told: Told[] = [];
}

describe('FieldCellComponent', () => {
  let page: DrawnPart<HostComponent>;

  useSilentMoves();

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const field = () =>
    page.find<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  const group = () => page.find('[role="group"]').getAttribute('aria-label');
  const described = () =>
    (field().getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent.trim())
      .filter(Boolean);

  async function show(view: FieldView): Promise<void> {
    page.host.view.set(view);
    await page.drawn();
  }

  /** Types in place of what stands there, key by key. */
  async function type(text: string): Promise<void> {
    tapField(field() as HTMLInputElement, 0);
    for (const key of text) {
      typeKeys(key);
      await page.drawn();
    }
  }

  function press(key: string, isComposing = false): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      isComposing,
      bubbles: true,
      cancelable: true,
    });
    field().dispatchEvent(event);
    return event;
  }

  it('has words at its lower edge, too, in line with the numbers beside it', async () => {
    const box = () => page.find('app-cell');
    const below = () => page.place(box()).bottom - page.place(field()).bottom;
    await show(COFFEE_TYPE);
    const gap = below();

    box().style.minHeight = '92px';

    expect(page.place(box()).bottom - page.place(box()).top).toBe(92);
    expect(below()).toBeCloseTo(gap, 1);
  });

  describe('a number', () => {
    it('stands in a box with its name and its unit, and a dash where there is none', async () => {
      expect(field().value).toBe('900');
      expect(page.find('.unit').textContent).toBe('U/min');
      expect(page.find('label').textContent).toBe(
        'Mühlen\u00adgeschwindigkeit',
      );
      expect(getComputedStyle(page.find('app-cell')).borderTopStyle).toBe(
        'solid',
      );

      await show(missing(SPEED));

      expect(field().value).toBe('');
      expect(field().placeholder).toBe('–');
      expect(page.all('.unit')).toEqual([]);
    });

    it('is told as its field is left, never one key of it', async () => {
      await type('850');
      expect(page.host.told).toEqual([]);

      field().blur();

      expect(page.host.told).toEqual([
        { do: 'enter', field: 'mill_speed', text: '850' },
      ]);
    });

    it('is told once, and not where it is the same again', async () => {
      await type('900');
      field().blur();
      expect(page.host.told).toEqual([]);

      await type('850');
      field().blur();
      await show({ ...SPEED, text: '850' });
      field().focus();
      field().blur();

      expect(page.host.told.length).toBe(1);
    });

    it('shows how the brew writes it once it was left, also where that is what stood there before', async () => {
      await show(BEANS_IN);
      await type('18,50');
      field().blur();
      await page.drawn();
      expect(field().value).toBe('18,5');

      // Typed and left before anything was drawn.
      typeText(field(), 'abc');
      await page.drawn();

      expect(field().value).toBe('18,5');
      expect(page.host.told.at(-1)).toEqual({
        do: 'enter',
        field: 'bean_weight_in',
        text: 'abc',
      });
    });

    it('can be nothing', () => {
      tapField(field() as HTMLInputElement, 0);
      document.execCommand('delete');
      field().blur();

      expect(page.host.told).toEqual([
        { do: 'enter', field: 'mill_speed', text: '' },
      ]);
    });

    it('stays as it is typed when something else of the brew changes meanwhile', async () => {
      await type('85');

      await show({ ...SPEED, text: '800', fresh: true });
      expect(field().value).toBe('85');

      field().blur();
      expect(page.host.told).toEqual([
        { do: 'enter', field: 'mill_speed', text: '85' },
      ]);
    });

    it('is taken from the scale where that helps now', async () => {
      await show(BEANS_IN);
      expect(page.all('button')).toEqual([]);

      await show({ ...BEANS_IN, tools: ['scale'] });
      const key = page.find('button');
      expect(key.ariaLabel).toBe('Bohnenmenge von der Waage übernehmen');
      key.click();

      expect(page.host.told).toEqual([
        { do: 'take', field: 'bean_weight_in', from: 'scale' },
      ]);
    });

    it('shows what has come of that: a value that flashes, or what the scale does', async () => {
      const weighed: FieldView = { ...BEANS_IN, tools: ['scale'] };
      await show(weighed);
      expect(page.all('.taken, .reading')).toEqual([]);

      await show({ ...weighed, scaleShows: '0\u00a0g' });
      expect(page.find('.scale .reading').textContent).toBe('0\u00a0g');

      await show({ ...weighed, text: '17,6', taken: 1 });
      expect(page.all('.reading')).toEqual([]);
      expect(page.find('.figure').classList).toContain('taken');
    });

    it('says besides what to look at, and that it is new since the last choice', async () => {
      await show({ ...BEANS_IN, note: 'aus der Packung' });
      expect(described()).toEqual(['aus der Packung']);

      await show({
        ...BEANS_IN,
        hint: 'nur noch 9 g in der Packung',
        fresh: true,
      });

      expect(described()).toEqual([
        'nur noch 9 g in der Packung',
        'neu nach dem Wechsel',
      ]);
      expect(page.find('app-cell').classList).toContain('fresh');
    });
  });

  describe('a text', () => {
    const options = () =>
      page.all('[role="option"]').map((option) => option.textContent.trim());

    it('is offered what its place suggests from the first touch on, and tells what is taken', async () => {
      await show(COFFEE_TYPE);
      field().focus();
      await page.drawn();
      expect(options()).toEqual([]);
      field().blur();

      page.host.suggest.set((typed, limit) =>
        suggestedTexts(['Lungo', 'Ristretto', 'Allongé'], typed, limit),
      );
      await page.drawn();
      field().focus();
      await page.drawn();
      expect(options()).toEqual(['Lungo', 'Allongé']);

      page.find('[role="option"]').click();
      await page.drawn();
      field().blur();
      expect(page.host.told).toEqual([
        { do: 'enter', field: 'coffee_type', text: 'Lungo' },
      ]);
    });

    it('asks for a profile in the words of one, and has its capitals', async () => {
      await show({ ...COFFEE_TYPE, key: 'pressure_profile', text: '' });

      expect(field().placeholder).toBe('Druck, Fluss, Gießmethode');
      expect(field().autocapitalize).toBe('sentences');
      expect(field().getAttribute('autocorrect')).toBe('off');
    });
  });

  describe('the keyboard', () => {
    it('is the one that the field is typed on, and has a key that ends it', async () => {
      const keyboards: string[] = [];
      for (const view of [
        SPEED,
        BREW_TIME,
        { ...BREW_TIME, keyboard: 'decimal' } as const,
        GRIND,
        { ...GRIND, keyboard: 'decimal' } as const,
        COFFEE_TYPE,
      ]) {
        await show(view);
        keyboards.push(field().inputMode);
        expect(field().enterKeyHint).toBe('done');
      }

      expect(keyboards).toEqual([
        'decimal',
        'numeric',
        'decimal',
        '',
        'decimal',
        '',
      ]);
    });

    it('corrects nothing but a note', async () => {
      const help = () =>
        ['autocapitalize', 'autocorrect', 'spellcheck'].map((name) =>
          field().getAttribute(name),
        );
      for (const view of [
        GRIND,
        { ...GRIND, text: 'etwas unter 4' },
        COFFEE_TYPE,
      ]) {
        await show(view);
        expect(help())
          .withContext(`${view.key} ${view.text}`)
          .toEqual(['none', 'off', 'false']);
      }

      await show(NOTE);
      expect(help()).toEqual([null, null, null]);
    });

    it('leaves the field with Enter, unless that ends a word of another script or takes a suggestion', async () => {
      await type('850');

      press('Enter', true);
      expect(document.activeElement).toBe(field());

      field().addEventListener('keydown', (event) => event.preventDefault(), {
        once: true,
      });
      press('Enter');
      expect(document.activeElement).toBe(field());

      press('Enter');
      expect(document.activeElement).not.toBe(field());
      expect(page.host.told.length).toBe(1);
    });

    it('leaves a grind size with Enter as well that is a sentence of some lines', async () => {
      await show({ ...GRIND, text: 'etwas unter 4', unit: undefined });
      expect(field().enterKeyHint).toBe('done');
      field().focus();

      press('Enter');

      expect(document.activeElement).not.toBe(field());
    });

    it('begins a new line of a note with Enter', async () => {
      await show(NOTE);
      expect(field().enterKeyHint).toBe('');
      field().focus();

      expect(press('Enter').defaultPrevented).toBeFalse();
      expect(document.activeElement).toBe(field());
    });
  });

  describe('a time', () => {
    beforeEach(() => show(BREW_TIME));

    it('gets its colons as it is typed in digits', async () => {
      await type('245');

      expect(field().value).toBe('2:45');
      field().blur();
      expect(page.host.told).toEqual([
        { do: 'enter', field: 'brew_time', text: '2:45' },
      ]);
    });

    it('keeps those that stand there, also of a time that was typed before', async () => {
      const last = async () => {
        field().focus();
        await page.drawn();
        const { length } = field().value;
        field().setSelectionRange(length, length);
        document.execCommand('delete');
        return field().value;
      };
      expect(await last()).toBe('0:2');
      field().blur();

      await type('245');
      field().blur();
      await show({ ...BREW_TIME, text: '2:45' });

      expect(await last()).toBe('2:4');
    });

    it('gets them anew the next time, whatever was typed before', async () => {
      await type('2:4');
      field().blur();
      await show({ ...BREW_TIME, text: '2:04' });

      await type('130');

      expect(field().value).toBe('1:30');
    });
  });

  describe('words', () => {
    it('are a note that grows with its lines, and says what belongs there', async () => {
      await page.resize(358);
      await show(NOTE);
      expect(field().localName).toBe('textarea');
      expect(field().placeholder).toBe('Füge Notizen zu dieser Brühung hinzu');
      const height = () => page.find('app-cell').getBoundingClientRect().height;
      const empty = height();

      field().value = 'Süß\nund rund\nmit langem Nachgeschmack';
      field().dispatchEvent(new Event('input', { bubbles: true }));
      await page.drawn();

      expect(height()).toBeGreaterThan(empty + 35);
    });

    it('are a text in one line, which shares its row where a note has one of its own', async () => {
      const basis = () => getComputedStyle(page.find('app-cell')).flexBasis;
      await show(COFFEE_TYPE);

      expect(field().localName).toBe('input');
      expect(page.find('app-cell').classList).toContain('words');
      expect(basis()).not.toBe('100%');

      await show(NOTE);
      expect(basis()).toBe('100%');
    });

    it('are a grind size that is a sentence, while any other leads in digits', async () => {
      for (const text of ['24', '14,5', '2.4.7', '20 Klicks', '']) {
        await show({ ...GRIND, text });
        expect(page.find('app-cell').classList)
          .withContext(text)
          .not.toContain('words');
        expect(field().placeholder).withContext(text).toBe('–');
      }

      await show({ ...GRIND, text: 'etwas unter 4', unit: undefined });

      expect(field().localName).toBe('textarea');
      // Emptied, it asks for one.
      expect(field().placeholder).toBe('Gib deinen Mahlgrad ein');
    });

    it('stand in the place of a number that never stands still', async () => {
      await show({ ...BREW_TIME, text: 'läuft', state: 'runs' });

      expect(page.all('input, textarea')).toEqual([]);
      expect(page.find('app-cell').classList).toContain('words');
      expect(group()).toBe('Brühzeit: läuft');
    });
  });

  it('is only to read where nobody can type it', async () => {
    await show(RATIO);
    expect(page.all('input')).toEqual([]);
    expect(group()).toBe('Brühverhältnis: 1\u00a0:\u00a02');

    await show(missing(RATIO));
    expect(group()).toBe('Brühverhältnis: leer');

    await show({ ...SPEED, state: 'readonly' });
    expect(group()).toBe(
      'Mühlen\u00adgeschwindigkeit: 900 Umdrehungen pro Minute',
    );
  });

  it('tells what was typed before nobody can type there any more, as where a scale comes into the shot', async () => {
    await type('850');

    await show({
      ...SPEED,
      text: 'läuft',
      unit: undefined,
      unitSaid: undefined,
      state: 'runs',
    });

    expect(page.host.told).toEqual([
      { do: 'enter', field: 'mill_speed', text: '850' },
    ]);
    expect(group()).toBe('Mühlen\u00adgeschwindigkeit: läuft');
  });

  it('has a place for a key at its end, also while it is only to read', async () => {
    page.host.hasKey.set(true);
    await page.drawn();
    const key = page.find('.key');
    expect(page.find('app-cell').contains(key)).toBeTrue();
    expect(key.getBoundingClientRect().height).toBe(44);

    await show({ ...SPEED, state: 'runs' });

    // It is the same key, so it keeps the focus.
    expect(page.find('.key')).toBe(key);
  });

  it('leaves the keys in it to Enter, which presses them', async () => {
    page.host.hasKey.set(true);
    await show({ ...BEANS_IN, tools: ['scale'] });

    for (const key of page.all('button')) {
      key.focus();
      key.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );

      expect(document.activeElement).toBe(key);
    }
  });
});
