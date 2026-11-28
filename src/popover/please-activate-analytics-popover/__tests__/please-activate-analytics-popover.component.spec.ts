import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { PleaseActivateAnalyticsPopoverComponent } from '../please-activate-analytics-popover.component';

describe('PleaseActivateAnalyticsPopoverComponent', () => {
  let fixture: ComponentFixture<PleaseActivateAnalyticsPopoverComponent>;
  let hardwareBack: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let saved: Settings[];
  let stored: Settings;

  beforeEach(async () => {
    jasmine.clock().install();
    hardwareBack = jasmine.createSpy('unsubscribe');
    dismiss = jasmine.createSpy('dismiss');
    saved = [];
    stored = new Settings();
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
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => stored,
            saveSettings: (settings: Settings) => {
              saved.push({ ...settings } as Settings);
              return Promise.resolve();
            },
          },
        },
        {
          provide: UIAnalytics,
          useValue: {
            disableTracking: () => undefined,
            enableTracking: () => Promise.resolve(),
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => undefined,
          },
        },
        { provide: UIBeanStorage, useValue: { getAllEntries: () => [{}] } },
        { provide: UIBrewStorage, useValue: { getAllEntries: () => [{}, {}] } },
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

  it('saves a no and when it was asked, then closes', async () => {
    await fixture.componentInstance.dontActivateAnalytics();
    expect(saved[0].matomo_analytics).toBeFalse();
    expect(saved.at(-1).matomo_analytics_last_question).toBeGreaterThan(0);
    expect(dismiss).toHaveBeenCalledWith(
      { dismissed: true },
      undefined,
      PleaseActivateAnalyticsPopoverComponent.POPOVER_ID,
    );
  });

  it('saves a yes, then closes', async () => {
    await fixture.componentInstance.understoodAnalytics();
    expect(saved[0].matomo_analytics).toBeTrue();
    expect(dismiss).toHaveBeenCalled();
  });
});
