import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeSettingsStore } from '../../../test-utils/fake-settings-store';
import { PleaseActivateAnalyticsPopoverComponent } from '../please-activate-analytics-popover.component';

describe('PleaseActivateAnalyticsPopoverComponent', () => {
  let fixture: ComponentFixture<PleaseActivateAnalyticsPopoverComponent>;
  let hardwareBack: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let store: FakeSettingsStore;
  let enableTracking: jasmine.Spy;
  let disableTracking: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let steps: string[];

  beforeEach(async () => {
    jasmine.clock().install();
    hardwareBack = jasmine.createSpy('unsubscribe');
    dismiss = jasmine.createSpy('dismiss');
    store = new FakeSettingsStore();
    steps = [];
    enableTracking = jasmine
      .createSpy('enableTracking')
      .and.callFake(() => steps.push('track'));
    disableTracking = jasmine.createSpy('disableTracking');
    showMessage = jasmine
      .createSpy('showMessage')
      .and.callFake(() => steps.push('message'));
    TestBed.configureTestingModule({
      imports: [
        PleaseActivateAnalyticsPopoverComponent,
        TranslateModule.forRoot(),
      ],
      providers: [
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
        {
          provide: UIAnalytics,
          useValue: { disableTracking, enableTracking },
        },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => steps.push('spinner'),
            hideLoadingSpinner: () => steps.push('spinner hidden'),
            showMessage,
          },
        },
        { provide: UIBeanStorage, useValue: { getRawEntries: () => [{}] } },
        { provide: UIBrewStorage, useValue: { getRawEntries: () => [{}, {}] } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(PleaseActivateAnalyticsPopoverComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  function decline(): HTMLElement & { disabled: boolean } {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<
        HTMLElement & { disabled: boolean }
      >('ion-button'),
    ).find((button) => button.textContent.includes(en.DO_NOT_ACTIVE));
  }

  function label(): string {
    return decline().textContent.replace(/\s+/g, ' ').trim();
  }

  async function wait(seconds: number): Promise<void> {
    jasmine.clock().tick(seconds * 1000);
    await fixture.whenStable();
  }

  it('lets the user decline only after a countdown of ten seconds', async () => {
    expect(label()).toBe(`${en.DO_NOT_ACTIVE} - 10`);
    expect(decline().disabled).toBeTrue();

    await wait(9);
    expect(label()).toBe(`${en.DO_NOT_ACTIVE} - 1`);
    expect(decline().disabled).toBeTrue();

    await wait(1);
    expect(label()).toBe(en.DO_NOT_ACTIVE);
    expect(decline().disabled).toBeFalse();

    // The countdown has ended and stays at zero.
    await wait(5);
    expect(fixture.componentInstance.delayCounter()).toBe(0);
  });

  it('ends the countdown and hardware back with the dialog', async () => {
    await wait(3);
    fixture.destroy();
    expect(hardwareBack).toHaveBeenCalledTimes(1);

    const counter = fixture.componentInstance.delayCounter();
    jasmine.clock().tick(20000);
    expect(fixture.componentInstance.delayCounter()).toBe(counter);
  });

  it('names the counted beans and brews', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('discovered 1 beans and brewed 2');
  });

  it('saves a no and when it was asked in one write, then closes', async () => {
    await fixture.componentInstance.dontActivateAnalytics();
    expect(disableTracking).toHaveBeenCalled();
    expect(store.writes).toEqual([
      {
        matomo_analytics: false,
        matomo_analytics_last_question: jasmine.any(Number),
      },
    ]);
    expect(store.writes[0].matomo_analytics_last_question).toBeGreaterThan(0);
    expect(dismiss).toHaveBeenCalledWith(
      { dismissed: true },
      undefined,
      PleaseActivateAnalyticsPopoverComponent.POPOVER_ID,
    );
  });

  it('saves a yes in one write, tracks after that, then closes', async () => {
    await fixture.componentInstance.understoodAnalytics();
    expect(store.writes).toEqual([
      {
        matomo_analytics: true,
        matomo_analytics_last_question: jasmine.any(Number),
      },
    ]);
    expect(steps).toEqual(['spinner', 'spinner hidden', 'track']);
    expect(showMessage).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalled();
  });

  it('does not track a yes that was not saved and tells so after the spinner', async () => {
    store.fail = true;

    await fixture.componentInstance.understoodAnalytics();

    expect(enableTracking).not.toHaveBeenCalled();
    expect(steps).toEqual(['spinner', 'spinner hidden', 'message']);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(dismiss).toHaveBeenCalled();
  });
});
