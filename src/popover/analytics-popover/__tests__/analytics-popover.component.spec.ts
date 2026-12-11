import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeSettingsStore } from '../../../test-utils/fake-settings-store';
import { AnalyticsPopoverComponent } from '../analytics-popover.component';

describe('AnalyticsPopoverComponent', () => {
  let fixture: ComponentFixture<AnalyticsPopoverComponent>;
  let store: FakeSettingsStore;
  let dismiss: jasmine.Spy;
  let hardwareBack: jasmine.Spy;
  let enableTracking: jasmine.Spy;
  let disableTracking: jasmine.Spy;
  let showMessage: jasmine.Spy;

  beforeEach(async () => {
    store = new FakeSettingsStore();
    dismiss = jasmine.createSpy('dismiss');
    hardwareBack = jasmine.createSpy('unsubscribe');
    enableTracking = jasmine.createSpy('enableTracking').and.resolveTo();
    disableTracking = jasmine.createSpy('disableTracking');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [AnalyticsPopoverComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: () => ({ unsubscribe: hardwareBack }),
            },
          },
        },
        { provide: SettingsStore, useValue: store },
        { provide: UIAnalytics, useValue: { enableTracking, disableTracking } },
        { provide: UIAlert, useValue: { showMessage } },
      ],
    });
    fixture = TestBed.createComponent(AnalyticsPopoverComponent);
    await fixture.whenStable();
  });

  it('saves a yes and when it was asked, tracks, then closes', async () => {
    await fixture.componentInstance.finish();

    expect(store.writes).toEqual([
      {
        matomo_analytics: true,
        matomo_analytics_last_question: jasmine.any(Number),
      },
    ]);
    expect(enableTracking).toHaveBeenCalled();
    expect(showMessage).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledWith(
      { dismissed: true },
      undefined,
      AnalyticsPopoverComponent.POPOVER_ID,
    );
  });

  it('saves a no and stops tracking', async () => {
    await fixture.componentInstance.dontActivate();

    expect(store.writes).toEqual([
      {
        matomo_analytics: false,
        matomo_analytics_last_question: jasmine.any(Number),
      },
    ]);
    expect(disableTracking).toHaveBeenCalled();
    expect(enableTracking).not.toHaveBeenCalled();
  });

  it('does not track a yes that was not saved, tells so once and closes', async () => {
    store.fail = true;

    await fixture.componentInstance.finish();

    expect(enableTracking).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(dismiss).toHaveBeenCalled();
  });

  it('ends hardware back with the dialog', () => {
    fixture.destroy();
    expect(hardwareBack).toHaveBeenCalledTimes(1);
  });
});
