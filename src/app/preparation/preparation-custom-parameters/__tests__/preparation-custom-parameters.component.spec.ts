import { provideZonelessChangeDetection, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { ManageCustomParameterComponent } from '../../../../components/parameter/manage-custom-parameter/manage-custom-parameter.component';
import { SortCustomParameterComponent } from '../../../../components/parameter/sort-custom-parameter/sort-custom-parameter.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import {
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../../../../stores/brews/brew-field-order-rules';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { PreparationCustomParametersComponent } from '../preparation-custom-parameters.component';

function storedMethod(
  useCustomParameters: boolean,
): DeepReadonly<IPreparation> {
  const preparation = new Preparation();
  preparation.name = 'V60';
  preparation.config.uuid = 'v60';
  preparation.use_custom_parameters = useCustomParameters;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('PreparationCustomParametersComponent', () => {
  let dismiss: jasmine.Spy;
  let saveCustomParameters: jasmine.Spy;
  let showMessage: jasmine.Spy;
  /** The settings sort the time first. */
  const settingsOrder = writtenBrewOrder(['brew_time']);

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [
        PreparationCustomParametersComponent,
        TranslateModule.forRoot(),
      ],
      providers: [
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: PreparationCommands, useValue: { saveCustomParameters } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UISettingsStorage, useValue: {} },
        {
          provide: SettingsStore,
          useValue: { settings: () => ({ brew_order: settingsOrder }) },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(stored: DeepReadonly<IPreparation>) {
    const fixture = TestBed.createComponent(
      PreparationCustomParametersComponent,
    );
    fixture.componentRef.setInput('preparation', stored);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const tabs = () =>
      [...element.querySelectorAll('ion-segment-button')].map((tab) =>
        tab.textContent?.trim(),
      );
    return { fixture, element, tabs, dialog: fixture.componentInstance };
  }

  it('names the dialog and shows the tabs only with custom parameters', async () => {
    const { element, tabs } = await render(storedMethod(false));

    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(en.EDIT_PREPARATION_CUSTOM_PARAMETERS);
    expect(element.querySelector('ion-checkbox')?.textContent?.trim()).toBe(
      en.ENABLE_PREPARATION_CUSTOM_PARAMETERS,
    );
    expect(tabs()).toEqual([]);
  });

  it('shows the five tabs and the chosen one', async () => {
    const { fixture, tabs, dialog } = await render(storedMethod(true));

    expect(tabs()).toEqual([
      en.CUSTOM_MANAGE_PARAMETERS,
      en.CUSTOM_DEFAULT_PARAMETERS,
      en.CUSTOM_SORT_PARAMETERS,
      en.CUSTOM_LIST_VIEW_PARAMETERS,
      en.CUSTOM_REPEAT_PARAMETERS,
    ]);
    const manage = fixture.debugElement.query(
      By.directive(ManageCustomParameterComponent),
    );
    // The tab changes the dialog's copy, which it stores.
    expect(
      (manage.componentInstance as ManageCustomParameterComponent).data(),
    ).toBe(dialog.data);

    (dialog as unknown as { segment: WritableSignal<string> }).segment.set(
      'sort',
    );
    await fixture.whenStable();

    expect(
      fixture.debugElement.query(By.directive(SortCustomParameterComponent)),
    ).not.toBeNull();
    expect(
      fixture.debugElement.query(By.directive(ManageCustomParameterComponent)),
    ).toBeNull();
  });

  it('stores the switch through the commands on a copy of the stored method', async () => {
    const stored = storedMethod(false);
    const { dialog } = await render(stored);

    dialog.data.use_custom_parameters = true;
    await dialog.save();

    expect(saveCustomParameters).toHaveBeenCalledOnceWith(dialog.data);
    expect(dialog.data).toBeInstanceOf(Preparation);
    expect(stored.use_custom_parameters).toBeFalse();
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('starts the own fields with the order of the settings, not of the class', async () => {
    const { dialog } = await render(storedMethod(false));

    dialog.data.use_custom_parameters = true;
    await dialog.save();

    expect(readBrewFieldOrder(dialog.data.brew_order)[0]).toBe('brew_time');
    expect(dialog.data.brew_order.getLabel('note')).toBe('BREW_DATA_NOTES');
    expect(saveCustomParameters).toHaveBeenCalledOnceWith(dialog.data);
  });

  it('keeps the order a method sorted before', async () => {
    const stored = JSON.parse(
      JSON.stringify(storedMethod(false)),
    ) as IPreparation;
    stored.brew_order.after.attachments = 0;
    const { dialog } = await render(stored);

    dialog.data.use_custom_parameters = true;
    await dialog.save();

    expect(readBrewFieldOrder(dialog.data.brew_order)[17]).toBe('attachments');
  });

  it('reports once when the switch could not be stored', async () => {
    saveCustomParameters.and.resolveTo(false);
    const { dialog } = await render(storedMethod(false));

    dialog.data.use_custom_parameters = true;
    await dialog.save();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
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
