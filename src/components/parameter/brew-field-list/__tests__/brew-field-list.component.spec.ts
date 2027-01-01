import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIToast } from '../../../../services/uiToast';
import { writtenBrewOrder } from '../../../../stores/brews/brew-field-order-rules';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { BackupCommands } from '../../../../stores/settings/backup-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { CardLevelSheetComponent } from '../../../ui/card-level-sheet/card-level-sheet.component';
import {
  BrewFieldSheetComponent,
  ON_CARD_ROLE,
} from '../../brew-field-sheet/brew-field-sheet.component';
import { BrewFieldListComponent } from '../brew-field-list.component';

describe('BrewFieldListComponent', () => {
  let saveCustomParameters: jasmine.Spy;
  let create: jasmine.Spy;
  let template: Settings;
  let changes: number;

  beforeEach(() => {
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    changes = 0;
    template = new Settings();
    TestBed.configureTestingModule({
      imports: [BrewFieldListComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: PreparationCommands, useValue: { saveCustomParameters } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: BackupCommands,
          useValue: {
            backupBeforeFirstFlatBrewOrder: () => Promise.resolve(true),
          },
        },
        { provide: ModalController, useValue: { create } },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: UIToast, useValue: {} },
        { provide: SettingsStore, useValue: { settings: signal(template) } },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false), split: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  function method(): Preparation {
    const preparation = new Preparation();
    preparation.name = 'V60 02';
    preparation.use_custom_parameters = true;
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    Object.assign(
      preparation.brew_order,
      writtenBrewOrder(['bean_type', 'grind_size', 'brew_quantity']),
    );
    return preparation;
  }

  async function render(
    data: Preparation | Settings,
  ): Promise<ComponentFixture<BrewFieldListComponent>> {
    const fixture = TestBed.createComponent(BrewFieldListComponent);
    fixture.componentRef.setInput('data', data);
    fixture.componentInstance.changed.subscribe(() => changes++);
    await fixture.whenStable();
    return fixture;
  }

  const items = (fixture: ComponentFixture<unknown>) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      'ion-list.toggle-rows ion-item',
    ),
  ];

  const keyOf = (item: HTMLElement) => item.id.split('-').at(-1);

  it('counts and lists an old method without a style as its type', async () => {
    const old = method();
    old.type = PREPARATION_TYPES.PORTAFILTER;
    const seen = [];
    for (const style of [PREPARATION_STYLE_TYPE.ESPRESSO, undefined]) {
      old.style_type = style;
      const fixture = await render(old);
      const element = fixture.nativeElement as HTMLElement;
      seen.push([
        element.querySelector('h2')?.textContent,
        items(fixture).map((row) => row.textContent),
        fixture.componentInstance.rows(),
      ]);
    }
    expect(seen[1]).toEqual(seen[0]);
  });

  it('keeps the room of the hint that a method loses with own fields, so that no row below moves', async () => {
    const preparation = method();
    preparation.use_custom_parameters = false;
    const fixture = await render(preparation);
    const drip = () =>
      items(fixture).find((row) => keyOf(row) === 'coffee_first_drip_time');
    const unseen = () =>
      [...drip().querySelectorAll('.hint .unseen')].map((text) =>
        text.textContent?.trim(),
      );
    const before = drip().querySelector('.hint span')?.textContent?.trim();
    expect(before).toContain(de.FIELDS_DRIP_TEMPLATE);

    preparation.use_custom_parameters = true;
    fixture.componentRef.setInput('version', 1);
    await fixture.whenStable();

    expect(
      drip().querySelector('.hint span:not(.unseen)')?.textContent,
    ).not.toContain(de.FIELDS_DRIP_TEMPLATE);
    expect(unseen()).toContain(before);
  });

  it('lists every field once in the order of the form, named by the head', async () => {
    const fixture = await render(method());
    const element = fixture.nativeElement as HTMLElement;
    const rows = items(fixture);

    expect(rows.length).toBe(25);
    expect(rows.every((row) => row.getAttribute('role') === 'listitem')).toBe(
      true,
    );
    expect(
      rows.slice(0, 3).map((row) => row.querySelector('.name')?.textContent),
    ).toEqual([
      de.BREW_DATA_BEAN_TYPE,
      de.BREW_DATA_GRIND_SIZE,
      de.BREW_DATA_BREW_QUANTITY,
    ]);
    const inForm = Object.entries(new Preparation().manage_parameters).filter(
      ([key, on]) => on && key !== 'set_last_coffee_brew',
    ).length;
    const head = element.querySelector('h2');
    expect(head?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `${de.PREPARATION_FORM_CAPTURE_QUESTION} ${inForm} von 25 im Formular`,
    );
    expect(
      element
        .querySelector('ion-list.toggle-rows')
        ?.getAttribute('aria-labelledby'),
    ).toBe(head?.id);
  });

  it('names the rows and the head anew when the language of the app changes', async () => {
    const fixture = await render(method());
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);

    translate.use('en');
    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(items(fixture)[1].querySelector('.name')?.textContent).toBe(
      en.BREW_DATA_GRIND_SIZE,
    );
    expect(element.querySelector('h2')?.textContent).toContain('in the form');
  });

  it('shows "always" for the bean and a named switch for the others, the handle hidden', async () => {
    const rows = items(await render(method()));
    const [bean, grind] = rows;

    expect(bean.querySelector('.state')?.textContent?.trim()).toBe('immer');
    expect(bean.querySelector('ion-toggle')).toBeNull();
    expect(grind.querySelector('ion-toggle')?.getAttribute('aria-label')).toBe(
      'Mahlgrad im Formular',
    );
    expect(
      grind.querySelector('ion-reorder')?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  /** The hint seen in a row, which keeps the place of the one it shows while switched over. */
  const hint = (row: HTMLElement) =>
    row.querySelector('.hint span:not(.unseen)')?.textContent?.trim();

  it('tells in the row what is set for a field, as exceptions, and in its name', async () => {
    const preparation = method();
    preparation.manage_parameters.set_last_coffee_brew = true;
    preparation.repeat_coffee_parameters.repeat_coffee_active = true;
    preparation.repeat_coffee_parameters.brew_quantity = false;
    preparation.manage_parameters.note = true;
    const rows = items(await render(preparation));
    const open = (row: HTMLElement) => row.querySelector('button.open');

    expect(hint(rows[1])).toBe('vorbelegt · Karte ab Standard');
    expect(hint(rows[2])).toBe(
      'vorbelegt · Karte ab Kompakt · nicht beim Wiederholen',
    );
    expect(open(rows[2])?.getAttribute('aria-label')).toBe(
      'Wassermenge, vorbelegt, Karte ab Kompakt, nicht beim Wiederholen',
    );
    expect(open(rows[2])?.getAttribute('aria-haspopup')).toBe('dialog');
    // Nothing of that applies to the time of day; the bean needs no "in the form".
    const time = rows.find(({ id }) => id.endsWith('set_custom_brew_time'));
    expect(hint(time)).toBe('im Formular');
    expect(rows[0].querySelector('.hint')?.textContent?.trim()).toBe(
      'vorbelegt',
    );
  });

  it('names the view that alone shows a value, and says of the first drip who has it', async () => {
    const settings = new Settings();
    settings.visible_list_view_parameters.coffee_first_drip_time = false;
    const drip = items(await render(settings)).find(({ id }) =>
      id.endsWith('coffee_first_drip_time'),
    );

    expect(hint(drip)).toBe(
      'ohne eigene Felder nur bei Espresso · Karte nur in Ausführlich',
    );
  });

  it('tells what the template takes over for a method whose own switch is off', async () => {
    template.manage_parameters.set_last_coffee_brew = true;
    template.default_last_coffee_parameters.brew_quantity = false;
    const [, grind, water] = items(await render(method()));
    const said = (row: HTMLElement) =>
      row.querySelector('button.open')?.getAttribute('aria-label');

    expect(said(grind)).toContain(', vorbelegt');
    expect(said(water)).not.toContain('vorbelegt');
  });

  it('writes nothing when opened on the card as shipped, with values out of the form', async () => {
    const preparation = method();
    const before = JSON.stringify(preparation);
    await render(preparation);
    expect(saveCustomParameters).not.toHaveBeenCalled();
    expect(changes).toBe(0);
    expect(JSON.stringify(preparation)).toBe(before);
  });

  it('switches a field in the form in the copy, stores it and says so', async () => {
    const preparation = method();
    const fixture = await render(preparation);

    await fixture.componentInstance.switchInForm('grind_size', false);
    await fixture.whenStable();

    expect(preparation.manage_parameters.grind_size).toBeFalse();
    // Only the switch that changed is written.
    expect(saveCustomParameters).toHaveBeenCalledOnceWith(
      preparation.config.uuid,
      { manage_parameters: { grind_size: false } },
    );
    expect(changes).toBe(1);
    expect(
      fixture.componentInstance.rows().find((row) => row.key === 'grind_size')
        ?.inForm,
    ).toBeFalse();
  });

  it('switches what a new and a repeated brew take over, and the note on the card', async () => {
    const preparation = method();
    const list = (await render(preparation)).componentInstance;

    await list.switchTaken('fresh', 'grind_size', false);
    await list.switchTaken('repeated', 'grind_size', false);
    await list.switchNoteOnCard(true);

    expect(preparation.default_last_coffee_parameters.grind_size).toBeFalse();
    expect(preparation.repeat_coffee_parameters.grind_size).toBeFalse();
    expect(preparation.visible_list_view_parameters.note).toBeTrue();
    // Its own choice is not what counts when repeating, and that stays so.
    expect(
      preparation.repeat_coffee_parameters.repeat_coffee_active,
    ).toBeFalse();
  });

  it('tells of the changes made in a sheet once it has closed', async () => {
    let close: () => void = () => undefined;
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () =>
        new Promise((resolve) => (close = () => resolve({ role: 'cancel' }))),
    });
    const fixture = await render(method());
    const list = fixture.componentInstance;
    items(fixture)[1].querySelector<HTMLElement>('button.open').click();
    await new Promise((resolve) => setTimeout(resolve));

    await list.switchInForm('grind_size', false);
    await list.switchInForm('grind_size', true);
    expect(changes).toBe(0);

    close();
    await new Promise((resolve) => setTimeout(resolve));
    expect(changes).toBe(1);
  });

  it('goes on from the sheet of a field to that of its value on the card', async () => {
    create.and.returnValues(
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ role: ON_CARD_ROLE }),
      }),
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({}),
      }),
    );
    const fixture = await render(method());
    items(fixture)[1].querySelector<HTMLElement>('button.open').click();
    await new Promise((resolve) => setTimeout(resolve));

    expect(create).toHaveBeenCalledTimes(2);
    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        component: CardLevelSheetComponent,
        componentProps: jasmine.objectContaining({ key: 'grind_size' }),
      }),
    );
  });

  it('greys a field out of the form at its place in the list, as high as it was', async () => {
    const preparation = method();
    preparation.manage_parameters.grind_size = false;
    const rows = items(await render(preparation));

    expect(rows[1].querySelector('.name')?.textContent).toBe(
      de.BREW_DATA_GRIND_SIZE,
    );
    expect(rows[1].classList).toContain('off');
    expect(rows[0].classList).not.toContain('off');
    expect(rows[2].classList).not.toContain('off');
    expect(hint(rows[1])).toBe('nicht im Formular');
    expect(rows[1].querySelector('.open')?.getAttribute('aria-label')).toBe(
      'Mahlgrad, nicht im Formular',
    );
    // What it says once it is on again has its place already.
    expect(rows[1].querySelector('.hint .unseen')?.textContent?.trim()).toBe(
      'Karte ab Standard',
    );
  });

  const type = async (
    fixture: ComponentFixture<unknown>,
    query: string,
  ): Promise<void> => {
    (fixture.nativeElement as HTMLElement)
      .querySelector('ion-searchbar')
      ?.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: query } }),
      );
    await fixture.whenStable();
  };
  const names = (fixture: ComponentFixture<unknown>) =>
    items(fixture).map((row) => row.querySelector('.name')?.textContent);

  it('finds a field by its name or another word for it, without a handle', async () => {
    const fixture = await render(method());
    const element = fixture.nativeElement as HTMLElement;

    await type(fixture, 'ausrüstung');
    expect(items(fixture).map(keyOf)).toEqual([
      'method_of_preparation_tool',
      'water',
      'vessel',
    ]);
    expect(element.querySelector('ion-reorder')).toBeNull();
    // The count is of all fields, whatever the search shows.
    expect(element.querySelector('.list-count')?.textContent).toContain(
      'von 25',
    );

    await type(fixture, '');
    expect(items(fixture).length).toBe(25);
    expect(element.querySelectorAll('ion-reorder').length).toBe(25);
  });

  it('switches the field found and keeps the search and its hits', async () => {
    const preparation = method();
    const fixture = await render(preparation);
    await type(fixture, 'mahlgr');
    expect(names(fixture)).toEqual([de.BREW_DATA_GRIND_SIZE]);

    items(fixture)[0]
      .querySelector('ion-toggle')
      ?.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
    await fixture.whenStable();

    expect(saveCustomParameters).toHaveBeenCalledOnceWith(
      preparation.config.uuid,
      { manage_parameters: { grind_size: false } },
    );
    expect(names(fixture)).toEqual([de.BREW_DATA_GRIND_SIZE]);
  });

  it('says that no field is found instead of an empty list', async () => {
    const fixture = await render(method());
    await type(fixture, ' xyz ');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('ion-list.toggle-rows')).toBeNull();
    expect(element.querySelector('.none')?.textContent?.trim()).toBe(
      'Kein Feld zu „xyz“ gefunden.',
    );
  });

  it('says why an espresso has no water instead of a switch that cannot move', async () => {
    const espresso = method();
    espresso.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    const row = items(await render(espresso)).find(
      (item) => keyOf(item) === 'brew_quantity',
    );
    expect(row.querySelector('ion-toggle')).toBeNull();
    expect(row.querySelector('.hint')?.textContent?.trim()).toBe(
      'nicht bei Espresso',
    );
    expect(row.querySelector('.open')?.getAttribute('aria-label')).toBe(
      `${de.BREW_DATA_BREW_QUANTITY}, nicht bei Espresso`,
    );
  });

  it('moves a field across the whole list and stores the order', async () => {
    const preparation = method();
    const fixture = await render(preparation);

    await fixture.componentInstance.move({ from: 2, to: 0 });
    await fixture.whenStable();

    // No list shows the target yet, which stays behind the water.
    expect(preparation.brew_order.fields.slice(0, 4)).toEqual([
      'brew_quantity',
      'target_weight',
      'bean_type',
      'grind_size',
    ]);
    expect(items(fixture).slice(0, 1).map(keyOf)).toEqual(['brew_quantity']);
    expect(changes).toBe(1);
  });

  it('keeps the moves still being written when an earlier one is done', async () => {
    const preparation = method();
    const fixture = await render(preparation);
    const list = fixture.componentInstance;
    const saves: (() => void)[] = [];
    saveCustomParameters.and.callFake(
      () => new Promise<boolean>((resolve) => saves.push(() => resolve(true))),
    );
    const first = () =>
      list
        .rows()
        .slice(0, 4)
        .map((row) => row.key);
    const flush = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };

    // "Down" three times on the bean while the first move is written.
    void list.move({ from: 0, to: 1 });
    void list.move({ from: 1, to: 2 });
    void list.move({ from: 2, to: 3 });
    await flush();
    saves.shift()();
    await flush();

    expect(first()).toEqual([
      'grind_size',
      'brew_quantity',
      'grind_weight',
      'bean_type',
    ]);

    // One more, from what is shown; then all are written.
    const last = list.move({ from: 3, to: 4 });
    while (saves.length > 0 || saveCustomParameters.calls.count() < 4) {
      saves.shift()?.();
      await flush();
    }
    await last;
    await flush();

    expect(preparation.brew_order.fields.slice(0, 6)).toEqual([
      'grind_size',
      'brew_quantity',
      'target_weight',
      'grind_weight',
      'brew_temperature',
      'bean_type',
    ]);
    expect(list.rows()[4].key).toBe('bean_type');
  });

  it('opens the sheet of a field with the list, and comes back to its row', async () => {
    const fixture = await render(method());
    document.body.appendChild(fixture.nativeElement);

    items(fixture)[1].querySelector<HTMLElement>('button.open').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: BrewFieldSheetComponent,
        cssClass: 'bq-sheet',
        initialBreakpoint: 1,
        componentProps: {
          list: fixture.componentInstance,
          key: 'grind_size',
        },
      }),
    );
    expect(document.activeElement).toBe(
      items(fixture)[1].querySelector('button.open'),
    );
    (fixture.nativeElement as HTMLElement).remove();
  });
});
