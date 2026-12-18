import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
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
  let translate: TranslateService;

  beforeEach(async () => {
    hardwareBack = jasmine.createSpy('unsubscribe');
    dismiss = jasmine.createSpy('dismiss');
    store = new FakeSettingsStore();
    enableTracking = jasmine.createSpy('enableTracking').and.resolveTo();
    disableTracking = jasmine.createSpy('disableTracking');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [PleaseActivateAnalyticsPopoverComponent],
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
        {
          provide: UIAnalytics,
          useValue: { disableTracking, enableTracking },
        },
        { provide: UIAlert, useValue: { showMessage } },
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('de', de);
    translate.use('en');
    fixture = TestBed.createComponent(PleaseActivateAnalyticsPopoverComponent);
    fixture.componentRef.setInput('beans', 1);
    fixture.componentRef.setInput('brews', 4210);
    await fixture.whenStable();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** What a screen reader says for each tile. */
  function tiles(): string[] {
    return [...page().querySelectorAll('[role="list"] > li')].map(
      (each) =>
        each.querySelector('.visually-hidden')?.textContent.trim() ?? '',
    );
  }

  it('lets the user decline right away, alike to activating', () => {
    const buttons = [
      ...page().querySelectorAll<HTMLElement & { disabled: boolean }>(
        'ion-button',
      ),
    ];
    expect(buttons.map((each) => each.textContent.trim())).toEqual([
      en.DO_NOT_ACTIVE,
      en.ACTIVATE,
    ]);
    for (const button of buttons) {
      expect(button.disabled).toBeFalsy();
      expect(button.getAttribute('fill')).toBe('outline');
      expect(button.hasAttribute('color')).toBeFalse();
    }
  });

  it('shows the journey, the beans and brews as a list, the text and where to change it', () => {
    expect(page().querySelector('h1')?.textContent.trim()).toBe(
      en.ANALYTICS.REMINDER_TITLE,
    );
    expect(tiles()).toEqual(['1 Bean', '4,210 Brews']);
    const text = [...page().querySelectorAll('p')].map((each) =>
      each.textContent.trim(),
    );
    expect(text).toEqual([
      en.ANALYTICS.REMINDER_SHARE,
      en.ANALYTICS.REMINDER_PRIVACY,
      en.ANALYTICS.CHANGE_LATER,
    ]);
  });

  it('keeps the name of the app from being hyphenated', async () => {
    for (const [language, text] of [
      ['en', en.ANALYTICS.REMINDER_PRIVACY],
      ['de', de.ANALYTICS.REMINDER_PRIVACY],
    ] as const) {
      translate.use(language);
      await fixture.whenStable();
      const privacy = [...page().querySelectorAll('p')][1];
      expect(privacy.textContent).withContext(language).toBe(text);
      const name = privacy.querySelector<HTMLElement>('.name');
      expect(name?.textContent).toBe('BeanConqueror');
      expect(getComputedStyle(name).hyphens).toBe('manual');
    }
  });

  it('writes the numbers with the grouping of the app language', async () => {
    translate.use('de');
    await fixture.whenStable();

    expect(tiles()).toEqual(['1 Bohne', '4.210 Brühungen']);
  });

  it('saves a no and when it was asked in one write, then closes', async () => {
    await fixture.componentInstance.answer(false);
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

  it('saves a yes in one write and tracks after that, then closes', async () => {
    await fixture.componentInstance.answer(true);
    expect(store.writes).toEqual([
      {
        matomo_analytics: true,
        matomo_analytics_last_question: jasmine.any(Number),
      },
    ]);
    expect(enableTracking).toHaveBeenCalled();
    expect(showMessage).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalled();
  });

  it('does not track a yes that was not saved and tells so', async () => {
    store.fail = true;

    await fixture.componentInstance.answer(true);

    expect(enableTracking).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(dismiss).toHaveBeenCalled();
  });

  it('takes one answer and locks both while it is saved', async () => {
    const first = fixture.componentInstance.answer(true);
    const second = fixture.componentInstance.answer(false);
    await fixture.whenStable();

    for (const button of page().querySelectorAll<
      HTMLElement & { disabled: boolean }
    >('ion-button')) {
      expect(button.disabled).toBeTrue();
    }
    await Promise.all([first, second]);
    expect(store.writes.length).toBe(1);
    expect(disableTracking).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('focuses the title once the dialog is shown', () => {
    const modal = document.createElement('ion-modal');
    modal.appendChild(page());
    document.body.appendChild(modal);
    // Whether a hidden Ionic modal takes a focus is up to the browser.
    const focus = spyOn(page().querySelector('h1'), 'focus');
    try {
      document.body.dispatchEvent(new CustomEvent('ionModalDidPresent'));
      expect(focus).not.toHaveBeenCalled();
      modal.dispatchEvent(new CustomEvent('ionModalDidPresent'));
      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      modal.remove();
    }
  });

  it('lays out as the page of the question, the home indicator counted once', () => {
    expect(page().classList).toContain('analytics-page');
  });

  it('ends hardware back with the dialog', () => {
    fixture.destroy();
    expect(hardwareBack).toHaveBeenCalledTimes(1);
  });
});
