import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeSettingsStore } from '../../../test-utils/fake-settings-store';
import { LoadBackupSheetComponent } from '../load-backup-sheet.component';
import {
  WELCOME_POPOVER_ID,
  WelcomePopoverComponent,
} from '../welcome-popover.component';

/** Text as a reader gets it: whitespace collapsed. */
function readable(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

const TRANSLATIONS = { en, de } as const;

for (const language of ['en', 'de'] as const) {
  describe(`WelcomePopoverComponent (${language})`, () => {
    let fixture: ComponentFixture<WelcomePopoverComponent>;
    let store: FakeSettingsStore;
    let dismiss: jasmine.Spy;
    let getTop: jasmine.Spy;
    let showMessage: jasmine.Spy;
    let addBean: jasmine.Spy;
    let addPreparation: jasmine.Spy;
    let addMill: jasmine.Spy;
    let unsubscribe: jasmine.Spy;
    let hardwareBack: () => void;
    let t: (key: string, params?: Record<string, unknown>) => string;

    beforeEach(async () => {
      store = new FakeSettingsStore();
      dismiss = jasmine.createSpy('dismiss');
      getTop = jasmine.createSpy('getTop').and.resolveTo(undefined);
      showMessage = jasmine.createSpy('showMessage').and.resolveTo();
      addBean = jasmine.createSpy('addBean').and.resolveTo();
      addPreparation = jasmine.createSpy('addPreparation').and.resolveTo();
      addMill = jasmine.createSpy('addMill').and.resolveTo();
      unsubscribe = jasmine.createSpy('unsubscribe');
      TestBed.configureTestingModule({
        imports: [WelcomePopoverComponent],
        providers: [
          provideTranslateService(),
          provideZonelessChangeDetection(),
          { provide: ModalController, useValue: { dismiss, getTop } },
          {
            provide: Platform,
            useValue: {
              backButton: {
                subscribeWithPriority: (_priority: number, run: () => void) => {
                  hardwareBack = run;
                  return { unsubscribe };
                },
              },
            },
          },
          { provide: SettingsStore, useValue: store },
          { provide: UIAlert, useValue: { showMessage } },
          { provide: UIBeanHelper, useValue: { addBean } },
          { provide: UIPreparationHelper, useValue: { addPreparation } },
          { provide: UIMillHelper, useValue: { addMill } },
          { provide: TabletLayoutService, useValue: { tablet: () => false } },
        ],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(language, TRANSLATIONS[language]);
      translate.use(language);
      t = (key, params) => String(translate.instant(key, params));
      fixture = TestBed.createComponent(WelcomePopoverComponent);
      document.body.appendChild(element());
      await fixture.whenStable();
    });

    afterEach(() => element().remove());

    function element(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    function buttons(): HTMLElement[] {
      return [...element().querySelectorAll<HTMLElement>('ion-button')];
    }

    function button(key: string): HTMLElement {
      return buttons().find((each) => readable(each) === t(key));
    }

    async function tap(target: HTMLElement): Promise<void> {
      target.click();
      for (let i = 0; i < 3; i++) {
        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve));
      }
    }

    /** An attribute Ionic hands on to the button inside, or keeps. */
    function said(host: Element | null, name: string): string | null {
      return (
        host?.getAttribute(name) ??
        host?.shadowRoot?.querySelector('button')?.getAttribute(name) ??
        null
      );
    }

    /** The focus, also on the button inside an Ionic button. */
    function focused(): Element | null {
      const active = document.activeElement;
      return active?.closest('ion-button') ?? active;
    }

    function heading(): string {
      return readable(element().querySelector('h1'));
    }

    it('offers three ways under one heading, "Set up" with what it sets up', () => {
      expect(element().querySelectorAll('h1').length).toBe(1);
      expect(heading()).toBe(t('WELCOME_PAGE_TITLE'));
      expect(readable(element().querySelector('.lead'))).toBe(
        t('WELCOME.LEAD'),
      );
      expect(buttons().map(readable)).toEqual([
        t('WELCOME.SET_UP'),
        t('WELCOME.LOAD_BACKUP'),
        t('WELCOME.LOOK_AROUND'),
      ]);
      // One main action; the hint is said with the button, not twice.
      expect(button('WELCOME.SET_UP').className).toContain('bq-primary');
      expect(button('WELCOME.LOAD_BACKUP').className).toContain('bq-secondary');
      expect(button('WELCOME.LOOK_AROUND').className).toContain('bq-text');
      expect(said(button('WELCOME.SET_UP'), 'aria-description')).toBe(
        t('WELCOME.SET_UP_HINT'),
      );
      expect(
        element().querySelector('app-button-hint')?.getAttribute('aria-hidden'),
      ).toBe('true');
      expect(
        element().querySelector('.hero')?.getAttribute('aria-hidden'),
      ).toBe('true');
      expect(element().querySelector('ion-header')).toBeNull();
    });

    it('leads through bean, preparation and grinder with the step said first', async () => {
      await tap(button('WELCOME.SET_UP'));

      for (const [index, key] of [
        'WELCOME_PAGE_BEAN_HEADLINE',
        'WELCOME_PAGE_PREPARATION_HEADLINE',
        'WELCOME_PAGE_MILL_HEADLINE',
      ].entries()) {
        const context = `step ${index + 1}`;
        expect(heading()).withContext(context).toBe(t(key));
        expect(document.activeElement)
          .withContext(context)
          .toBe(element().querySelector('h1'));
        // Back, then the position, then the heading.
        const order = [
          ...element().querySelectorAll('.back, .position, h1'),
        ].map((each) => (each.matches('h1') ? 'h1' : each.classList[0]));
        expect(order).withContext(context).toEqual(['back', 'position', 'h1']);
        expect(readable(element().querySelector('.position')))
          .withContext(context)
          .toBe(t('A11Y.STEP_OF', { step: index + 1, count: 3 }));
        expect(said(element().querySelector('.back'), 'aria-label')).toBe(
          t('BACK'),
        );
        expect(
          element().querySelector('.bar')?.getAttribute('aria-hidden'),
        ).toBe('true');
        expect(element().querySelectorAll('.bar i.on').length)
          .withContext(context)
          .toBe(index + 1);
        await tap(button('SKIP'));
      }

      expect(store.writes).toEqual([{ welcome_page_showed: true }]);
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        undefined,
        WELCOME_POPOVER_ID,
      );
    });

    it('opens the form of each step and leads on once it has closed', async () => {
      await tap(button('WELCOME.SET_UP'));
      await tap(button('WELCOME_PAGE_BEAN_ADD'));
      expect(addBean).toHaveBeenCalledOnceWith(true);
      expect(heading()).toBe(t('WELCOME_PAGE_PREPARATION_HEADLINE'));

      await tap(button('WELCOME_PAGE_PREPARATION_ADD'));
      expect(addPreparation).toHaveBeenCalledOnceWith(true);
      await tap(button('WELCOME_PAGE_MILL_ADD'));
      expect(addMill).toHaveBeenCalledOnceWith(true);

      expect(store.writes).toEqual([{ welcome_page_showed: true }]);
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('locks the buttons while the form of a step is open', async () => {
      let closeForm: () => void;
      addBean.and.returnValue(
        new Promise<void>((resolve) => (closeForm = resolve)),
      );
      await tap(button('WELCOME.SET_UP'));

      await tap(button('WELCOME_PAGE_BEAN_ADD'));
      for (const each of buttons()) {
        expect((each as HTMLElement & { disabled: boolean }).disabled)
          .withContext(readable(each))
          .toBeTrue();
      }

      closeForm();
      await tap(element());
      expect(heading()).toBe(t('WELCOME_PAGE_PREPARATION_HEADLINE'));
    });

    it('goes back a step, from the first one to the welcome on "Set up"', async () => {
      await tap(button('WELCOME.SET_UP'));
      await tap(button('SKIP'));

      await tap(element().querySelector('.back'));
      expect(heading()).toBe(t('WELCOME_PAGE_BEAN_HEADLINE'));

      await tap(element().querySelector('.back'));
      expect(heading()).toBe(t('WELCOME_PAGE_TITLE'));
      expect(focused()).toBe(button('WELCOME.SET_UP'));
      expect(store.writes).toEqual([]);
    });

    it('goes back a step with hardware back, never off the welcome', async () => {
      const modal = document.createElement('ion-modal');
      modal.appendChild(element());
      document.body.appendChild(modal);
      getTop.and.resolveTo(modal);
      try {
        hardwareBack();
        await tap(element());
        expect(heading()).toBe(t('WELCOME_PAGE_TITLE'));
        expect(dismiss).not.toHaveBeenCalled();

        await tap(button('WELCOME.SET_UP'));
        await tap(button('SKIP'));
        hardwareBack();
        await tap(element());
        expect(heading()).toBe(t('WELCOME_PAGE_BEAN_HEADLINE'));

        // A form on top handles it itself.
        getTop.and.resolveTo(document.createElement('ion-modal'));
        hardwareBack();
        await tap(element());
        expect(heading()).toBe(t('WELCOME_PAGE_BEAN_HEADLINE'));
      } finally {
        modal.remove();
      }
    });

    it('closes for good when looking around first', async () => {
      await tap(button('WELCOME.LOOK_AROUND'));

      expect(store.writes).toEqual([{ welcome_page_showed: true }]);
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('closes once a backup replaced the data', async () => {
      const open = spyOn(LoadBackupSheetComponent, 'open').and.resolveTo(true);

      await tap(button('WELCOME.LOAD_BACKUP'));

      expect(open).toHaveBeenCalledOnceWith(
        TestBed.inject(ModalController),
        false,
      );
      expect(store.writes).toEqual([{ welcome_page_showed: true }]);
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stays when no backup was loaded, back on its button', async () => {
      spyOn(LoadBackupSheetComponent, 'open').and.resolveTo(false);

      await tap(button('WELCOME.LOAD_BACKUP'));

      expect(store.writes).toEqual([]);
      expect(dismiss).not.toHaveBeenCalled();
      expect(heading()).toBe(t('WELCOME_PAGE_TITLE'));
      expect(focused()).toBe(button('WELCOME.LOAD_BACKUP'));
    });

    it('tells when the end of the welcome was not saved and closes all the same', async () => {
      store.fail = true;

      await tap(button('WELCOME.LOOK_AROUND'));

      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('focuses the title once the dialog is shown', async () => {
      const modal = document.createElement('ion-modal');
      document.body.appendChild(modal);
      try {
        const shown = TestBed.createComponent(WelcomePopoverComponent);
        modal.appendChild(shown.nativeElement);
        await shown.whenStable();
        // Whether a hidden Ionic modal takes a focus is up to the browser.
        const focus = spyOn(
          (shown.nativeElement as HTMLElement).querySelector('h1'),
          'focus',
        );
        expect(focus).not.toHaveBeenCalled();

        modal.dispatchEvent(new CustomEvent('ionModalDidPresent'));
        expect(focus).toHaveBeenCalledTimes(1);
      } finally {
        modal.remove();
      }
    });

    it('ends hardware back with the dialog', () => {
      fixture.destroy();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
  });
}
