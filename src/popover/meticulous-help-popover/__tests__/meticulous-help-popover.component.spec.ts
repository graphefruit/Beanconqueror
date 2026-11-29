import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { UIAlert } from '../../../services/uiAlert';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { MeticulousHelpPopoverComponent } from '../meticulous-help-popover.component';

describe('MeticulousHelpPopoverComponent', () => {
  let help: MeticulousHelpPopoverComponent;
  let change: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    change = jasmine.createSpy('change').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: { dismiss } },
        { provide: Platform, useValue: {} },
        { provide: SettingsCommands, useValue: { change } },
        { provide: UIAlert, useValue: { showMessage } },
      ],
    });
    help = TestBed.runInInjectionContext(
      () => new MeticulousHelpPopoverComponent(),
    );
  });

  it('stores that the help was shown and closes', async () => {
    await help.finish();

    expect(change).toHaveBeenCalledOnceWith({
      meticulous_help_was_shown: true,
    });
    expect(showMessage).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      MeticulousHelpPopoverComponent.POPOVER_ID,
    );
  });

  it('tells when it was not stored and closes after the message', async () => {
    change.and.resolveTo(false);
    showMessage.and.callFake(async () => {
      expect(dismiss).not.toHaveBeenCalled();
    });

    await help.finish();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
