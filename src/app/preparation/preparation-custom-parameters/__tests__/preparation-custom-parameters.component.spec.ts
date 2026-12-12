import {
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { BrewFieldListComponent } from '../../../../components/parameter/brew-field-list/brew-field-list.component';
import { BrewFieldPreviewComponent } from '../../../../components/parameter/brew-field-preview/brew-field-preview.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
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
  let split: WritableSignal<boolean>;
  /** The settings sort the time first. */
  const settingsOrder = writtenBrewOrder(['brew_time']);

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    split = signal(false);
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
          useValue: {
            settings: () => ({
              brew_order: settingsOrder,
              manage_parameters: { brew_time: true },
              default_last_coffee_parameters: {},
            }),
          },
        },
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

  it('is named "Fields and hints" and offers the tabs only with custom parameters', async () => {
    const { element, tabs } = await render(storedMethod(false));

    // A redesigned page: its head and switches are the building blocks.
    expect(element.classList).toContain('bq-page');

    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(en.PREPARATION_DETAIL_FIELDS_SECTION);
    expect(element.querySelector('ion-toggle')?.textContent?.trim()).toBe(
      en.ENABLE_PREPARATION_CUSTOM_PARAMETERS,
    );
    expect(tabs()).toEqual([]);
  });

  it('shows the fields of the template, read only, while the method follows it', async () => {
    const { fixture, dialog } = await render(storedMethod(false));
    const preview = fixture.debugElement.query(
      By.directive(BrewFieldPreviewComponent),
    )?.componentInstance as BrewFieldPreviewComponent | undefined;

    expect(
      fixture.debugElement.query(By.directive(BrewFieldListComponent)),
    ).toBeNull();
    expect(preview?.data()).toBe(dialog.data);
    expect(preview?.template()).toEqual(
      jasmine.objectContaining({ brew_order: settingsOrder }),
    );
  });

  it('shows the template beside the switch on a wide tablet', async () => {
    split.set(true);
    const { fixture } = await render(storedMethod(false));

    expect(
      fixture.debugElement.query(By.directive(BrewFieldListComponent)),
    ).toBeNull();
    expect(
      fixture.debugElement.query(By.directive(BrewFieldPreviewComponent)),
    ).not.toBeNull();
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
    expect(
      (
        shown(BrewFieldListComponent)
          .componentInstance as BrewFieldListComponent
      ).data(),
    ).toBe(dialog.data);
    expect(shown(BrewFieldPreviewComponent)).toBeNull();

    (dialog as unknown as { segment: WritableSignal<string> }).segment.set(
      'preview',
    );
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
    const { dialog } = await render(storedMethod(false), adding);

    expect(dialog.data).toBe(adding);
    dialog.data.use_custom_parameters = true;
    await dialog.save();

    expect(readBrewFieldOrder(adding.brew_order)[0]).toBe('brew_time');
    expect(saveCustomParameters).not.toHaveBeenCalled();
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
