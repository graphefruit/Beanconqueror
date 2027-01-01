import {
  Component,
  computed,
  inject,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BrewMenu } from '../../../../app/brew/brew-menu';
import { SettingsEditor } from '../../../../app/settings/settings-editor';
import de from '../../../../assets/i18n/de.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIToast } from '../../../../services/uiToast';
import { BREW_ORDER_FIELDS } from '../../../../stores/brews/brew-field-order-rules';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import {
  applyPatch,
  withPatch,
} from '../../../../stores/settings/settings-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { CardLevelSheetComponent } from '../../../ui/card-level-sheet/card-level-sheet.component';
import {
  brewCardSetsOf,
  brewParametersOf,
  CustomParameters,
  provideSettingsEditor,
} from '../../custom-parameter-editor';
import { BrewCardLevelsComponent } from '../brew-card-levels.component';

function pourOver(): Preparation {
  const preparation = new Preparation();
  preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  return preparation;
}

/** Every field in the form; on the card rating, dose, quantity, time and TDS. */
function withCard<T extends CustomParameters>(data: T): T {
  const form = data.manage_parameters as unknown as Record<string, boolean>;
  for (const key of BREW_ORDER_FIELDS) {
    form[key] = true;
  }
  const card = data.visible_list_view_parameters as unknown as Record<
    string,
    boolean
  >;
  for (const key of Object.keys(card)) {
    card[key] = [
      'rating',
      'grind_weight',
      'brew_quantity',
      'brew_time',
      'tds',
    ].includes(key);
  }
  return data;
}

@Component({
  imports: [BrewCardLevelsComponent],
  providers: [provideSettingsEditor()],
  template: `<app-brew-card-levels
    [data]="data()"
    (changed)="changed = changed + 1"
  />`,
})
class HostComponent {
  private readonly editor = inject(SettingsEditor);
  /** A method; without one the template, as its page shows it. */
  public readonly method = signal<CustomParameters | undefined>(undefined);
  public readonly data = computed(
    () => this.method() ?? brewParametersOf(this.editor.settings()),
  );
  public changed = 0;
}

