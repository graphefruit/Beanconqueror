import {
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { BrewFieldListComponent } from '../../../../components/parameter/brew-field-list/brew-field-list.component';
import { BrewFieldPreviewComponent } from '../../../../components/parameter/brew-field-preview/brew-field-preview.component';
import { BrewFieldsEditorComponent } from '../../../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import {
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../../../../stores/brews/brew-field-order-rules';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { PreparationCustomParametersComponent } from '../preparation-custom-parameters.component';

/** A method whose own fields record no TDS and sort the note first. */
function storedMethod(
  useCustomParameters: boolean,
): DeepReadonly<IPreparation> {
  const preparation = new Preparation();
  preparation.name = 'V60';
  preparation.config.uuid = 'v60';
  preparation.use_custom_parameters = useCustomParameters;
  preparation.manage_parameters.tds = false;
  Object.assign(preparation.brew_order, writtenBrewOrder(['note']));
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('PreparationCustomParametersComponent', () => {
  let dismiss: jasmine.Spy;
  let saveCustomParameters: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let showUndoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let split: WritableSignal<boolean>;
  /** The template records the TDS and sorts the time first. */
  const template = Object.assign(new Settings(), {
    brew_order: writtenBrewOrder(['brew_time']),
  });
  template.manage_parameters.tds = true;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    announceUndone = jasmine.createSpy('announceUndone');
    split = signal(false);
    TestBed.configureTestingModule({
      imports: [PreparationCustomParametersComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: PreparationCommands, useValue: { saveCustomParameters } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIToast, useValue: { showUndoToast, announceUndone } },
        { provide: UISettingsStorage, useValue: {} },
        { provide: SettingsStore, useValue: { settings: () => template } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { split, tablet: signal(false) },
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
  ) {
    const fixture = TestBed.createComponent(
      PreparationCustomParametersComponent,
    );
    fixture.componentRef.setInput('preparation', stored);
    fixture.componentRef.setInput('adding', adding);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const tabs = () =>
      [...element.querySelectorAll('ion-segment-button')].map((tab) =>
        tab.textContent?.trim(),
      );
    return { fixture, element, tabs, dialog: fixture.componentInstance };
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
    element.querySelector('.follows')?.textContent?.trim();

  it('is named "Fields and hints" and says that a method follows the template, without a switch', async () => {
    const { element, tabs } = await render(storedMethod(false));

    expect(element.classList).toContain('bq-page');
    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(en.PREPARATION_DETAIL_FIELDS_SECTION);
    expect(sentence(element)).toBe(
      'As the template. A change creates own fields for V60.',
    );
    expect(tabs()).toEqual([
      en.PREPARATION_FORM_FIELDS,
      en.PREPARATION_FIELDS_PREVIEW,
    ]);
    expect(element.textContent).not.toContain(en.FIELDS_BACK_TO_TEMPLATE);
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

    await list(fixture).toggle('rating', 'manage_parameters', false);
    await fixture.whenStable();

    expect(saveCustomParameters).toHaveBeenCalledTimes(1);
    const saved = saveCustomParameters.calls.mostRecent()
      .args[0] as Preparation;
    expect(saved.use_custom_parameters).toBeTrue();
    expect(saved.manage_parameters.tds).toBeTrue();
    expect(saved.manage_parameters.rating).toBeFalse();
    expect(readBrewFieldOrder(saved.brew_order)[0]).toBe('brew_time');
    expect(showUndoToast).toHaveBeenCalledOnceWith(
      'FIELDS_OWN_CREATED',
      { name: 'V60' },
      jasmine.anything(),
    );
    expect(sentence(element)).toBeUndefined();
    expect(element.textContent).toContain(en.FIELDS_BACK_TO_TEMPLATE);
    expect(dialog.data.use_custom_parameters).toBeTrue();
  });

  it('gives a method back its own hidden fields when the first change is undone', async () => {
    showUndoToast.and.resolveTo(true);
    // The commands copy what they store when called, as here.
    const copies: Preparation[] = [];
    saveCustomParameters.and.callFake((preparation: Preparation) => {
      copies.push(JSON.parse(JSON.stringify(preparation)) as Preparation);
      return Promise.resolve(true);
    });
    const { fixture, element, dialog } = await render(storedMethod(false));

    await list(fixture).toggle('rating', 'manage_parameters', false);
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
      'V60 then follows the template again (form and card). Its own fields stay saved.';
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

    const stored = saveCustomParameters.calls.mostRecent()
      .args[0] as Preparation;
    expect(saveCustomParameters).toHaveBeenCalledTimes(1);
    expect(stored.use_custom_parameters).toBeFalse();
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
    expect(dialog.data.use_custom_parameters).toBeTrue();
    expect(dialog.data.manage_parameters.tds).toBeFalse();
    expect(list(fixture).rows()[0].key).toBe('note');
  });

  it('shows the one list of fields or its preview', async () => {
    const { fixture, element, tabs, dialog } = await render(storedMethod(true));
    const shown = (type: unknown) =>
      fixture.debugElement.query(By.directive(type as never));

    expect(
      element.querySelector('ion-segment')?.getAttribute('aria-label'),
    ).toBe(en.VIEW);
    expect(tabs()).toEqual([
      en.PREPARATION_FORM_FIELDS,
      en.PREPARATION_FIELDS_PREVIEW,
    ]);
    // The list changes the dialog's copy, which it stores.
    expect(list(fixture).data()).toBe(dialog.data);
    expect(shown(BrewFieldPreviewComponent)).toBeNull();

    (
      shown(BrewFieldsEditorComponent).componentInstance as unknown as {
        segment: WritableSignal<string>;
      }
    ).segment.set('preview');
    await fixture.whenStable();

    expect(shown(BrewFieldPreviewComponent)).not.toBeNull();
    expect(shown(BrewFieldListComponent)).toBeNull();
  });

  it('shows list and preview side by side on a wide tablet', async () => {
    split.set(true);
    const { fixture, tabs } = await render(storedMethod(true));

    expect(tabs()).toEqual([]);
    // Two columns across the page, each of a readable width (V5 T9 frame 15).
    expect((fixture.nativeElement as HTMLElement).classList).toContain(
      'bq-page--wide',
    );
    expect(
      fixture.debugElement.query(By.directive(BrewFieldListComponent)),
    ).not.toBeNull();
    expect(
      fixture.debugElement.query(By.directive(BrewFieldPreviewComponent)),
    ).not.toBeNull();
  });

  it('changes a method being added in place and stores nothing', async () => {
    const adding = new Preparation();
    adding.use_custom_parameters = false;
    const { fixture, dialog } = await render(storedMethod(false), adding);

    expect(dialog.data).toBe(adding);
    await list(fixture).toggle('rating', 'manage_parameters', false);

    expect(adding.use_custom_parameters).toBeTrue();
    expect(readBrewFieldOrder(adding.brew_order)[0]).toBe('brew_time');
    expect(saveCustomParameters).not.toHaveBeenCalled();
  });

  it('leaves a method being added as it was when nothing changed', async () => {
    const adding = new Preparation();
    adding.use_custom_parameters = false;
    adding.manage_parameters.tds = false;
    const { dialog } = await render(storedMethod(false), adding);
    expect(adding.manage_parameters.tds).toBeTrue();

    dialog.dismiss();

    expect(adding.manage_parameters.tds).toBeFalse();
    expect(adding.use_custom_parameters).toBeFalse();
  });

  it('reports once when the first change could not be stored', async () => {
    saveCustomParameters.and.resolveTo(false);
    const { fixture } = await render(storedMethod(false));

    await list(fixture).toggle('rating', 'manage_parameters', false);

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

    await list(fixture).toggle('rating', 'manage_parameters', false);
    await fixture.whenStable();

    expect(showUndoToast).not.toHaveBeenCalled();
    expect(dialog.data.use_custom_parameters).toBeFalse();
    expect(sentence(element)).toBe(
      'As the template. A change creates own fields for V60.',
    );
    expect(
      list(fixture)
        .rows()
        .find((row) => row.key === 'rating')?.inForm,
    ).toBeTrue();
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
});
