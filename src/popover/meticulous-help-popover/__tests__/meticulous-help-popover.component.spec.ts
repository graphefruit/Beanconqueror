import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { UIAlert } from '../../../services/uiAlert';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { MeticulousHelpPopoverComponent } from '../meticulous-help-popover.component';

describe('MeticulousHelpPopoverComponent', () => {
  let dismiss: jasmine.Spy;
  let change: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let unsubscribe: jasmine.Spy;

  /** The second of the countdown, as the interval of the dialog runs it. */
  let second: () => void;
  let clearInterval: jasmine.Spy;

  beforeEach(() => {
    // Not jasmine.clock(): it cannot be installed over the timers other specs leave.
    spyOn(window, 'setInterval').and.callFake(((_handler: () => void) => {
      second = _handler;
      return 7;
    }) as typeof window.setInterval);
    clearInterval = spyOn(window, 'clearInterval');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    change = jasmine.createSpy('change').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    unsubscribe = jasmine.createSpy('unsubscribe');
    TestBed.configureTestingModule({
      imports: [MeticulousHelpPopoverComponent, TranslateModule.forRoot()],
      providers: [
        { provide: ModalController, useValue: { dismiss } },
        { provide: SettingsCommands, useValue: { change } },
        { provide: UIAlert, useValue: { showMessage } },
        {
          provide: Platform,
          useValue: {
            backButton: { subscribeWithPriority: () => ({ unsubscribe }) },
          },
        },
      ],
    });
  });

  function closeButton(_element: HTMLElement): HTMLIonButtonElement {
    return _element.querySelector('ion-button');
  }

  it('can be closed after 15 seconds, counting them down on the button', async () => {
    const fixture = TestBed.createComponent(MeticulousHelpPopoverComponent);
    const element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(closeButton(element).textContent).toMatch(/\D15\s*$/);
    expect(closeButton(element).disabled).toBeTrue();

    for (let i = 0; i < 14; i++) {
      second();
    }
    await fixture.whenStable();
    expect(closeButton(element).textContent).toMatch(/\D1\s*$/);
    expect(closeButton(element).disabled).toBeTrue();

    expect(clearInterval).not.toHaveBeenCalled();
    second();
    await fixture.whenStable();
    expect(closeButton(element).textContent?.trim()).toBe('CLOSE');
    expect(closeButton(element).disabled).toBeFalse();
    expect(clearInterval).toHaveBeenCalledOnceWith(7);
  });

  it('stops counting and lets the back button go with the dialog', () => {
    const fixture = TestBed.createComponent(MeticulousHelpPopoverComponent);

    fixture.destroy();

    expect(clearInterval).toHaveBeenCalledOnceWith(7);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('remembers that the help was shown before it closes', async () => {
    change.and.callFake(async () => {
      expect(dismiss).not.toHaveBeenCalled();
      return true;
    });
    const fixture = TestBed.createComponent(MeticulousHelpPopoverComponent);

    await fixture.componentInstance.finish();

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
    const fixture = TestBed.createComponent(MeticulousHelpPopoverComponent);

    await fixture.componentInstance.finish();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