describe('BrewCardLevelsComponent', () => {
  let change: jasmine.Spy;
  /** What the commands of the settings stored. */
  let patches: object[];
  let saveCardView: jasmine.Spy;
  let saveCustomParameters: jasmine.Spy;
  let showUndoToast: jasmine.Spy;
  let showNoteToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let showConfirm: jasmine.Spy;
  let announce: jasmine.Spy;
  let create: jasmine.Spy;
  let settings: ReturnType<typeof signal<Settings>>;
  let storedMethods: ReturnType<typeof signal<IPreparation[]>>;

  beforeEach(() => {
    settings = signal(withCard(new Settings()));
    storedMethods = signal([]);
    patches = [];
    // As the settings store: a function gets a copy of the stored settings
    // as its draft, and the patch then goes into that draft in place.
    change = jasmine
      .createSpy('change')
      .and.callFake((change: object | ((now: Settings) => object)) => {
        const draft = JSON.parse(JSON.stringify(settings())) as Settings;
        const patch = typeof change === 'function' ? change(draft) : change;
        patches.push(patch);
        applyPatch(draft, patch);
        settings.set(draft);
        return Promise.resolve(true);
      });
    saveCardView = jasmine.createSpy('saveCardView').and.resolveTo(true);
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    showNoteToast = jasmine.createSpy('showNoteToast').and.resolveTo();
    announceUndone = jasmine.createSpy('announceUndone');
    showConfirm = jasmine
      .createSpy('showConfirmWithYesNoTranslation')
      .and.resolveTo('YES');
    announce = jasmine.createSpy('announce');
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { create } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
        {
          provide: PreparationCommands,
          useValue: { saveCardView, saveCustomParameters },
        },
        { provide: PreparationStore, useValue: { entries: storedMethods } },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: signal(new Map()) },
        },
        { provide: BrewMenu, useValue: {} },
        {
          provide: UIAlert,
          useValue: {
            showMessage: () => Promise.resolve(),
            showConfirmWithYesNoTranslation: showConfirm,
          },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UIToast,
          useValue: { showUndoToast, showNoteToast, announceUndone },
        },
        { provide: Announcer, useValue: { announce } },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(false), tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(data?: CustomParameters): Promise<{
    fixture: ComponentFixture<HostComponent>;
    levels: BrewCardLevelsComponent;
    element: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.method.set(data);
    await fixture.whenStable();
    return {
      fixture,
      levels: fixture.debugElement.query(By.directive(BrewCardLevelsComponent))
        .componentInstance as BrewCardLevelsComponent,
      element: fixture.nativeElement as HTMLElement,
    };
  }

  const keys = (levels: BrewCardLevelsComponent, group: string) =>
    levels.views
      .sections()
      .find((section) => section.group === group)
      ?.rows.map((row) => row.key);

  it('lists the values of the card in their views, the bean age as a value of the card only', async () => {
    const { levels, element } = await render();

    // As delivered, compact is the recipe: dose and quantity.
    expect(keys(levels, 'compact')).toEqual(['grind_weight', 'brew_quantity']);
    expect(keys(levels, 'standard')).toEqual(['rating', 'brew_time', 'tds']);
    // As delivered, detailed shows every value of the form.
    expect(keys(levels, 'detailed')).toContain('bean_age_by_brew_date');
    expect(levels.views.names().get('bean_age_by_brew_date')).toEqual({
      name: de.BREW_CARD_BEAN_AGE,
      hint: de.FIELDS_CARD_ONLY,
    });
    expect(levels.views.names().get('grind_weight')?.name).toBe(
      de.BREW_CARD_GRIND_WEIGHT,
    );
    expect(element.querySelector('.derived')?.textContent?.trim()).toBe(
      de.BREW_CARD_LEVELS_DERIVED,
    );
  });

  it('writes nothing when opened on the card as shipped, over its limit and with values out of the form', async () => {
    settings.set(new Settings());
    const method = new Preparation();
    method.use_custom_parameters = true;
    const before = JSON.stringify(method);
    for (const data of [undefined, method]) {
      const { levels } = await render(data);
      expect(levels.views.sections()[1].count).toBeGreaterThan(6);
    }
    expect(change).not.toHaveBeenCalled();
    expect(saveCardView).not.toHaveBeenCalled();
    expect(saveCustomParameters).not.toHaveBeenCalled();
    expect(JSON.stringify(method)).toBe(before);
  });

  it('moves nothing of compact into a standard over its limit and says why', async () => {
    settings.set(new Settings());
    const { levels } = await render();
    const standard = levels.views.sections()[1];
    expect(standard.count).toBeGreaterThan(6);

    await levels.views.moveAll('compact');

    expect(change).not.toHaveBeenCalled();
    expect(showUndoToast).not.toHaveBeenCalled();
    expect(showNoteToast).toHaveBeenCalledOnceWith(
      `„Standard“ ist voll (${standard.count} von 6). Neue Werte erst, wenn weniger als 6 drin sind.`,
      false,
      jasmine.anything(),
    );
  });

  it('moves all of a view one level down in the template, says so with "Undo" and takes it back', async () => {
    const { fixture, levels, element } = await render();
    // The toast stays a while; the page shows the change meanwhile.
    showUndoToast.and.callFake(async () => {
      await fixture.whenStable();
      return true;
    });

    await levels.views.moveAll('standard');

    expect(patches[0]).toEqual({
      visible_list_view_parameters: {
        rating: false,
        brew_time: false,
        tds: false,
      },
    });
    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'CARD_LEVEL_MOVED_OTHER',
      { count: '3', level: de.CARD_LEVEL_DETAILED },
      jasmine.anything(),
    );
    // "Undo": the three values back in standard.
    expect(patches[1]).toEqual(
      jasmine.objectContaining({
        visible_list_view_parameters: {
          rating: true,
          brew_time: true,
          tds: true,
        },
      }),
    );
    expect(announceUndone).toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('brew-card-level-standard');
    expect(element.querySelector('#brew-card-level-standard')).not.toBeNull();
  });

  it('asks before it takes all values of detailed off the card, and keeps them when cancelled', async () => {
    const { levels } = await render();
    showConfirm.and.resolveTo('NO');

    await levels.views.moveAll('detailed');

    expect(showConfirm).toHaveBeenCalledOnceWith(
      'CARD_LEVEL_REMOVE_ALL_QUESTION',
      'CARD_LEVEL_REMOVE_ALL_TITLE',
      'CARD_LEVEL_REMOVE_ALL_YES',
      'CANCEL',
      true,
      { from: de.CARD_LEVEL_DETAILED, to: de.CARD_LEVEL_NONE },
    );
    expect(patches).toEqual([]);
    expect(keys(levels, 'detailed')).toContain('mill');
  });

  it('takes all values of detailed off the card once confirmed', async () => {
    const { fixture, levels } = await render();

    await levels.views.moveAll('detailed');
    await fixture.whenStable();

    expect(keys(levels, 'detailed')).toEqual([]);
    expect(keys(levels, 'none')).toContain('mill');
  });

  it('moves all values off the card into detailed without asking, and takes back only those', async () => {
    const { fixture, levels } = await render();
    await levels.views.moveAll('detailed');
    await fixture.whenStable();
    const off = keys(levels, 'none') ?? [];
    const detailed = keys(levels, 'detailed');
    const inForm = levels.views
      .sections()
      .find((section) => section.group === 'none')
      ?.rows.filter((row) => row.inForm).length;
    showConfirm.calls.reset();
    showUndoToast.and.callFake(async () => {
      await fixture.whenStable();
      expect(document.activeElement?.id).toBe('brew-card-level-detailed');
      // Meanwhile the mill goes off the card again.
      await levels.views.choose('mill', 'none');
      await fixture.whenStable();
      return true;
    });

    await levels.views.moveAll('none');
    await fixture.whenStable();

    expect(showConfirm).not.toHaveBeenCalled();
    expect(showUndoToast).toHaveBeenCalledWith(
      'CARD_LEVEL_MOVED_OTHER',
      { count: String(inForm), level: de.CARD_LEVEL_DETAILED },
      jasmine.anything(),
    );
    expect(keys(levels, 'detailed')).toEqual(detailed);
    expect(keys(levels, 'none')).toEqual(jasmine.arrayWithExactContents(off));
    expect(document.activeElement?.id).toBe('brew-card-level-none');
  });

  it('does not ask before moving the values of standard one level down', async () => {
    const { levels } = await render();

    await levels.views.moveAll('standard');

    expect(showConfirm).not.toHaveBeenCalled();
  });

  it('takes back only the values it moved, keeping a change made while its toast shows', async () => {
    const { fixture, levels } = await render();
    showUndoToast.and.callFake(async () => {
      await fixture.whenStable();
      // Meanwhile the mill goes off the card.
      await levels.views.choose('mill', 'none');
      await fixture.whenStable();
      return true;
    });

    await levels.views.moveAll('standard');
    await fixture.whenStable();

    expect(keys(levels, 'standard')).toEqual(['rating', 'brew_time', 'tds']);
    expect(keys(levels, 'none')).toContain('mill');
  });

  it('does not write a change that could not be stored with the next one', async () => {
    const { fixture, levels } = await render();
    change.and.callFake((made: (now: Settings) => object) => {
      patches.push(made(settings()));
      // The first is not stored; the next ones are.
      if (patches.length === 1) {
        return Promise.resolve(false);
      }
      settings.set(withPatch(settings(), patches.at(-1)) as Settings);
      return Promise.resolve(true);
    });

    void levels.views.choose('grind_weight', 'standard');
    await levels.views.choose('brew_quantity', 'standard');
    await fixture.whenStable();

    expect(patches[1]).toEqual({
      card_view: { compact: ['grind_weight'] },
    });
  });

  it('counts a change of the template that comes to nothing when stored as not stored: no announcement', async () => {
    const { fixture, levels } = await render();
    // Stored meanwhile elsewhere: the quantity is in standard already.
    const stored = withPatch(settings(), {
      card_view: { compact: ['grind_weight'] },
    }) as Settings;
    change.and.callFake((made: (now: Settings) => object) => {
      patches.push(made(stored));
      return Promise.resolve(true);
    });

    await levels.views.choose('brew_quantity', 'standard');
    await fixture.whenStable();

    expect(patches).toEqual([{}]);
    expect(announce).not.toHaveBeenCalled();
    expect(fixture.componentInstance.changed).toBe(0);
  });

  it('counts the values a change before it moved into the view, when "All one level down" is written', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = true;
    preparation.config.uuid = 'v60';
    const { fixture, levels } = await render(preparation);
    let release: (stored: boolean) => void = () => undefined;
    saveCardView.and.returnValues(
      new Promise<boolean>((resolve) => (release = resolve)),
      Promise.resolve(true),
    );

    const first = levels.views.choose('mill', 'standard');
    const lowered = levels.views.moveAll('standard');
    release(true);
    await Promise.all([first, lowered]);
    await fixture.whenStable();

    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'CARD_LEVEL_MOVED_OTHER',
      { count: '4', level: de.CARD_LEVEL_DETAILED },
      jasmine.anything(),
    );
    expect(keys(levels, 'standard')).toEqual([]);
  });

  it('keeps stored values the card does not know and reads a method without views, as older versions store it', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = true;
    preparation.config.uuid = 'v60';
    delete preparation.card_view;
    const { levels } = await render(preparation);
    expect(keys(levels, 'compact')).toEqual(['grind_weight', 'brew_quantity']);

    preparation.card_view = {
      order: ['zz_newer' as never, 'brew_time', 'grind_weight'],
    };
    const { levels: older } = await render(preparation);
    await older.views.move('brew_time', 1);

    expect(
      saveCardView.calls.mostRecent().args[1].card_view.order.slice(0, 3),
    ).toEqual(['zz_newer', 'rating', 'grind_weight']);
  });

  it('puts a value into another view from its sheet and says where', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = true;
    preparation.config.uuid = 'v60';
    const { levels, fixture } = await render(preparation);

    // Compact is full with dose and quantity.
    expect(levels.views.allowed('rating', 'compact')).toBeFalse();
    await levels.views.choose('brew_quantity', 'standard');
    await fixture.whenStable();

    expect(saveCardView).toHaveBeenCalledOnceWith('v60', {
      card_view: { compact: ['grind_weight'] },
    });
    expect(announce).toHaveBeenCalledOnceWith(
      `${de.BREW_DATA_BREW_QUANTITY}: ${de.CARD_LEVEL_FROM_STANDARD}`,
    );
    expect(levels.views.allowed('rating', 'compact')).toBeTrue();
    await levels.views.choose('rating', 'compact');
    await fixture.whenStable();

    expect(preparation.card_view).toEqual({
      compact: ['rating', 'grind_weight'],
    });
    expect(announce).toHaveBeenCalledWith(
      `${de.BREW_DATA_RATING}: ${de.CARD_LEVEL_FROM_COMPACT}`,
    );
    // Compact is full again.
    expect(levels.views.allowed('brew_time', 'compact')).toBeFalse();
    expect(fixture.componentInstance.changed).toBe(2);
  });

  it('moves a value within its view from its sheet or by dragging', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = true;
    preparation.config.uuid = 'v60';
    const { levels, fixture } = await render(preparation);

    await levels.views.move('brew_time', -1);
    levels.views.drag({ key: 'tds', by: -2 });
    await fixture.whenStable();

    expect(saveCardView).toHaveBeenCalledTimes(2);
    expect(keys(levels, 'standard')).toEqual(['tds', 'brew_time', 'rating']);
    // A value that cannot move writes nothing.
    await levels.views.move('grind_weight', -1);
    expect(saveCardView).toHaveBeenCalledTimes(2);
  });

  it('takes back "All one level down" of a method that changes in place', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = true;
    preparation.config.uuid = 'v60';
    const { fixture, levels } = await render(preparation);
    showUndoToast.and.callFake(async () => {
      await fixture.whenStable();
      return true;
    });

    await levels.views.moveAll('standard');

    expect(saveCardView).toHaveBeenCalledTimes(2);
    expect(saveCardView.calls.argsFor(1)[1]).toEqual(
      jasmine.objectContaining({
        visible_list_view_parameters: {
          rating: true,
          brew_time: true,
          tds: true,
        },
      }),
    );
    expect(keys(levels, 'standard')).toEqual(['rating', 'brew_time', 'tds']);
  });

  it('builds a second change on the first while the first is being stored', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = true;
    preparation.config.uuid = 'v60';
    const { fixture, levels } = await render(preparation);
    let release: (stored: boolean) => void = () => undefined;
    saveCardView.and.returnValue(
      new Promise<boolean>((resolve) => (release = resolve)),
    );

    const first = levels.views.move('brew_time', -1);
    const second = levels.views.move('tds', -1);
    release(true);
    await Promise.all([first, second]);
    await fixture.whenStable();

    expect(saveCardView.calls.argsFor(1)[1].card_view.order).toEqual(
      jasmine.arrayContaining(['brew_time', 'tds', 'rating']),
    );
    expect(keys(levels, 'standard')).toEqual(['brew_time', 'tds', 'rating']);
    expect(fixture.componentInstance.changed).toBe(2);
  });

  it('shows the stored views again when a change could not be stored, and reports nothing', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = true;
    preparation.config.uuid = 'v60';
    storedMethods.set([
      JSON.parse(JSON.stringify(preparation)) as IPreparation,
    ]);
    saveCardView.and.resolveTo(false);
    const { fixture, levels } = await render(preparation);

    await levels.views.choose('brew_quantity', 'standard');
    await fixture.whenStable();

    expect(preparation.card_view).toEqual({});
    expect(keys(levels, 'compact')).toEqual(['grind_weight', 'brew_quantity']);
    expect(announce).not.toHaveBeenCalled();
    expect(fixture.componentInstance.changed).toBe(0);
  });

  it('takes own fields with the first change of a method as the template, without a toast of its own', async () => {
    const preparation = withCard(pourOver());
    preparation.use_custom_parameters = false;
    const { levels } = await render(preparation);

    await levels.views.moveAll('compact');

    expect(saveCardView).not.toHaveBeenCalled();
    expect(saveCustomParameters).toHaveBeenCalledTimes(1);
    expect(preparation.card_view).toEqual({ compact: [] });
    expect(showUndoToast).not.toHaveBeenCalled();
  });

  it('changes an espresso by its beverage and lists no water amount', async () => {
    const preparation = withCard(pourOver());
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    const { levels } = await render(preparation);

    expect(levels.views.names().get('brew_beverage_quantity')?.name).toBe(
      de.BREW_DATA_BREW_BEVERAGE_QUANTITY,
    );
    expect(levels.views.names().has('brew_quantity')).toBeFalse();
  });

  it('opens the sheet of a value with itself as its host and returns to the row', async () => {
    const { levels, element } = await render();

    element.querySelector<HTMLElement>('#brew-card-level-tds .open')?.click();
    await new Promise((resolve) => setTimeout(resolve));

    expect(create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        component: CardLevelSheetComponent,
        componentProps: {
          host: jasmine.objectContaining({
            sections: levels.views.sections,
          }),
          key: 'tds',
        },
      }),
    );
  });

  it('reads the views of a method or the template', () => {
    const preparation = new Preparation();
    preparation.card_view = { compact: [] };
    expect(brewCardSetsOf(preparation).card_view).toEqual({ compact: [] });
  });

  it('has the note of the open card on a switch of its own, which takes no place of a view', async () => {
    const { fixture, element, levels } = await render();
    const toggle = () =>
      element.querySelector<HTMLIonToggleElement>(
        '#card-extra-note ion-toggle',
      );
    const counts = () => levels.views.sections().map(({ count }) => count);
    const before = counts();
    expect(toggle().checked).toBeFalse();
    expect(element.querySelector('app-brew-card-preview .extra')).toBeNull();

    toggle().dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    await fixture.whenStable();

    expect(patches).toEqual([{ visible_list_view_parameters: { note: true } }]);
    expect(toggle().checked).toBeTrue();
    expect(counts()).toEqual(before);
    expect(
      element.querySelector('app-brew-card-preview .extra')?.textContent,
    ).toContain(de.PREPARATION_FIELDS_PREVIEW_SAMPLE_NOTE);
  });

  it('says that a note out of the form does not show', async () => {
    const method = withCard(pourOver());
    method.manage_parameters.note = false;
    const { element } = await render(method);

    expect(
      element.querySelector('#card-extra-note .hint')?.textContent?.trim(),
    ).toBe(de.CARD_LEVEL_OFF_FORM);
  });
});
