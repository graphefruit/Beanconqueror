import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { Announcer } from '../../../services/a11y/announcer.service';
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
  let announce: jasmine.Spy;
  let translate: TranslateService;

  beforeEach(async () => {
    store = new FakeSettingsStore();
    dismiss = jasmine.createSpy('dismiss');
    hardwareBack = jasmine.createSpy('unsubscribe');
    enableTracking = jasmine.createSpy('enableTracking').and.resolveTo();
    disableTracking = jasmine.createSpy('disableTracking');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    announce = jasmine.createSpy('announce');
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
        { provide: Announcer, useValue: { announce } },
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
      en.WELCOME_PAGE_ACTIVATE_ANALYTICS_TITLE,
    );
    const paragraphs = [...page().querySelectorAll('p')].map((each) =>
      each.textContent.trim(),
    );
    expect(paragraphs.length).toBe(3);
    expect(paragraphs[0]).toMatch(/^We’d like to continuously improve/);
    expect(paragraphs[2]).toMatch(/feel free to contact us\.$/);
    expect(page().innerHTML).not.toContain('<br');

    translate.use('de');
    await fixture.whenStable();
    expect(page().querySelectorAll('p').length).toBe(3);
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
    // The page closes; the choice is said.
    expect(announce).toHaveBeenCalledOnceWith(en.ANALYTICS.ON);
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
    expect(announce).toHaveBeenCalledOnceWith(en.ANALYTICS.OFF);
  });

  it('does not track a yes that was not saved, tells so once and closes', async () => {
    store.fail = true;

    await fixture.componentInstance.answer(true);

    expect(enableTracking).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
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

  describe('layout', () => {
    /** The page on the screen with the tokens and safe areas of a phone. */
    function shown(): { column: HTMLElement; answers: HTMLElement } {
      const host = page();
      host.style.cssText = [
        '--bq-space-2: 8px',
        '--bq-space-4: 16px',
        '--bq-space-6: 24px',
        '--bq-space-8: 32px',
        '--bq-gutter: 16px',
        '--bq-pane-max-width: 600px',
        '--ion-safe-area-top: 47px',
        '--ion-safe-area-bottom: 34px',
      ].join(';');
      document.body.appendChild(host);
      return {
        column: host.querySelector<HTMLElement>('.column'),
        answers: host.querySelector<HTMLElement>('.answers'),
      };
    }

    afterEach(() => {
      page().remove();
      document.documentElement.classList.remove('bq-tablet');
    });

    it('counts the home indicator once: not in the column, nor in the page', () => {
      // The rule of every page in app.scss, which is not loaded in tests.
      const appRule = document.createElement('style');
      appRule.textContent = '.ion-page { padding-bottom: 34px; }';
      document.head.appendChild(appRule);
      try {
        const { column } = shown();
        page().classList.add('ion-page');
        expect(getComputedStyle(page()).paddingBottom).toBe('0px');
        expect(getComputedStyle(column).paddingTop).toBe('8px');
        expect(getComputedStyle(column).paddingBottom).toBe('24px');
      } finally {
        appRule.remove();
      }
    });

    it('puts the answers at the end on a phone', () => {
      const { column, answers } = shown();
      // Pushed down by an automatic margin, 24 below the text at least.
      expect(getComputedStyle(column).justifyContent).toBe('normal');
      expect(getComputedStyle(answers).paddingTop).toBe('24px');
    });

    it('centres a narrower column on a tablet, the answers below the text', () => {
      document.documentElement.classList.add('bq-tablet');
      const { column, answers } = shown();
      // The wider page edge of a tablet would narrow the words to 552.
      page().style.setProperty('--bq-gutter', '24px');
      expect(getComputedStyle(column).justifyContent).toBe('center');
      expect(getComputedStyle(column).maxWidth).toBe('600px');
      expect(getComputedStyle(column).paddingInlineStart).toBe('16px');
      expect(getComputedStyle(answers).marginTop).toBe('0px');
      expect(getComputedStyle(answers).paddingTop).toBe('32px');
    });
  });

  it('ends hardware back with the dialog', () => {
    fixture.destroy();
    expect(hardwareBack).toHaveBeenCalledTimes(1);
  });
});
