import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { AnalyticsConsentSheetComponent } from '../analytics-consent-sheet.component';

describe('AnalyticsConsentSheetComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  it('asks with the text of the question, "Activate" first, and closes with the answer', async () => {
    const fixture = TestBed.createComponent(AnalyticsConsentSheetComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);

    expect(element.querySelector('h1')?.textContent.trim()).toBe(
      en.ANALYTICS.TURN_ON_TITLE,
    );
    expect(element.querySelectorAll('p').length).toBe(6);
    expect(element.innerHTML).not.toContain('<br');
    const [activate, cancel] = [
      ...element.querySelectorAll<HTMLElement>('ion-button'),
    ];
    expect(activate.textContent.trim()).toBe(en.ACTIVATE);
    expect(activate.className).toContain('bq-primary');
    expect(cancel.textContent.trim()).toBe(en.CANCEL);
    // A block button keeps a limited width in the middle on a tablet.
    expect(activate.hasAttribute('expand')).toBeFalse();
    expect(cancel.hasAttribute('expand')).toBeFalse();

    cancel.click();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    activate.click();
    expect(dismiss).toHaveBeenCalledWith(undefined, 'consented');
  });

  it('keeps the home indicator clear through the page, as a sheet has nothing else', async () => {
    const appRule = document.createElement('style');
    appRule.textContent = '.ion-page { padding-bottom: 34px; }';
    document.head.appendChild(appRule);
    const fixture = TestBed.createComponent(AnalyticsConsentSheetComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    element.classList.add('ion-page');
    document.body.appendChild(element);
    try {
      expect(getComputedStyle(element).paddingBottom).toBe('34px');
    } finally {
      element.remove();
      appRule.remove();
    }
  });

  it('resolves true only for "Activate"', async () => {
    const onWillDismiss = jasmine.createSpy('onWillDismiss');
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss,
    };
    const modalController = {
      create: jasmine.createSpy('create').and.resolveTo(modal),
    } as unknown as ModalController;

    onWillDismiss.and.resolveTo({ role: 'consented' });
    expect(
      await AnalyticsConsentSheetComponent.ask(modalController, false),
    ).toBeTrue();
    for (const role of ['cancel', 'backdrop', 'gesture', undefined]) {
      onWillDismiss.and.resolveTo({ role });
      expect(await AnalyticsConsentSheetComponent.ask(modalController, true))
        .withContext(String(role))
        .toBeFalse();
    }
  });
});
