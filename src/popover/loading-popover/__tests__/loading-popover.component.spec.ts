import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { AppEvent } from '../../../classes/appEvent/appEvent';
import { AppEventType } from '../../../enums/appEvent/appEvent';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
import { ShareService } from '../../../services/shareService/share-service.service';
import { LoadingPopoverComponent } from '../loading-popover.component';

describe('LoadingPopoverComponent', () => {
  let fixture: ComponentFixture<LoadingPopoverComponent>;
  let modalController: jasmine.SpyObj<ModalController>;
  let shareService: jasmine.SpyObj<ShareService>;

  function create(inputs: Record<string, unknown>): HTMLElement {
    fixture = TestBed.createComponent(LoadingPopoverComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    modalController = jasmine.createSpyObj<ModalController>('ModalController', [
      'dismiss',
    ]);
    modalController.dismiss.and.resolveTo(true);
    shareService = jasmine.createSpyObj<ShareService>('ShareService', [
      'shareLogs',
    ]);
    shareService.shareLogs.and.resolveTo();
    TestBed.configureTestingModule({
      imports: [LoadingPopoverComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: modalController },
        { provide: ShareService, useValue: shareService },
      ],
    });
  });

  it('shows progress messages sent from outside Angular without zone.js', async () => {
    const element = create({ message: 'Reading the label' });
    expect(element.textContent).toContain('Reading the label');

    TestBed.inject(EventQueueService).dispatch(
      new AppEvent(
        AppEventType.UPDATE_LOADING_SPINNER_MESSAGE,
        'Found roaster',
      ),
    );
    await fixture.whenStable();

    expect(element.textContent).toContain('Found roaster');
    expect(element.textContent).not.toContain('Reading the label');
  });

  it('stops listening for messages once closed', () => {
    create({ message: 'Reading the label' });
    const shown = fixture.nativeElement as HTMLElement;
    fixture.destroy();

    TestBed.inject(EventQueueService).dispatch(
      new AppEvent(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE, 'Late'),
    );

    expect(shown.textContent).not.toContain('Late');
  });

  it('offers cancel and logs only after the timeout', async () => {
    jasmine.clock().install();
    try {
      const element = create({
        message: 'Connecting',
        showDismissAfterSpecificTimeout: true,
        dismissTimeoutInMilliseconds: 5000,
      });
      jasmine.clock().tick(4999);
      await fixture.whenStable();
      expect(element.querySelectorAll('ion-button').length).toBe(0);

      jasmine.clock().tick(1);
      await fixture.whenStable();
      const buttons = element.querySelectorAll('ion-button');
      expect(buttons.length).toBe(2);

      (buttons[0] as HTMLElement).click();
      expect(modalController.dismiss.calls.allArgs()).toEqual([
        [{ dismissed: true }],
      ]);
      (buttons[1] as HTMLElement).click();
      expect(shareService.shareLogs.calls.count()).toBe(1);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('hides the logs button when asked and clears the timer on close', async () => {
    jasmine.clock().install();
    try {
      const element = create({
        message: 'Connecting',
        showDismissAfterSpecificTimeout: true,
        dismissTimeoutInMilliseconds: 100,
        showLogs: false,
      });
      jasmine.clock().tick(100);
      await fixture.whenStable();
      expect(element.querySelectorAll('ion-button').length).toBe(1);

      const other = create({
        message: 'Connecting',
        showDismissAfterSpecificTimeout: true,
        dismissTimeoutInMilliseconds: 100,
      });
      fixture.destroy();
      jasmine.clock().tick(100);
      expect(other.querySelectorAll('ion-button').length).toBe(0);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('never offers cancel without the timeout option', async () => {
    jasmine.clock().install();
    try {
      const element = create({ message: 'Saving' });
      jasmine.clock().tick(60000);
      await fixture.whenStable();
      expect(element.querySelectorAll('ion-button').length).toBe(0);
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
