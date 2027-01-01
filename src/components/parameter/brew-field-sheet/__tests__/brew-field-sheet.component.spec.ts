import {
  DOCUMENT,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import {
  LIVE_REGION,
  LIVE_REGION_CLEAR_AFTER_MS,
} from '../../../../services/a11y/live-region';
import { ScreenReaderState } from '../../../../services/a11y/screen-reader-state.service';
import { movedBrewFields } from '../../../../stores/brews/brew-field-order-rules';
import { brewFieldRows } from '../../../../stores/brews/brew-field-rows-rules';
import { takeOver } from '../../../../stores/brews/brew-takeover-rules';
import { advance, useFakeClock } from '../../../../test-utils/fake-clock';
import type {
  BrewFieldSheetHost,
  ShownBrewField,
} from '../../brew-field-list/brew-field-list.component';
import {
  BrewFieldSheetComponent,
  ON_CARD_ROLE,
} from '../brew-field-sheet.component';

/** A list of three fields that switches and moves them as the real one. */
function host(
  preparation: Preparation,
  keys = ['grind_size', 'brew_quantity', 'note'],
  { espresso = false, settings = new Settings() } = {},
) {
  preparation.use_custom_parameters = true;
  const takes = () =>
    takeOver(
      {
        ...preparation,
        style_type: espresso
          ? PREPARATION_STYLE_TYPE.ESPRESSO
          : PREPARATION_STYLE_TYPE.POUR_OVER,
      },
      settings,
    );
  const shown = (): ShownBrewField[] =>
    brewFieldRows(preparation, espresso, takes())
      .filter((row) => keys.includes(row.key))
      .map((row) => ({
        ...row,
        name: row.key === 'brew_quantity' ? 'Wassermenge' : row.key,
        hint: '',
        say: '',
      }));
  const rows = signal(shown());
  const change = (set: object, key: string, on: boolean) => {
    Object.assign(set, { [key]: on });
    rows.set(shown());
    return Promise.resolve();
  };
  const list = {
    rows,
    starts: () => takes().starts,
    switchInForm: jasmine
      .createSpy('switchInForm')
      .and.callFake((key: string, on: boolean) =>
        change(preparation.manage_parameters, key, on),
      ),
    switchTaken: jasmine
      .createSpy('switchTaken')
      .and.callFake((entry: string, key: string, on: boolean) =>
        change(
          entry === 'fresh'
            ? preparation.default_last_coffee_parameters
            : preparation.repeat_coffee_parameters,
          key,
          on,
        ),
      ),
    switchNoteOnCard: jasmine
      .createSpy('switchNoteOnCard')
      .and.callFake((on: boolean) =>
        change(preparation.visible_list_view_parameters, 'note', on),
      ),
    move: jasmine
      .createSpy('move')
      .and.callFake(({ from, to }: { from: number; to: number }) => {
        rows.set(movedBrewFields(rows(), from, to));
        return Promise.resolve();
      }),
  };
  return list satisfies BrewFieldSheetHost;
}

/** With a choice of its own for a new and a repeated brew. */
function choosing(): Preparation {
  const preparation = new Preparation();
  preparation.manage_parameters.set_last_coffee_brew = true;
  preparation.repeat_coffee_parameters.repeat_coffee_active = true;
  preparation.repeat_coffee_parameters.brew_quantity = true;
  return preparation;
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

    const title = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(title?.textContent?.trim()).toBe('Wassermenge');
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
    ).querySelector<HTMLElement>('h1');
    // Whether a hidden Ionic modal takes a focus is up to the browser.
    const focus = spyOn(title, 'focus');

    expect(focus).not.toHaveBeenCalled();
    modal.dispatchEvent(new CustomEvent('ionModalDidPresent'));
    expect(focus).toHaveBeenCalledTimes(1);
    modal.remove();
  });

  /** Each row: its words, and whether it is switched on. */
  const rows = (fixture: ComponentFixture<unknown>) =>
    [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('.rows > *'),
    ].map((row) => {
      const toggle = row.querySelector<HTMLIonToggleElement>('ion-toggle');
      const words = row.textContent?.replace(/\s+/g, ' ').trim();
      return toggle ? `${words}: ${toggle.checked ? 'an' : 'aus'}` : words;
    });
  const tap = async (fixture: ComponentFixture<unknown>, row: string) => {
    const toggle = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLIonToggleElement>(`[data-row=${row}] ion-toggle`);
    toggle.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: !toggle.checked } }),
    );
    await fixture.whenStable();
  };

  it('has the choices of a field as switches, and its view of the card as a way on', async () => {
    const fixture = await render(host(choosing()));

    expect(rows(fixture)).toEqual([
      'Im Formular: an',
      'Neue Brühung: letzten Wert übernehmen: an',
      'Beim Wiederholen übernehmen: an',
      'Auf der Karte Ab Kompakt',
    ]);
    expect(texts(fixture, 'p.hint').slice(0, 2)).toEqual([
      de.BREW_DATA_BREW_QUANTITY_TOOLTIP,
      de.BREW_DATA_BREW_QUANTITY_TOOLTIP_BREW_RATIO,
    ]);
  });

  it('says that a new brew stays empty while prefilling is off', async () => {
    const preparation = choosing();
    preparation.manage_parameters.set_last_coffee_brew = false;
    const fixture = await render(host(preparation));

    expect(rows(fixture)[1]).toBe('Neue Brühung Vorbelegen ist aus. leer');
  });

  it('only shows what the template chooses where that counts', async () => {
    const settings = new Settings();
    settings.manage_parameters.set_last_coffee_brew = true;
    settings.repeat_coffee_parameters.brew_quantity = false;
    const list = host(new Preparation(), undefined, { settings });
    const fixture = await render(list);

    expect(rows(fixture)).toEqual([
      'Im Formular: an',
      'Neue Brühung aus der Vorlage letzter Wert',
      'Beim Wiederholen aus der Vorlage leer',
      'Auf der Karte Ab Kompakt',
    ]);
  });

  it('offers a field out of the form only to switch it on, and keeps its height', async () => {
    const list = host(choosing());
    const fixture = await render(list);
    const body = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-content > div',
    );
    const before = body.getBoundingClientRect().height;

    await tap(fixture, 'form');

    expect(list.switchInForm).toHaveBeenCalledOnceWith('brew_quantity', false);
    expect(rows(fixture)).toEqual([`Im Formular${de.FIELDS_SHEET_OFF}: aus`]);
    expect(body.getBoundingClientRect().height).toBeGreaterThanOrEqual(before);

    await tap(fixture, 'form');
    expect(rows(fixture).length).toBe(4);
  });

  it('has the room from the start for what comes once a field is in the form', async () => {
    const preparation = choosing();
    preparation.manage_parameters.brew_quantity = false;
    const fixture = await render(host(preparation));
    const body = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-content > div',
    );
    const before = body.getBoundingClientRect().height;
    expect(rows(fixture)).toEqual([`Im Formular${de.FIELDS_SHEET_OFF}: aus`]);

    await tap(fixture, 'form');

    expect(rows(fixture).length).toBe(4);
    expect(body.getBoundingClientRect().height).toBeCloseTo(before, 0);

    await tap(fixture, 'form');
    expect(body.getBoundingClientRect().height).toBeCloseTo(before, 0);
  });

  it('neither shows nor reads what a field out of the form does not offer yet', async () => {
    const preparation = choosing();
    preparation.manage_parameters.brew_quantity = false;
    const fixture = await render(host(preparation));

    const kept = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.room app-switch-row, .room button',
    );
    expect(kept.length).toBe(3);
    for (const part of kept) {
      expect(getComputedStyle(part).visibility).toBe('hidden');
    }
  });

  it('says that the bean is always in the form, and offers what does work for it', async () => {
    const fixture = await render(host(choosing(), ['bean_type']), 'bean_type');

    expect(rows(fixture)).toEqual([
      'Im Formular immer',
      'Neue Brühung: letzten Wert übernehmen: an',
      'Beim Wiederholen übernehmen: an',
    ]);
  });

  it('says why an espresso has no water, without anything to choose', async () => {
    const list = host(choosing(), undefined, { espresso: true });
    const fixture = await render(list);

    expect(rows(fixture)).toEqual(['Im Formular nicht bei Espresso']);
  });

  it('has the note on the open card by a switch, as it has no view', async () => {
    const list = host(choosing());
    const fixture = await render(list, 'note');
    expect(rows(fixture)[3]).toBe('Auf der offenen Karte zeigen: aus');

    await tap(fixture, 'note');

    expect(list.switchNoteOnCard).toHaveBeenCalledOnceWith(true);
    expect(rows(fixture)[3]).toBe('Auf der offenen Karte zeigen: an');
  });

  it('switches what a brew takes over through the list and shows the new state', async () => {
    const list = host(choosing());
    const fixture = await render(list);

    await tap(fixture, 'fresh');
    await tap(fixture, 'repeated');

    expect(list.switchTaken.calls.allArgs()).toEqual([
      ['fresh', 'brew_quantity', false],
      ['repeated', 'brew_quantity', false],
    ]);
    expect(rows(fixture).slice(1, 3)).toEqual([
      'Neue Brühung: letzten Wert übernehmen: aus',
      'Beim Wiederholen übernehmen: aus',
    ]);
  });

  it('closes to go on with the value on the card', async () => {
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    Object.assign(modal, { dismiss });
    const fixture = await render(host(choosing()));
    modal.append(fixture.nativeElement);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('[data-row=card]')
      .click();

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, ON_CARD_ROLE);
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
