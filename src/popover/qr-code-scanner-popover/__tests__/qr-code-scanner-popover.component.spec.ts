import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { QrCodeScannerPopoverComponent } from '../qr-code-scanner-popover.component';

describe('QrCodeScannerPopoverComponent', () => {
  let fixture: ComponentFixture<QrCodeScannerPopoverComponent>;
  let popover: QrCodeScannerPopoverComponent;
  let change: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let unsubscribe: jasmine.Spy;

  beforeEach(() => {
    change = jasmine.createSpy('change').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    unsubscribe = jasmine.createSpy('unsubscribe');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: () => ({ unsubscribe }),
            },
          },
        },
        { provide: UIAnalytics, useValue: {} },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal<DeepReadonly<ISettings>>(new Settings()),
          },
        },
        { provide: SettingsCommands, useValue: { change } },
        { provide: UIAlert, useValue: { showMessage } },
      ],
    });
    fixture = TestBed.createComponent(QrCodeScannerPopoverComponent);
    popover = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('stores that the information is not to be shown again', async () => {
    const saved = popover.dontShowAgain(true);
    expect(popover.settings().qr_scanner_information).toBeTrue();

    expect(await saved).toBeTrue();
    expect(change).toHaveBeenCalledOnceWith({ qr_scanner_information: true });
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('tells when it was not stored and shows the stored choice again', async () => {
    change.and.resolveTo(false);

    expect(await popover.dontShowAgain(true)).toBeFalse();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(popover.settings().qr_scanner_information).toBeFalse();
  });

  const checkbox = (): HTMLIonCheckboxElement =>
    (fixture.nativeElement as HTMLElement).querySelector('ion-checkbox');

  it('shows the stored choice and a failed one reverted', async () => {
    expect(checkbox().checked).toBeFalse();

    change.and.resolveTo(false);
    const saved = popover.dontShowAgain(true);
    fixture.detectChanges();
    expect(checkbox().checked).toBeTrue();

    await saved;
    fixture.detectChanges();
    expect(checkbox().checked).toBeFalse();
  });

  it('saves the choice when the checkbox changes', () => {
    checkbox().dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );

    expect(change).toHaveBeenCalledOnceWith({ qr_scanner_information: true });
  });

  it('releases the back button and closes on accept', async () => {
    await popover.finish();

    expect(unsubscribe).toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      QrCodeScannerPopoverComponent.POPOVER_ID,
    );
  });

  it('releases the back button when it closes otherwise', () => {
    fixture.destroy();

    expect(unsubscribe).toHaveBeenCalled();
  });
});
