import {
  DOCUMENT,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import {
  LIVE_REGION,
  LIVE_REGION_CLEAR_AFTER_MS,
} from '../../../../services/a11y/live-region';
import { ScreenReaderState } from '../../../../services/a11y/screen-reader-state.service';
import { movedBrewFields } from '../../../../stores/brews/brew-field-order-rules';
import {
  brewFieldCardCount,
  brewFieldRows,
} from '../../../../stores/brews/brew-field-rows-rules';
import { advance, useFakeClock } from '../../../../test-utils/fake-clock';
import type {
  BrewFieldSheetHost,
  ShownBrewField,
} from '../../brew-field-list/brew-field-list.component';
import { BrewFieldSheetComponent } from '../brew-field-sheet.component';

/** A list of three fields that switches and moves them as the real one. */
function host(
  preparation: Preparation,
  keys = ['grind_size', 'brew_quantity', 'note'],
) {
  const shown = (): ShownBrewField[] =>
    brewFieldRows(preparation, false)
      .filter((row) => keys.includes(row.key))
      .map((row) => ({
        ...row,
        name: row.key === 'brew_quantity' ? 'Wassermenge' : row.key,
        hint: '',
        say: '',
      }));
  const rows = signal(shown());
  const list = {
    rows,
    cardCount: () => brewFieldCardCount(preparation, false),
    toggle: jasmine
      .createSpy('toggle')
      .and.callFake((key: string, section: string, value: boolean) => {
        (preparation as unknown as Record<string, Record<string, boolean>>)[
          section
        ][key] = value;
        rows.set(shown());
        return Promise.resolve();
      }),
    move: jasmine
      .createSpy('move')
      .and.callFake(({ from, to }: { from: number; to: number }) => {
        rows.set(movedBrewFields(rows(), from, to));
        return Promise.resolve();
      }),
  };
  return list satisfies BrewFieldSheetHost;
}

describe('BrewFieldSheetComponent', () => {
  let heard: string[];

  beforeEach(() => {
    heard = [];
    TestBed.configureTestingModule({
      imports: [BrewFieldSheetComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: LIVE_REGION,
          useValue: { announce: (message: string) => heard.push(message) },
        },
        { provide: ScreenReaderState, useValue: { on: signal(false) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(
    list: BrewFieldSheetHost,
    key = 'brew_quantity',
  ): Promise<ComponentFixture<BrewFieldSheetComponent>> {
    const fixture = TestBed.createComponent(BrewFieldSheetComponent);
    fixture.componentRef.setInput('list', list);
    fixture.componentRef.setInput('key', key);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => {
    document
      .querySelectorAll('brew-field-sheet')
      .forEach((sheet) => sheet.remove());
  });

  function texts(fixture: ComponentFixture<unknown>, selector: string) {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(selector),
    ].map((element) => element.textContent?.replace(/\s+/g, ' ').trim());
  }

  it('is named after the field and takes the focus there', async () => {
    const fixture = await render(host(new Preparation()));

    const title = (fixture.nativeElement as HTMLElement).querySelector(
      '#brew-field-sheet-title',
    );
    expect(title?.textContent?.trim()).toBe('Wassermenge');
    expect(title?.getAttribute('role')).toBe('heading');
    expect(document.activeElement).toBe(title);
  });

  // Ionic shows the modal only after its content is rendered; a focus before
  // would go nowhere, and Ionic would put it on the dialog itself.
  it('takes the focus once its modal is shown', async () => {
    const modal = document.createElement('ion-modal');
    document.body.appendChild(modal);
    const fixture = TestBed.createComponent(BrewFieldSheetComponent);
    fixture.componentRef.setInput('list', host(new Preparation()));
    fixture.componentRef.setInput('key', 'brew_quantity');
    modal.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const title = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('#brew-field-sheet-title');
    // Whether a hidden Ionic modal takes a focus is up to the browser.
    const focus = spyOn(title, 'focus');

    expect(focus).not.toHaveBeenCalled();
    modal.dispatchEvent(new CustomEvent('ionModalDidPresent'));
    expect(focus).toHaveBeenCalledTimes(1);
    modal.remove();
  });

  it('offers card and repeat, and presetting only while it is on', async () => {
    const preparation = new Preparation();
    preparation.repeat_coffee_parameters.repeat_coffee_active = true;
    const fixture = await render(host(preparation));

    expect(texts(fixture, 'ion-toggle .label')).toEqual([
      de.PREPARATION_FIELD_IN_FORM,
      de.PREPARATION_FIELD_ON_CARD,
      de.PREPARATION_FIELD_REPEAT,
    ]);
    expect(texts(fixture, '.fixed')).toEqual([]);
    expect(texts(fixture, '.hints p')).toEqual([
      de.BREW_DATA_BREW_QUANTITY_TOOLTIP,
      de.BREW_DATA_BREW_QUANTITY_TOOLTIP_BREW_RATIO,
    ]);
  });

  it('offers a field out of the form only to switch it on, and its settings once it is on', async () => {
    const preparation = new Preparation();
    preparation.manage_parameters.set_last_coffee_brew = true;
    preparation.manage_parameters.brew_quantity = false;
    const list = host(preparation);
    const fixture = await render(list);

    expect(texts(fixture, 'ion-toggle .label')).toEqual([
      de.PREPARATION_FIELD_IN_FORM,
    ]);
    expect(texts(fixture, 'ion-toggle .sub')).toEqual([
      de.PREPARATION_FIELD_IN_FORM_OFF_HINT,
    ]);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLIonToggleElement>('ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    await fixture.whenStable();

    expect(list.toggle).toHaveBeenCalledOnceWith(
      'brew_quantity',
      'manage_parameters',
      true,
    );
    expect(texts(fixture, 'ion-toggle .label')).toEqual([
      de.PREPARATION_FIELD_IN_FORM,
      de.PREPARATION_FIELD_PRESET,
      de.PREPARATION_FIELD_ON_CARD,
    ]);
  });

  it('says that the bean is always in the form, and offers what does work for it', async () => {
    const preparation = new Preparation();
    preparation.manage_parameters.set_last_coffee_brew = true;
    const fixture = await render(host(preparation, ['bean_type']), 'bean_type');

    expect(texts(fixture, '.fixed')).toEqual([
      `${de.PREPARATION_FIELD_IN_FORM} ${de.PREPARATION_FIELDS_ALWAYS} ${de.PREPARATION_FIELD_ALWAYS_HINT}`,
    ]);
    expect(texts(fixture, 'ion-toggle .label')).toEqual([
      de.PREPARATION_FIELD_PRESET,
    ]);
    // "Always" beside switches that still work: says what they are for.
    expect(texts(fixture, '.fixed .sub')).toEqual([
      de.PREPARATION_FIELD_ALWAYS_HINT,
    ]);
  });

  it('says only "always" for the bean while nothing is preset or repeated', async () => {
    const fixture = await render(
      host(new Preparation(), ['bean_type']),
      'bean_type',
    );

    expect(texts(fixture, '.fixed')).toEqual([
      `${de.PREPARATION_FIELD_IN_FORM} ${de.PREPARATION_FIELDS_ALWAYS}`,
    ]);
    expect(texts(fixture, 'ion-toggle')).toEqual([]);
  });

  /** A method with exactly `on` on the card. */
  function withCard(...on: string[]): Preparation {
    const preparation = new Preparation();
    const card = preparation.visible_list_view_parameters as unknown as Record<
      string,
      boolean
    >;
    for (const key of Object.keys(card)) {
      card[key] = on.includes(key);
    }
    // Only a field in the form is on the card.
    Object.assign(preparation.manage_parameters, { tds: true, water: true });
    return preparation;
  }

  it('says how many values are on the card', async () => {
    const fixture = await render(host(withCard('rating', 'brew_time')));

    expect(texts(fixture, 'ion-toggle .sub')).toEqual([
      '2 von 6 auf der Karte',
    ]);
  });

  it('locks the card of a field off on a full card and says why', async () => {
    const fixture = await render(
      host(
        withCard(
          'rating',
          'grind_weight',
          'brew_time',
          'grind_size',
          'tds',
          'water',
        ),
      ),
    );
    const card = (
      fixture.nativeElement as HTMLElement
    ).querySelectorAll<HTMLIonToggleElement>('ion-toggle')[1];

    expect(card.checked).toBeFalse();
    expect(card.disabled).toBeTrue();
    expect(card.textContent).toContain(
      'Die Karte ist voll (6 von 6). Erst ein anderes Feld von der Karte nehmen.',
    );
  });

  it('keeps a field on a card with more than six from before switchable, and says what the card shows', async () => {
    // The defaults have more than six on the card.
    const preparation = new Preparation();
    const count = brewFieldCardCount(preparation, false);
    const fixture = await render(host(preparation));
    const card = (
      fixture.nativeElement as HTMLElement
    ).querySelectorAll<HTMLIonToggleElement>('ion-toggle')[1];

    expect(count).toBeGreaterThan(6);
    expect(card.checked).toBeTrue();
    expect(card.disabled).toBeFalse();
    expect(texts(fixture, 'ion-toggle .sub')).toEqual([
      `${count} auf der Karte, sie zeigt die ersten 6 mit Wert.`,
    ]);
  });

  // Angular drops the line breaks between the spans; without a space
  // TalkBack read "zeigenin" and "Brühungenimmer" as one word each.
  it('keeps the words of a switchable row apart', async () => {
    const preparation = withCard('rating');
    preparation.manage_parameters.set_last_coffee_brew = true;
    const fixture = await render(host(preparation));
    const raw = (selector: string) =>
      [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll(selector),
      ].map((element) => element.textContent?.trim());

    expect(raw('ion-toggle')).toEqual([
      de.PREPARATION_FIELD_IN_FORM,
      `${de.PREPARATION_FIELD_PRESET} ${de.PREPARATION_FIELD_PRESET_HINT}`,
      `${de.PREPARATION_FIELD_ON_CARD} 1 von 6 auf der Karte`,
    ]);
  });

  it('switches through the list and shows the new state', async () => {
    const preparation = new Preparation();
    preparation.manage_parameters.set_last_coffee_brew = true;
    const list = host(preparation);
    const fixture = await render(list);
    const preset = () =>
      (
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLIonToggleElement>('ion-toggle')[1];
    expect(preset().checked).toBeTrue();

    (
      fixture.componentInstance as unknown as {
        toggle(section: string, value: boolean): void;
      }
    ).toggle('default_last_coffee_parameters', false);
    await fixture.whenStable();

    expect(list.toggle).toHaveBeenCalledOnceWith(
      'brew_quantity',
      'default_last_coffee_parameters',
      false,
    );
    expect(preset().checked).toBeFalse();
  });

  it('moves the field, says its new position and follows it', async () => {
    const list = host(new Preparation());
    const fixture = await render(list);
    expect(texts(fixture, '.position')).toEqual(['Position 2 von 3']);
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="group"]',
    );
    expect(group?.getAttribute('aria-label')).toBe('Reihenfolge');
    // The cross of the head closes the sheet; there is no second button.
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        'app-sheet-close-button',
      ),
    ).toBeNull();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('.move-up')
      .click();
    await fixture.whenStable();

    expect(list.move).toHaveBeenCalledOnceWith({ from: 1, to: 0 });
    expect(heard).toEqual(['Wassermenge: Position 1 von 3']);
    expect(texts(fixture, '.position')).toEqual(['Position 1 von 3']);
    expect(texts(fixture, 'ion-button.move-up')).toEqual(['Nach oben']);
  });

  // At the start the focus goes from Up to Down. A position in the name or
  // description of the button or of its group would be read with the focus,
  // beside the announcement.
  it('says the position once where the focus changes buttons at the start', async () => {
    const fixture = await render(host(new Preparation()));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('.move-up')
      .click();
    await fixture.whenStable();

    const down = (fixture.nativeElement as HTMLElement).querySelector(
      '.move-down',
    );
    // The names and descriptions of the focused button and all around it.
    const said: string[] = [];
    for (
      let element: Element | null = document.activeElement;
      element;
      element =
        element.parentElement ??
        ((element.getRootNode() as ShadowRoot).host || null)
    ) {
      const at = element;
      said.push(
        at.getAttribute('aria-label') ?? '',
        ...['aria-labelledby', 'aria-describedby'].flatMap((attribute) =>
          (at.getAttribute(attribute) ?? '')
            .split(' ')
            .filter(Boolean)
            .map((id) => document.getElementById(id)?.textContent ?? ''),
        ),
      );
    }

    expect(down?.contains(document.activeElement)).toBeTrue();
    expect(heard).toEqual(['Wassermenge: Position 1 von 3']);
    expect(said.filter((text) => text.includes('Position'))).toEqual([]);
  });
});

// With the app's own live region. In the pre-test an observer of the region
// logged the position two or three times per move; it was not heard whether
// a screen reader spoke it more than once. This counts what is written.
describe('BrewFieldSheetComponent with the live region of the app', () => {
  useFakeClock();

  let fixture: ComponentFixture<BrewFieldSheetComponent>;
  let written: string[];
  let observer: MutationObserver;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [BrewFieldSheetComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ScreenReaderState, useValue: { on: signal(false) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    TestBed.inject(LIVE_REGION);
    const region = TestBed.inject(DOCUMENT).querySelector(
      '.cdk-live-announcer-element',
    );
    written = [];
    // Every text that appears in the region, as a screen reader takes it.
    observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.textContent) {
            written.push(node.textContent);
          }
        }
      }
    });
    observer.observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    fixture = TestBed.createComponent(BrewFieldSheetComponent);
    fixture.componentRef.setInput('list', host(new Preparation()));
    fixture.componentRef.setInput('key', 'brew_quantity');
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => {
    observer.disconnect();
    (fixture.nativeElement as HTMLElement).remove();
  });

  async function press(selector: '.move-up' | '.move-down'): Promise<void> {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>(selector)
      .click();
    await fixture.whenStable();
  }

  it('writes the new position once per step', async () => {
    await press('.move-down');
    await advance(1000);
    await press('.move-up');
    await advance(1000);
    // To the start: Up is off, and the focus goes to Down.
    await press('.move-up');
    // Until the region is empty again: a text left there is not new.
    await advance(1000 + LIVE_REGION_CLEAR_AFTER_MS);

    expect(written).toEqual([
      'Wassermenge: Position 3 von 3',
      'Wassermenge: Position 2 von 3',
      'Wassermenge: Position 1 von 3',
    ]);
  });
});
