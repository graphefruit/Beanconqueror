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
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { writtenBrewOrder } from '../../../../stores/brews/brew-field-order-rules';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { BackupCommands } from '../../../../stores/settings/backup-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewFieldSheetComponent } from '../../brew-field-sheet/brew-field-sheet.component';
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

  it('counts and lists an old method without a style as its type', async () => {
    const old = method();
    old.type = PREPARATION_TYPES.PORTAFILTER;
    const seen = [];
    for (const style of [PREPARATION_STYLE_TYPE.ESPRESSO, undefined]) {
      old.style_type = style;
      const fixture = await render(old);
      const element = fixture.nativeElement as HTMLElement;
      seen.push([
        element.querySelector('.list-head')?.textContent,
        items(fixture).map((row) => row.textContent),
        fixture.componentInstance.rows(),
      ]);
    }
    expect(seen[1]).toEqual(seen[0]);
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
    const head = element.querySelector('.list-head');
    expect(head?.getAttribute('role')).toBe('heading');
    expect(head?.getAttribute('aria-level')).toBe('2');
    expect(head?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `Felder ${inForm} von 25 im Formular`,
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
    expect(element.querySelector('.list-head')?.textContent).toContain(
      'in the form',
    );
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

  it('tells in the row what is preset, on the card and repeated, and in its name', async () => {
    const preparation = method();
    preparation.manage_parameters.set_last_coffee_brew = true;
    preparation.repeat_coffee_parameters.repeat_coffee_active = true;
    const grind = items(await render(preparation))[1];

    expect(grind.querySelector('.hint')?.textContent?.trim()).toBe(
      'vorbelegt · auf der Karte · beim Wiederholen',
    );
    const open = grind.querySelector('button.open');
    expect(open?.getAttribute('aria-label')).toBe(
      'Mahlgrad, vorbelegt, auf der Karte, beim Wiederholen',
    );
    expect(open?.getAttribute('aria-haspopup')).toBe('dialog');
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

    await fixture.componentInstance.toggle(
      'grind_size',
      'manage_parameters',
      false,
    );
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

  it('switches presetting, repeating and the bean age for all fields', async () => {
    const preparation = method();
    const fixture = await render(preparation);
    const list = fixture.componentInstance;

    await list.toggle('set_last_coffee_brew', 'manage_parameters', true);
    await list.toggle('repeat_coffee_active', 'repeat_coffee_parameters', true);
    await list.toggle(
      'bean_age_by_brew_date',
      'visible_list_view_parameters',
      true,
    );

    expect(preparation.manage_parameters.set_last_coffee_brew).toBeTrue();
    expect(
      preparation.repeat_coffee_parameters.repeat_coffee_active,
    ).toBeTrue();
    expect(
      preparation.visible_list_view_parameters.bean_age_by_brew_date,
    ).toBeTrue();
    expect(list.rows()[1].preset).toEqual({ on: true });
  });

  it('greys a field out of the form at its place in the list', async () => {
    const preparation = method();
    preparation.manage_parameters.grind_size = false;
    const rows = items(await render(preparation));

    expect(rows[1].querySelector('.name')?.textContent).toBe(
      de.BREW_DATA_GRIND_SIZE,
    );
    expect(rows[1].classList).toContain('off');
    expect(rows[0].classList).not.toContain('off');
    expect(rows[2].classList).not.toContain('off');
  });

  it('leaves the bean age by brew date to the tab of the card', async () => {
    const fixture = await render(method());
    const all = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        'ion-list.all ion-toggle',
      ),
    ].map((toggle) => toggle.textContent?.trim());

    expect(all).toEqual([
      de.PAGE_SETTINGS_PRESET_LAST_BREW,
      de.CUSTOM_REPEAT_PARAMETERS_DESCRIPTION,
    ]);
  });

  it('leaves out the switch for all to repeat in the template, which repeats whenever a method has no fields', async () => {
    const settings = new Settings();
    settings.repeat_coffee_parameters.repeat_coffee_active = false;
    const fixture = await render(settings);
    const all = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        'ion-list.all ion-toggle',
      ),
    ].map((toggle) => toggle.textContent?.trim());

    expect(all).toEqual([de.PAGE_SETTINGS_PRESET_LAST_BREW]);
    expect(
      fixture.componentInstance.rows().find((row) => row.key === 'grind_size')
        ?.repeat,
    ).toEqual({ on: true });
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
    expect(items(fixture).map((row) => row.id)).toEqual([
      'brew-field-method_of_preparation_tool',
      'brew-field-water',
      'brew-field-vessel',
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
      (item) => item.id === 'brew-field-brew_quantity',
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
    expect(
      items(fixture)
        .slice(0, 1)
        .map((row) => row.id),
    ).toEqual(['brew-field-brew_quantity']);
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
