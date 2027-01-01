import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { FieldView } from '../../../../../stores/brews/field-view';
import { suggestedTexts } from '../../../../../stores/core/text-suggestions';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { buttonsIn, tap } from '../../../../../test-utils/tap';
import type { Told } from '../../told';
import { ProfileFieldComponent } from '../profile-field.component';

const LINK = 'https://example.org/9-bar';
const EARLIER = ['Turbo', 'Preinfusion 8 s, dann 9 bar', '4 Aufgüsse je 60 g'];

function profile(changes: Partial<FieldView> = {}): FieldView {
  return {
    key: 'pressure_profile',
    label: 'BREW_DATA_PRESSURE_PROFILE',
    text: 'Preinfusion 8 s, dann 9 bar',
    from: 'own',
    state: 'open',
    fresh: false,
    tools: [],
    ...changes,
  };
}

@Component({
  imports: [ProfileFieldComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-profile-field
      [view]="view()"
      [suggest]="suggest"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  /** What the card of a phone of 390 leaves for its fields. */
  public readonly width = signal(334);
  public readonly view = signal(profile());
  public readonly suggest = (text: string, limit: number) =>
    suggestedTexts(EARLIER, text, limit);
  public readonly told: Told[] = [];
}

describe('ProfileFieldComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const field = () => page.find<HTMLInputElement>('input');
  const options = () =>
    page.all('[role="option"]').map((option) => option.textContent.trim());

  async function type(text: string): Promise<void> {
    field().focus();
    field().value = text;
    field().dispatchEvent(new Event('input', { bubbles: true }));
    await page.drawn();
  }

  it('is a field with its name and the text of the brew', () => {
    expect(page.find('label').textContent.trim()).toBe('Brühprofil');
    expect(field().value).toBe('Preinfusion 8 s, dann 9 bar');
  });

  it('is written with capitals, but nothing of it is corrected', () => {
    expect(field().autocapitalize).toBe('sentences');
    expect(field().getAttribute('autocorrect')).toBe('off');
    expect(field().spellcheck).toBeFalse();
  });

  it('tells the text once it is left, and only another one', async () => {
    await type('Turbo');
    expect(page.host.told).toEqual([]);

    field().blur();
    expect(page.host.told).toEqual([
      { do: 'enter', field: 'pressure_profile', text: 'Turbo' },
    ]);

    page.host.view.set(profile({ text: 'Turbo' }));
    await page.drawn();
    field().focus();
    field().blur();
    expect(page.host.told.length).toBe(1);
  });

  it('tells that it was emptied', async () => {
    await type('');
    field().blur();

    expect(page.host.told).toEqual([
      { do: 'enter', field: 'pressure_profile', text: '' },
    ]);
  });

  it('shows what the brew has got since, as from its machine', async () => {
    page.host.view.set(profile({ text: 'Classic', from: 'measured' }));
    await page.drawn();

    expect(field().value).toBe('Classic');
  });

  it('offers the profiles of earlier brews with the focus, the newest first', async () => {
    field().focus();
    await page.drawn();

    // What stands there already is none.
    expect(options()).toEqual(['Turbo', '4 Aufgüsse je 60 g']);

    await type('tur');
    expect(options()).toEqual(['Turbo']);
  });

  it('takes one of them with a tap', async () => {
    field().focus();
    await page.drawn();
    page.find('[role="option"]').click();
    await page.drawn();

    expect(field().value).toBe('Turbo');
    field().blur();
    expect(page.host.told).toEqual([
      { do: 'enter', field: 'pressure_profile', text: 'Turbo' },
    ]);
  });

  it('ends with the key of the keyboard like any other field, unless that takes a suggestion', async () => {
    const press = async (key: string) => {
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
      await page.drawn();
    };
    expect(field().enterKeyHint).toBe('done');
    await type('tur');

    await press('ArrowDown');
    await press('Enter');
    expect(field().value).toBe('Turbo');
    expect(document.activeElement).toBe(field());

    await press('Enter');
    expect(document.activeElement).not.toBe(field());
    expect(page.host.told).toEqual([
      { do: 'enter', field: 'pressure_profile', text: 'Turbo' },
    ]);
  });

  it('says that its text is new since the last choice', async () => {
    page.host.view.set(profile({ fresh: true }));
    await page.drawn();

    const said = document.getElementById(
      field().getAttribute('aria-describedby') ?? '',
    );
    expect(said?.textContent.trim()).toBe('neu nach dem Wechsel');
  });

  it('has a key to the page where it is an address', async () => {
    expect(buttonsIn(page.find('.page'))).toEqual([]);

    page.host.view.set(profile({ text: LINK, tools: ['link'] }));
    await page.drawn();
    tap(page.find('.page'), 'Seite öffnen');

    expect(page.host.told).toEqual([{ do: 'link' }]);
    const key = page.place('button');
    expect(key.bottom - key.top).toBe(44);
    expect(key.top).toBeGreaterThan(page.place('app-cell').bottom);
  });

  for (const language of ['de', 'en'] as const) {
    it(`says what can stand there while it is empty, on the narrowest phone as well (${language})`, async () => {
      page.host.view.set(profile({ text: '', from: 'empty' }));
      await page.speak(language);
      await page.resize(264);

      const { placeholder, clientWidth } = field();
      const canvas = document.createElement('canvas').getContext('2d');
      const { font } = getComputedStyle(field());
      canvas.font = font;
      expect(placeholder.length).toBeGreaterThan(10);
      expect(canvas.measureText(placeholder).width).toBeLessThan(clientWidth);
    });
  }
});
