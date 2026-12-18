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
import { AnalyticsPopoverComponent } from '../analytics-popover.component';

describe('AnalyticsPopoverComponent', () => {
  let fixture: ComponentFixture<AnalyticsPopoverComponent>;
  let store: FakeSettingsStore;
  let dismiss: jasmine.Spy;
  let hardwareBack: jasmine.Spy;
  let enableTracking: jasmine.Spy;
  let disableTracking: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let translate: TranslateService;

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
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('de', de);
    translate.use('en');
    fixture = TestBed.createComponent(AnalyticsPopoverComponent);
    await fixture.whenStable();
  });

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the title as the heading of the page and the text in paragraphs', async () => {
    expect(page().querySelector('h1')?.textContent.trim()).toBe(
      en.ANALYTICS_INFORMATION_TITLE,
    );
    const paragraphs = [...page().querySelectorAll('p')].map((each) =>
      each.textContent.trim(),
    );
    expect(paragraphs.length).toBe(6);
    expect(paragraphs[0]).toBe(
      'As you know, the security of your data and your privacy is our top priority.',
    );
    expect(page().innerHTML).not.toContain('<br');

    translate.use('de');
    await fixture.whenStable();
    expect(page().querySelectorAll('p').length).toBe(7);
  });

  it('offers both answers alike, no first', () => {
    const buttons = [...page().querySelectorAll('ion-button')];
    expect(buttons.map((each) => each.textContent.trim())).toEqual([
      en.DO_NOT_ACTIVE,
      en.ACTIVATE,
    ]);
    for (const button of buttons) {
      expect(button.getAttribute('fill')).toBe('outline');
      expect(button.hasAttribute('color')).toBeFalse();
      expect(button.className).toContain('bq-secondary');
    }
  });

  it('saves a yes and when it was asked, tracks, then closes', async () => {
    await fixture.componentInstance.answer(true);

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
    await fixture.componentInstance.answer(false);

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

  it('ends hardware back with the dialog', () => {
    fixture.destroy();
    expect(hardwareBack).toHaveBeenCalledTimes(1);
  });
});
