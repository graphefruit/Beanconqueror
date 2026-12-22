import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { LogTextComponent } from '../../../app/info/log/log-text/log-text.component';
import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { FilesystemErrorPopoverComponent } from '../filesystem-error-popover.component';

describe('FilesystemErrorPopoverComponent', () => {
  it('opens the log to copy it, and waits until it is closed', async () => {
    let closeLog: () => void = () => undefined;
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: () => new Promise<void>((resolve) => (closeLog = resolve)),
    };
    const create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { create } },
      ],
    });
    const fixture = TestBed.createComponent(FilesystemErrorPopoverComponent);
    await fixture.whenStable();

    let closed = false;
    const copying = fixture.componentInstance
      .copyLogfiles()
      .then(() => (closed = true));
    await new Promise((resolve) => setTimeout(resolve));

    expect(create).toHaveBeenCalledOnceWith({ component: LogTextComponent });
    expect(modal.present).toHaveBeenCalled();
    expect(closed).toBeFalse();
    closeLog();
    await copying;
    expect(closed).toBeTrue();
  });

  for (const language of ['en', 'de'] as const) {
    it(`names the causes and the way to the support in ${language}`, async () => {
      TestBed.configureTestingModule({
        providers: [
          provideTranslateService(),
          { provide: ModalController, useValue: {} },
        ],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(language, { en, de }[language]);
      translate.use(language);
      const t = (key: string) => translate.instant(key) as string;
      const fixture = TestBed.createComponent(FilesystemErrorPopoverComponent);
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('h1')?.textContent?.trim()).toBe(
        t('START_ERROR.TITLE'),
      );
      expect(
        [...element.querySelectorAll('li')].map((item) =>
          item.textContent?.trim(),
        ),
      ).toEqual([
        t('START_ERROR.CAUSE_DELETED'),
        t('START_ERROR.CAUSE_STORAGE'),
        t('START_ERROR.CAUSE_HICCUP'),
        t('START_ERROR.CAUSE_DAMAGED'),
      ]);
      expect(element.textContent).not.toContain('START_ERROR.');
      expect(element.querySelector('ion-button')?.textContent?.trim()).toBe(
        t('START_ERROR.COPY_LOGS'),
      );
    });
  }
});
