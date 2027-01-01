import {
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { IonModalToken, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BrewMenu } from '../../../../app/brew/brew-menu';
import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { BrewCardLevelsComponent } from '../../../../components/parameter/brew-card-levels/brew-card-levels.component';
import { BrewFieldListComponent } from '../../../../components/parameter/brew-field-list/brew-field-list.component';
import {
  BrewFieldsEditorComponent,
  FieldsTab,
} from '../../../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import { BrewPreviewSheetComponent } from '../../../../components/parameter/brew-preview-sheet/brew-preview-sheet.component';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import {
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../../../../stores/brews/brew-field-order-rules';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { FieldsTemplatePage } from '../../../fields/fields-template.page';
import { PreparationCustomParametersComponent } from '../preparation-custom-parameters.component';

/** A method whose own fields record no TDS and sort the note first. */
function storedMethod(
  useCustomParameters: boolean,
): DeepReadonly<IPreparation> {
  const preparation = new Preparation();
  preparation.name = 'V60';
  preparation.config.uuid = 'v60';
  preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  preparation.use_custom_parameters = useCustomParameters;
  preparation.manage_parameters.tds = false;
  Object.assign(preparation.brew_order, writtenBrewOrder(['note']));
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('PreparationCustomParametersComponent', () => {
  let dismiss: jasmine.Spy;
  let hostModal: HTMLElement;
  let create: jasmine.Spy;
  let saveCustomParameters: jasmine.Spy;
  let saveCardView: jasmine.Spy;
  /** The methods as the store holds them. */
  let entries: WritableSignal<DeepReadonly<IPreparation>[]>;
  let showMessage: jasmine.Spy;
  let showUndoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  /** The template records the TDS and sorts the time first. */
  const template = Object.assign(new Settings(), {
    brew_order: writtenBrewOrder(['brew_time']),
  });
  template.manage_parameters.tds = true;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    create = jasmine.createSpy('create');
    hostModal = document.createElement('div');
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    saveCardView = jasmine.createSpy('saveCardView').and.resolveTo(true);
    entries = signal([]);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    announceUndone = jasmine.createSpy('announceUndone');
    TestBed.configureTestingModule({
      imports: [PreparationCustomParametersComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss, create } },
        { provide: IonModalToken, useValue: hostModal },
        {
          provide: PreparationCommands,
          useValue: { saveCustomParameters, saveCardView },
        },
        { provide: PreparationStore, useValue: { entries } },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: signal(new Map()) },
        },
        { provide: BrewMenu, useValue: {} },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: UIAlert, useValue: { showMessage } },
        {
          provide: UIToast,
          useValue: {
            showUndoToast,
            showInfoToast: () => Promise.resolve(),
            announceUndone,
          },
        },
        { provide: UISettingsStorage, useValue: {} },
        { provide: SettingsStore, useValue: { settings: signal(template) } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(false), tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(
    stored: DeepReadonly<IPreparation>,
    adding?: Preparation,
    tab: FieldsTab = 'form',
  ) {
    entries.set([stored]);
    const fixture = TestBed.createComponent(
      PreparationCustomParametersComponent,
    );
    fixture.componentRef.setInput('preparation', stored);
    fixture.componentRef.setInput('adding', adding);
    fixture.componentRef.setInput('tab', tab);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const tabs = () =>
      [...element.querySelectorAll('[role=radio]')].map((tab) =>
        tab.textContent?.trim(),
      );
    return { fixture, element, tabs, dialog: fixture.componentInstance };
  }

  function cardLevels(
    fixture: ComponentFixture<PreparationCustomParametersComponent>,
  ): BrewCardLevelsComponent {
    return fixture.debugElement.query(By.directive(BrewCardLevelsComponent))
      .componentInstance as BrewCardLevelsComponent;
  }

  function list(
    fixture: ComponentFixture<PreparationCustomParametersComponent>,
  ): BrewFieldListComponent {
    return fixture.debugElement.query(By.directive(BrewFieldListComponent))
      .componentInstance as BrewFieldListComponent;
  }

  const backButton = (element: HTMLElement) =>
    element.querySelector<HTMLElement>('.back-to-template ion-button');

  const sentence = (element: HTMLElement) =>
    element.querySelector('.follows span:not(.unseen)')?.textContent?.trim();

  it('is named after the method and says that it follows the template, without a switch', async () => {
    const { element, tabs } = await render(storedMethod(false));

    expect(element.classList).toContain('bq-page');
    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      en.FIELDS_TITLE,
    );
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('V60');
    expect(element.querySelector('p.lines')?.textContent).toContain(
      en.CARD_VIEWS_AS_TEMPLATE,
    );
    expect(sentence(element)).toBe('A change creates own fields for V60.');
    expect(tabs()).toEqual([
      en.FIELDS_TAB_FORM,
      en.FIELDS_TAB_PREFILL,
      en.FIELDS_TAB_CARD,
    ]);
    expect(element.textContent).not.toContain(en.FIELDS_BACK_TO_TEMPLATE);
  });

  it('says below the name that a method has own fields, and names one that is added without a name by its type', async () => {
    const own = await render(storedMethod(true));
    expect(own.element.querySelector('p.lines')?.textContent).toContain(
      en.CARD_VIEWS_OWN,
    );
    expect(own.element.querySelector('app-note-card')).toBeNull();

    const adding = new Preparation();
    adding.use_custom_parameters = false;
    adding.type = PREPARATION_TYPES.CHEMEX;
    const added = await render(storedMethod(false), adding);
    expect(added.element.querySelector('h2')?.textContent?.trim()).toBe(
      'Chemex',
    );

    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
      querySelector: () => null,
    });
    added.element
      .querySelector<HTMLElement>('ion-button[header-slot=end]')
      .click();
    await added.fixture.whenStable();
    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        componentProps: jasmine.objectContaining({ name: 'Chemex' }),
      }),
    );
    await list(added.fixture).switchInForm('tds', false);
    await added.fixture.whenStable();
    expect(showUndoToast.calls.mostRecent().args[1]).toEqual({
      name: 'Chemex',
    });
    expect(
      added.element.querySelector('.back-to-template')?.textContent,
    ).toContain('Chemex then follows the template again.');
  });

  it('shows the fields of the template for a method that follows it, and stores nothing on opening', async () => {
    const { fixture, dialog } = await render(storedMethod(false));

    expect(list(fixture).rows()[0].key).toBe('brew_time');
    expect(
      list(fixture)
        .rows()
        .find((row) => row.key === 'tds')?.inForm,
    ).toBeTrue();
    expect(dialog.data.use_custom_parameters).toBeFalse();
    expect(saveCustomParameters).not.toHaveBeenCalled();
  });

  it('takes the template as own fields with the first change, and offers to undo it', async () => {
    const { fixture, element, dialog } = await render(storedMethod(false));

    await list(fixture).switchInForm('rating', false);
    await fixture.whenStable();

    expect(saveCustomParameters).toHaveBeenCalledTimes(1);
    // Taking the template's fields writes all of them as its own.
    const [uuid, saved] = saveCustomParameters.calls.mostRecent().args as [
      string,
      Preparation,
    ];
    expect(uuid).toBe('v60');
    expect(saved.use_custom_parameters).toBeTrue();
    expect(saved.manage_parameters.tds).toBeTrue();
    expect(saved.manage_parameters.rating).toBeFalse();
    expect(readBrewFieldOrder(saved.brew_order)[0]).toBe('brew_time');
    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'FIELDS_OWN_CREATED',
      { name: 'V60' },
      jasmine.anything(),
    );
    // In the same place, so that nothing below it moves.
    expect(sentence(element)).toBe('V60 now has its own fields.');
    expect(element.textContent).toContain(en.FIELDS_BACK_TO_TEMPLATE);
    expect(dialog.data.use_custom_parameters).toBeTrue();
  });

  it('says what a brew takes over by the hidden switch of a method, until it has fields of its own', async () => {
    // Its own fields, which nobody sees now, still have a new brew start from the last one.
    const stored = storedMethod(false) as IPreparation;
    Object.assign(stored.manage_parameters, { set_last_coffee_brew: true });
    stored.default_last_coffee_parameters.grind_size = false;
    let undo: (undone: boolean) => void = () => undefined;
    showUndoToast.and.returnValue(
      new Promise<boolean>((resolve) => (undo = resolve)),
    );
    const { fixture, element } = await render(stored);
    const grind = () =>
      list(fixture)
        .rows()
        .find((row) => row.key === 'grind_size');
    const count = () => element.querySelector('.list-count')?.textContent;

    // By the choice of the template, though its own switch is off.
    expect(grind().fresh).toEqual({ on: true, fixed: true });
    expect(list(fixture).starts()).toBeTrue();
    // Following the template, a filter has no first drip in its form.
    expect(count()).toContain('14 of 25');

    await list(fixture).switchInForm('rating', false);
    await fixture.whenStable();
    expect(list(fixture).starts()).toBeFalse();
    expect(count()).toContain('14 of 25');

    undo(true);
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(list(fixture).starts()).toBeTrue();
    expect(count()).toContain('14 of 25');
  });

  it('gives a method back its own hidden fields when the first change is undone', async () => {
    showUndoToast.and.resolveTo(true);
    // The commands copy what they store when called, as here.
    const copies: Preparation[] = [];
    saveCustomParameters.and.callFake((_uuid: string, patch: Preparation) => {
      copies.push(JSON.parse(JSON.stringify(patch)) as Preparation);
      return Promise.resolve(true);
    });
    const { fixture, element, dialog } = await render(storedMethod(false));

    await list(fixture).switchInForm('rating', false);
    await fixture.whenStable();

    expect(saveCustomParameters).toHaveBeenCalledTimes(2);
    expect(dialog.data.use_custom_parameters).toBeFalse();
    // Stored as before: its own fields, which it does not use.
    const stored = copies[1];
    expect(stored.use_custom_parameters).toBeFalse();
    expect(stored.manage_parameters.tds).toBeFalse();
    expect(readBrewFieldOrder(stored.brew_order)[0]).toBe('note');
    expect(announceUndone).toHaveBeenCalled();
    // It shows the template again, and its sentence takes the focus.
    expect(sentence(element)).toContain('V60');
    await new Promise(requestAnimationFrame);
    expect(document.activeElement).toBe(element.querySelector('.follows'));
  });

  it('offers "As the template again" as a red button with its hint, only for own fields', async () => {
    const following = await render(storedMethod(false));
    expect(backButton(following.element)).toBeNull();
    expect(following.element.querySelector('app-button-hint')).toBeNull();

    const { element } = await render(storedMethod(true));
    const button = backButton(element);

    expect(button?.textContent?.trim()).toBe(en.FIELDS_BACK_TO_TEMPLATE);
    expect(button?.getAttribute('color')).toBe('danger');
    expect(button?.getAttribute('fill')).toBe('outline');
    expect(button?.getAttribute('expand')).toBe('block');
    expect(button?.querySelector('ion-icon')?.getAttribute('name')).toBe(
      'refresh-outline',
    );
    // Said with the button, shown below it.
    const said =
      'V60 then follows the template again. Its own fields stay saved.';
    const hint = element.querySelector('.back-to-template app-button-hint');
    expect(hint?.textContent?.trim()).toBe(said);
    expect(hint?.getAttribute('aria-hidden')).toBe('true');
    expect(
      button?.shadowRoot
        ?.querySelector('button')
        ?.getAttribute('aria-description'),
    ).toBe(said);
  });

  it('puts the focus on the sentence "As the template" when the button is gone, and back on the button with "Undo"', async () => {
    let undo: (undone: boolean) => void = () => undefined;
    showUndoToast.and.returnValue(
      new Promise<boolean>((resolve) => (undo = resolve)),
    );
    const { fixture, element } = await render(storedMethod(true));

    backButton(element)?.click();
    await fixture.whenStable();

    expect(backButton(element)).toBeNull();
    expect(document.activeElement).toBe(element.querySelector('.follows'));

    undo(true);
    await fixture.whenStable();
    await fixture.whenStable();

    // Ionic renders the new button a few frames later.
    const button = backButton(element);
    for (
      let frame = 0;
      frame < 30 && document.activeElement !== button;
      frame++
    ) {
      await new Promise(requestAnimationFrame);
    }
    expect(button).not.toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('lets a method follow the template again and keeps its own fields stored', async () => {
    const { fixture, element, dialog } = await render(storedMethod(true));

    backButton(element)?.click();
    await fixture.whenStable();

    // Only the switch to the template: the own fields stay as stored.
    expect(saveCustomParameters).toHaveBeenCalledOnceWith('v60', {
      use_custom_parameters: false,
    });
    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'FIELDS_FOLLOWS_TEMPLATE_AGAIN',
      { name: 'V60' },
      jasmine.anything(),
    );
    expect(sentence(element)).toContain('V60');
    expect(list(fixture).rows()[0].key).toBe('brew_time');
    expect(dialog.data.use_custom_parameters).toBeFalse();
  });

  it('takes back following the template again with "Undo"', async () => {
    showUndoToast.and.resolveTo(true);
    const { fixture, element, dialog } = await render(storedMethod(true));

    backButton(element)?.click();
    await fixture.whenStable();
    await fixture.whenStable();

    expect(saveCustomParameters).toHaveBeenCalledTimes(2);
    expect(saveCustomParameters.calls.argsFor(1)).toEqual([
      'v60',
      { use_custom_parameters: true },
    ]);
    expect(dialog.data.use_custom_parameters).toBeTrue();
    expect(dialog.data.manage_parameters.tds).toBeFalse();
    expect(list(fixture).rows()[0].key).toBe('note');
  });

  it('shows the form with its fields in a sheet, from the tab of the form only', async () => {
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
      querySelector: () => null,
    });
    const { fixture, element, dialog } = await render(storedMethod(true));
    const eye = () =>
      element.querySelector<HTMLElement>('ion-button[header-slot=end]');
    expect(
      eye().shadowRoot?.querySelector('button')?.getAttribute('aria-label'),
    ).toBe(en.FIELDS_PREVIEW_OPEN);

    eye().click();
    await fixture.whenStable();
    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: BrewPreviewSheetComponent,
        componentProps: jasmine.objectContaining({ data: dialog.data }),
      }),
    );

    dialog.tab.set('prefill');
    await fixture.whenStable();
    expect(eye()).toBeNull();
  });

  it('opens the template over the method at the same tab and shows what was changed there', async () => {
    let close: () => void = () => undefined;
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () =>
        new Promise<object>((resolve) => (close = () => resolve({}))),
    });
    const { fixture, element, dialog } = await render(
      storedMethod(false),
      undefined,
      'prefill',
    );
    element.querySelector<HTMLElement>('.to-template').click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(create).toHaveBeenCalledOnceWith({
      component: FieldsTemplatePage,
      componentProps: { tabInDialog: 'prefill' },
    });

    template.manage_parameters.tds = false;
    close();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    template.manage_parameters.tds = true;

    expect(dialog.data.manage_parameters.tds).toBeFalse();
    expect(dialog.tab()).toBe('prefill');
    expect(saveCustomParameters).not.toHaveBeenCalled();
  });

  describe('tab "Prefill"', () => {
    const warning = (element: HTMLElement) =>
      element.querySelector('app-note-card.warn p')?.textContent?.trim();
    const settle = async (fixture: ComponentFixture<unknown>) => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    afterEach(() => {
      template.manage_parameters.set_last_coffee_brew = false;
    });

    it('switches prefilling off in the hidden fields of a method and nothing else', async () => {
      const stored = storedMethod(false) as IPreparation;
      Object.assign(stored.manage_parameters, { set_last_coffee_brew: true });
      const { fixture, element, dialog } = await render(
        stored,
        undefined,
        'prefill',
      );
      expect(warning(element)).toBe(
        'Prefilling is still on in the stored own fields of V60. Values are taken as the template selects.',
      );

      element.querySelector<HTMLElement>('[data-action=stored-off]').click();
      await settle(fixture);

      expect(saveCustomParameters).toHaveBeenCalledOnceWith('v60', {
        manage_parameters: { set_last_coffee_brew: false },
      });
      expect(warning(element)).toBeUndefined();
      expect(sentence(element)).toBe('A change creates own fields for V60.');
      expect(dialog.data.use_custom_parameters).toBeFalse();
      expect(showUndoToast).not.toHaveBeenCalled();
    });

    it('keeps the warning when that could not be stored', async () => {
      const stored = storedMethod(false) as IPreparation;
      Object.assign(stored.manage_parameters, { set_last_coffee_brew: true });
      saveCustomParameters.and.resolveTo(false);
      const { fixture, element } = await render(stored, undefined, 'prefill');

      element.querySelector<HTMLElement>('[data-action=stored-off]').click();
      await settle(fixture);

      expect(warning(element)).toBeDefined();
      expect(showMessage).toHaveBeenCalledTimes(1);
    });

    it('lets a method choose itself where the template prefills it all the same', async () => {
      template.manage_parameters.set_last_coffee_brew = true;
      const { fixture, element } = await render(
        storedMethod(true),
        undefined,
        'prefill',
      );
      expect(warning(element)).toContain('V60 takes');

      element.querySelector<HTMLElement>('[data-action=choose]').click();
      await settle(fixture);

      expect(saveCustomParameters).toHaveBeenCalledOnceWith('v60', {
        manage_parameters: { set_last_coffee_brew: true },
      });
      expect(warning(element)).toBeUndefined();
    });

    it('lets the first choice for repeating count also where an old template has its own switch for it off', async () => {
      template.repeat_coffee_parameters.repeat_coffee_active = false;
      const { fixture, element } = await render(
        storedMethod(false),
        undefined,
        'prefill',
      );
      element
        .querySelector<HTMLElement>('[data-cell=repeated-grind_size]')
        .click();
      await settle(fixture);
      template.repeat_coffee_parameters.repeat_coffee_active = true;

      const box = element.querySelector('[data-cell=repeated-grind_size]');
      expect(box?.getAttribute('aria-checked')).toBe('false');
    });

    it('takes own fields with the first choice in the table, which then counts, and "Undo" takes both back', async () => {
      const copies: Preparation[] = [];
      saveCustomParameters.and.callFake((_uuid: string, patch: Preparation) => {
        copies.push(JSON.parse(JSON.stringify(patch)) as Preparation);
        return Promise.resolve(true);
      });
      let undo: (undone: boolean) => void = () => undefined;
      showUndoToast.and.returnValue(
        new Promise<boolean>((resolve) => (undo = resolve)),
      );
      const stored = storedMethod(false);
      const { fixture, element, dialog } = await render(
        stored,
        undefined,
        'prefill',
      );
      const box = () =>
        element.querySelector<HTMLElement>('[data-cell=repeated-grind_size]');
      expect(box().getAttribute('aria-checked')).toBe('true');

      box().click();
      await settle(fixture);

      expect(box().getAttribute('aria-checked')).toBe('false');
      expect(copies[0].use_custom_parameters).toBeTrue();
      expect(copies[0].repeat_coffee_parameters.grind_size).toBeFalse();
      expect(
        copies[0].repeat_coffee_parameters.repeat_coffee_active,
      ).toBeTrue();

      undo(true);
      await settle(fixture);
      expect(copies[1]).toEqual(
        jasmine.objectContaining({
          use_custom_parameters: false,
          repeat_coffee_parameters: jasmine.objectContaining({
            ...stored.repeat_coffee_parameters,
          }),
        }),
      );
      expect(dialog.data.use_custom_parameters).toBeFalse();
      expect(box().getAttribute('aria-checked')).toBe('true');
    });
  });

  it('changes a method being added in place and stores nothing', async () => {
    const adding = new Preparation();
    adding.use_custom_parameters = false;
    const { fixture, dialog } = await render(storedMethod(false), adding);

    expect(dialog.data).toBe(adding);
    await list(fixture).switchInForm('rating', false);

    expect(adding.use_custom_parameters).toBeTrue();
    expect(readBrewFieldOrder(adding.brew_order)[0]).toBe('brew_time');
    expect(saveCustomParameters).not.toHaveBeenCalled();
  });

  it('leaves a method being added as it was when nothing changed', async () => {
    const adding = new Preparation();
    adding.use_custom_parameters = false;
    adding.manage_parameters.tds = false;
    await render(storedMethod(false), adding);
    expect(adding.manage_parameters.tds).toBeTrue();

    // Android back and Escape close the modal without asking the dialog.
    hostModal.dispatchEvent(new CustomEvent('ionModalWillDismiss'));

    expect(adding.manage_parameters.tds).toBeFalse();
    expect(adding.use_custom_parameters).toBeFalse();
  });

  it('reports once when the first change could not be stored', async () => {
    saveCustomParameters.and.resolveTo(false);
    const { fixture } = await render(storedMethod(false));

    await list(fixture).switchInForm('rating', false);

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('keeps following the template when the first change could not be stored', async () => {
    saveCustomParameters.and.resolveTo(false);
    const { fixture, element, dialog } = await render(storedMethod(false));

    await list(fixture).switchInForm('rating', false);
    await fixture.whenStable();

    expect(showUndoToast).not.toHaveBeenCalled();
    expect(dialog.data.use_custom_parameters).toBeFalse();
    expect(sentence(element)).toBe('A change creates own fields for V60.');
    expect(
      list(fixture)
        .rows()
        .find((row) => row.key === 'rating')?.inForm,
    ).toBeTrue();
  });

  describe('when several changes in a row are not stored', () => {
    /** Ends the writes in their order: whether each was stored. */
    let writes: ((stored: boolean) => void)[];

    beforeEach(() => {
      writes = [];
      const write = () =>
        new Promise<boolean>((resolve) => writes.push(resolve));
      saveCustomParameters.and.callFake(write);
      saveCardView.and.callFake(write);
    });

    it('shows every field of the template again, not the hidden own ones', async () => {
      const { fixture, element, dialog } = await render(storedMethod(false));

      const first = list(fixture).switchInForm('rating', false);
      const second = list(fixture).switchInForm('tds', false);
      writes[0](false);
      await first;
      writes[1](false);
      await second;
      await fixture.whenStable();

      expect(sentence(element)).toContain('V60');
      expect(dialog.data.manage_parameters.rating).toBeTrue();
      expect(dialog.data.manage_parameters.tds).toBeTrue();
    });

    it('shows them also when the next change takes own fields meanwhile', async () => {
      const { fixture, dialog } = await render(storedMethod(false));

      const first = list(fixture).switchInForm('rating', false);
      const second = list(fixture).switchInForm('tds', false);
      writes[0](false);
      await first;
      const third = list(fixture).switchInForm('note', false);
      writes[1](false);
      await second;
      writes[2](true);
      await third;

      const stored = saveCustomParameters.calls.mostRecent()
        .args[1] as Preparation;
      expect(stored.manage_parameters.tds).toBeTrue();
      expect(dialog.data.manage_parameters.tds).toBeTrue();
      expect(dialog.data.manage_parameters.note).toBeFalse();
    });

    it('shows the views of the template again when the second is one of the card', async () => {
      const { fixture, dialog } = await render({
        ...storedMethod(false),
        card_view: { compact: ['tds'] },
      });

      const first = list(fixture).switchInForm('rating', false);
      (
        fixture.debugElement.query(By.directive(BrewFieldsEditorComponent))
          .componentInstance as BrewFieldsEditorComponent
      ).tab.set('card');
      await fixture.whenStable();
      const second = cardLevels(fixture).views.move('tds', -1);
      await fixture.whenStable();
      writes[0](false);
      await first;
      writes[1](false);
      await second;

      expect(saveCardView).toHaveBeenCalledTimes(1);
      expect(dialog.data.card_view).toEqual({});
    });
  });

  it('closes itself', async () => {
    const { dialog } = await render(storedMethod(true));

    dialog.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      PreparationCustomParametersComponent.COMPONENT_ID,
    );
  });

  describe('tab "Card"', () => {
    /** Off the card: standard as delivered holds more than its own six. */
    const OFF = ['tds', 'mill', 'coffee_first_drip_time', 'pressure_profile'];
    /** `stored` with room in standard for one more value. */
    const withRoom = (
      stored: DeepReadonly<IPreparation>,
    ): DeepReadonly<IPreparation> => ({
      ...stored,
      visible_list_view_parameters: {
        ...stored.visible_list_view_parameters,
        ...Object.fromEntries(OFF.map((key) => [key, false])),
      },
    });
    let templateCard: string;
    beforeEach(() => {
      templateCard = JSON.stringify(template.visible_list_view_parameters);
      Object.assign(
        template.visible_list_view_parameters,
        Object.fromEntries(OFF.map((key) => [key, false])),
      );
    });
    afterEach(() => {
      Object.assign(
        template.visible_list_view_parameters,
        JSON.parse(templateCard) as object,
      );
    });

    it('opens at the card when asked, with the values of the card', async () => {
      const { fixture } = await render(storedMethod(true), undefined, 'card');

      const levels = cardLevels(fixture);
      expect(levels.views.sections()[0].rows.map((row) => row.key)).toEqual([
        'grind_weight',
        'brew_quantity',
      ]);
      expect(
        fixture.debugElement.query(By.directive(BrewFieldListComponent)),
      ).toBeNull();
    });

    it('writes a change of own fields only as views, into what is stored then', async () => {
      const { fixture } = await render(
        withRoom(storedMethod(true)),
        undefined,
        'card',
      );

      await cardLevels(fixture).views.choose('brew_quantity', 'standard');

      expect(saveCustomParameters).not.toHaveBeenCalled();
      expect(saveCardView).toHaveBeenCalledOnceWith('v60', {
        card_view: { compact: ['grind_weight'] },
      });
    });

    it('takes own fields with the first change of a method as the template, and "Undo" takes both back', async () => {
      showUndoToast.and.resolveTo(true);
      const copies: Preparation[] = [];
      saveCustomParameters.and.callFake((_uuid: string, patch: Preparation) => {
        copies.push(JSON.parse(JSON.stringify(patch)) as Preparation);
        return Promise.resolve(true);
      });
      const { fixture, element, dialog } = await render(
        storedMethod(false),
        undefined,
        'card',
      );

      await cardLevels(fixture).views.choose('brew_quantity', 'standard');
      await fixture.whenStable();

      expect(saveCardView).not.toHaveBeenCalled();
      expect(copies[0].use_custom_parameters).toBeTrue();
      expect(copies[0].card_view).toEqual({ compact: ['grind_weight'] });
      expect(showUndoToast).toHaveBeenCalledOnceWith(
        'FIELDS_OWN_CREATED',
        { name: 'V60' },
        jasmine.anything(),
      );
      // Undone: stored as before, as the template again.
      expect(copies[1].use_custom_parameters).toBeFalse();
      expect(copies[1].card_view).toEqual({});
      expect(dialog.data.use_custom_parameters).toBeFalse();
      expect(sentence(element)).toContain('V60');
    });

    it('writes a switch of the form after a change of the card only as that switch', async () => {
      const { fixture } = await render(
        withRoom(storedMethod(true)),
        undefined,
        'card',
      );
      await cardLevels(fixture).views.choose('brew_quantity', 'standard');
      (
        fixture.debugElement.query(By.directive(BrewFieldsEditorComponent))
          .componentInstance as BrewFieldsEditorComponent
      ).tab.set('form');
      await fixture.whenStable();

      await list(fixture).switchInForm('tds', true);

      expect(saveCardView).toHaveBeenCalledTimes(1);
      expect(saveCustomParameters).toHaveBeenCalledOnceWith('v60', {
        manage_parameters: { tds: true },
      });
    });
  });
});
