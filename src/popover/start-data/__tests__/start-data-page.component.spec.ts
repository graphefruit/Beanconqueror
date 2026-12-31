import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { AppLauncher } from '@capacitor/app-launcher';
import { AppLauncherWeb } from '@capacitor/app-launcher/dist/esm/web';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { lossRows, StartView } from '../../../stores/settings/start-data-rules';
import { StartDataPageComponent } from '../start-data-page.component';

/** Text as a reader gets it: whitespace collapsed. */
function readable(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

const TRANSLATIONS = { en, de } as const;
/** 4210 as each language writes it. */
const THOUSANDS = { en: '4,210', de: '4.210' } as const;

const LOSS: StartView = {
  kind: 'loss',
  rows: lossRows(
    { BEANS: 12, BREWS: 40, PREPARATION: 2, MILL: 1 },
    { BEANS: 312, BREWS: 4210, PREPARATION: 6, MILL: 1 },
  ),
  date: {
    kind: 'known',
    time: new Date(2026, 11, 12, 8, 14).getTime(),
    older: false,
  },
};

for (const language of ['en', 'de'] as const) {
  describe(`StartDataPageComponent (${language})`, () => {
    let fixture: ComponentFixture<StartDataPageComponent>;
    let view: ReturnType<typeof signal<StartView | undefined>>;
    let give: jasmine.Spy;
    let confirm: jasmine.Spy;
    let unsubscribe: jasmine.Spy;
    let system: 'ios' | 'android';
    let t: (key: string, params?: Record<string, unknown>) => string;

    beforeEach(async () => {
      give = jasmine.createSpy('give');
      confirm = jasmine.createSpy('confirm').and.resolveTo('NO');
      unsubscribe = jasmine.createSpy('unsubscribe');
      system = 'android';
      TestBed.configureTestingModule({
        imports: [StartDataPageComponent],
        providers: [
          provideTranslateService(),
          provideZonelessChangeDetection(),
          {
            provide: Platform,
            useValue: {
              is: (_name: string) => _name === system,
              backButton: {
                subscribeWithPriority: () => ({ unsubscribe }),
              },
            },
          },
          {
            provide: UIAlert,
            useValue: {
              showConfirmWithYesNoTranslation: confirm,
              showMessage: () => Promise.resolve(),
            },
          },
          { provide: UILog, useValue: { error: () => undefined } },
        ],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(language, TRANSLATIONS[language]);
      translate.use(language);
      t = (key, params) => translate.instant(key, params) as string;
      view = signal<StartView | undefined>(LOSS);
      fixture = TestBed.createComponent(StartDataPageComponent);
      fixture.componentRef.setInput('flow', { view, give });
      await fixture.whenStable();
    });

    function host(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    /** An attribute Ionic moves to the button in its shadow root. */
    function said(element: Element | null | undefined, name: string) {
      return (
        element?.getAttribute(name) ||
        element?.shadowRoot?.querySelector('button')?.getAttribute(name) ||
        null
      );
    }

    function button(text: string): HTMLElement {
      const found = [...host().querySelectorAll('ion-button')].find(
        (element) => readable(element) === text,
      );
      expect(found).withContext(text).toBeDefined();
      return found;
    }

    async function show(next: StartView): Promise<void> {
      view.set(next);
      await fixture.whenStable();
    }

    it('names what it found and when the backup was written', () => {
      expect(readable(host().querySelector('h1'))).toBe(
        t('START_DATA.LOSS_TITLE'),
      );
      expect(readable(host().querySelector('.sub'))).toContain(
        t('START_DATA.BACKUP_FROM', { date: '' }).trim(),
      );
      expect(readable(host().querySelector('.sub'))).toContain('08:14');
      expect(readable(host().querySelector('.sub'))).not.toContain(
        t('START_DATA.OLDER'),
      );
    });

    it('marks a backup older than the device, and one without a known date', async () => {
      await show({
        ...LOSS,
        date: { kind: 'known', time: 1, older: true },
      });
      expect(readable(host().querySelector('.sub'))).toContain(
        t('START_DATA.OLDER'),
      );

      await show({ ...LOSS, date: { kind: 'unknown' } });
      expect(readable(host().querySelector('.sub'))).toBe(
        t('START_DATA.DATE_UNKNOWN'),
      );
    });

    it('compares device and backup in a table with column and row heads, the higher numbers bold and said', () => {
      const table = host().querySelector('table');
      expect(readable(table.querySelector('caption'))).toBe(
        t('START_DATA.COMPARISON'),
      );
      expect(
        [...table.querySelectorAll('th[scope="col"]')].map(readable),
      ).toEqual([
        t('DATA_CORRUPTION_FOUND.COLUMN_ENTRIES'),
        t('DATA_CORRUPTION_FOUND.COLUMN_DEVICE'),
        t('DATA_CORRUPTION_FOUND.COLUMN_BACKUP'),
      ]);
      const rows = [...table.querySelectorAll('tbody tr')];
      expect(rows.map((row) => readable(row.querySelector('th')))).toEqual([
        t('NAV_BEANS'),
        t('NAV_BREWS'),
        t('NAV_PREPARATION'),
        t('NAV_MILL'),
      ]);
      expect(rows.map((row) => !!row.querySelector('.more'))).toEqual([
        true,
        true,
        true,
        false,
      ]);
      expect(readable(rows[0].querySelector('.more'))).toBe(
        `312, ${t('START_DATA.MORE')}`,
      );
      // Thousands are grouped as in the language of the app.
      expect(readable(rows[1].querySelector('.more'))).toBe(
        `${THOUSANDS[language]}, ${t('START_DATA.MORE')}`,
      );
    });

    it('shows a dash for each device number it could not count, said as unknown', async () => {
      await show({ ...LOSS, rows: lossRows(undefined, { BREWS: 3 }) });

      const cell = host().querySelector('tbody tr td');
      expect(cell.querySelector('[aria-hidden="true"]')?.textContent).toBe('–');
      expect(readable(cell.querySelector('.visually-hidden'))).toBe(
        t('DATA_BACKUP.COMPARE_DATE_UNKNOWN'),
      );
    });

    it('answers import or keep from the footer, each with what follows as its description', async () => {
      const footer = host().querySelector('ion-footer');
      const [importButton, keepButton] = [
        ...footer.querySelectorAll('ion-button'),
      ];
      expect(readable(importButton)).toBe(t('DATA_CORRUPTION_FOUND.IMPORT'));
      expect(said(importButton, 'aria-description')).toBe(
        t('START_DATA.IMPORT_HINT'),
      );
      expect(readable(keepButton)).toBe(t('START_DATA.KEEP'));
      expect(said(keepButton, 'aria-description')).toBe(
        t('START_DATA.KEEP_HINT'),
      );

      (importButton as HTMLElement).click();
      (keepButton as HTMLElement).click();
      expect(give.calls.allArgs()).toEqual([['import'], ['keep']]);
    });

    describe('on a 320 pt phone', () => {
      /** The foot is measured again a frame after the window or the text changed. */
      async function settle(): Promise<void> {
        window.dispatchEvent(new Event('resize'));
        for (let frame = 0; frame < 2; frame++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        await fixture.whenStable();
      }

      /** Table, sentences, buttons and the foot in reading order. */
      function order(): string[] {
        return [
          ...host().querySelectorAll(
            'table, .follow .hint, ion-button, ion-footer',
          ),
        ].map((element) =>
          element.tagName === 'TABLE'
            ? 'table'
            : element.tagName === 'ION-FOOTER'
              ? 'foot'
              : readable(element),
        );
      }

      const sentences = () => [
        `${t('START_DATA.IMPORT_LABEL')} ${t('START_DATA.IMPORT_HINT')}`,
        `${t('START_DATA.KEEP_LABEL')} ${t('START_DATA.KEEP_HINT')}`,
      ];

      beforeEach(async () => {
        spyOnProperty(window, 'innerWidth').and.returnValue(320);
        spyOnProperty(window, 'innerHeight').and.returnValue(502);
        await settle();
      });

      afterEach(async () => {
        host().style.fontSize = '';
        await settle();
      });

      it('keeps import and keep in the fixed foot at 100 %, what they do above it', () => {
        expect(order()).toEqual([
          'table',
          ...sentences(),
          t('START_DATA.UNSURE'),
          'foot',
          t('DATA_CORRUPTION_FOUND.IMPORT'),
          t('START_DATA.KEEP'),
        ]);
        expect(host().querySelector('ion-footer .hint')).toBeNull();
        expect(
          host().querySelector('.follow').getAttribute('aria-hidden'),
        ).toBe('true');
      });

      it('puts import and keep after what they do at 200 %, before the contact', async () => {
        host().style.fontSize = '32px';
        await settle();

        expect(order()).toEqual([
          'table',
          ...sentences(),
          t('DATA_CORRUPTION_FOUND.IMPORT'),
          t('START_DATA.KEEP'),
          t('START_DATA.UNSURE'),
        ]);
      });

      it('gives its steps the room of large text', async () => {
        await show({ kind: 'running', steps: ['backup'], current: 'backup' });
        expect(host().classList).not.toContain('bq-large');

        host().style.fontSize = '32px';
        await settle();

        expect(host().classList).toContain('bq-large');
      });
    });

    it('shows the contact text and writes to the support only when asked', async () => {
      // Capacitor loads the web plugin on the first call.
      await AppLauncher.canOpenUrl({ url: 'mailto:' });
      const openUrl = spyOn(AppLauncherWeb.prototype, 'openUrl').and.resolveTo({
        completed: true,
      });
      button(t('START_DATA.UNSURE')).click();
      await fixture.whenStable();

      expect(confirm).toHaveBeenCalledOnceWith(
        'DATA_CORRUPTION_FOUND.CONTACT',
        'START_DATA.UNSURE_TITLE',
        'INFO_HELP.EMAIL_SUPPORT',
        'CLOSE',
        true,
      );
      expect(openUrl).not.toHaveBeenCalled();

      confirm.and.resolveTo('YES');
      button(t('START_DATA.UNSURE')).click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      expect(openUrl).toHaveBeenCalledOnceWith({
        url: 'mailto:info@beanconqueror.com?subject=BeanConqueror',
      });
      expect(give).not.toHaveBeenCalled();
    });

    it('lists the steps of the import while it runs, and asks to keep the app open', async () => {
      await show({
        kind: 'running',
        steps: ['backup', 'replace'],
        current: 'replace',
      });

      expect(readable(host().querySelector('h1'))).toBe(
        t('DATA_BACKUP.RUNNING_TITLE'),
      );
      expect([...host().querySelectorAll('li')].map(readable)).toEqual([
        `${t('DATA_BACKUP.STEP_BACKUP')} ${t('DATA_BACKUP.IMPORT_STEP_STATE_DONE')}`,
        `${t('DATA_BACKUP.STEP_REPLACE')} ${t('DATA_BACKUP.IMPORT_STEP_STATE_RUNNING')}`,
      ]);
      expect(readable(host().querySelector('.hint'))).toBe(
        t('START_DATA.KEEP_OPEN'),
      );
      expect(host().querySelector('ion-footer')).toBeNull();
      expect(host().querySelectorAll('ion-button').length).toBe(0);
    });

    it('shows what the device holds after the import and offers the backup from before', async () => {
      await show({
        kind: 'done',
        titleKey: 'DATA_BACKUP.DONE_TITLE',
        asOf: new Date(2026, 11, 12, 8, 14).getTime(),
        counts: { BEANS: 312, BREWS: 4210, PREPARATION: 6, MILL: 3 },
        backedUp: true,
      });

      expect(readable(host().querySelector('h1'))).toBe(
        t('DATA_BACKUP.DONE_TITLE'),
      );
      expect(readable(host().querySelector('.sub'))).toContain('08:14');
      const list = host().querySelector('ul.counts');
      expect(list.getAttribute('aria-label')).toBe(t('START_DATA.ON_DEVICE'));
      expect([...list.querySelectorAll('li')].map(readable)).toEqual([
        `${t('NAV_BEANS')}312`,
        `${t('NAV_BREWS')}${THOUSANDS[language]}`,
        `${t('NAV_PREPARATION')}6`,
        `${t('NAV_MILL')}3`,
      ]);
      (host().querySelector('ion-item') as HTMLElement).click();
      button(t('NEXT')).click();
      expect(give.calls.allArgs()).toEqual([['previous'], ['next']]);
    });

    it('says when it is unknown how recent the data that came back is, without a way back', async () => {
      await show({
        kind: 'done',
        titleKey: 'START_DATA.BACK_TITLE',
        asOf: undefined,
        counts: { BEANS: 1, BREWS: 2, PREPARATION: 1, MILL: 1 },
        backedUp: false,
      });

      expect(readable(host().querySelector('h1'))).toBe(
        t('START_DATA.BACK_TITLE'),
      );
      expect(readable(host().querySelector('.sub'))).toBe(
        t('START_DATA.AS_OF', {
          date: t('DATA_BACKUP.COMPARE_DATE_UNKNOWN'),
        }),
      );
      expect(host().querySelector('ion-item')).toBeNull();
    });

    it('offers the data from before as the main way after a failed import, only when it was backed up', async () => {
      await show({
        kind: 'failed',
        messageKey: 'START_DATA.NOT_ROLLED_BACK',
        previous: true,
      });
      expect(readable(host().querySelector('h1'))).toBe(
        t('DATA_BACKUP.FAILED_TITLE'),
      );
      expect(readable(host().querySelector('.text'))).toBe(
        t('START_DATA.NOT_ROLLED_BACK'),
      );
      const [first, second] = [...host().querySelectorAll('ion-button')];
      expect(readable(first)).toBe(t('DATA_BACKUP.RESTORE_PREVIOUS'));
      expect(first.classList).toContain('bq-primary');
      expect(readable(second)).toBe(t('NEXT'));

      await show({
        kind: 'failed',
        messageKey: 'START_DATA.NOT_ROLLED_BACK_NO_BACKUP',
        previous: false,
      });
      const only = [...host().querySelectorAll('ion-button')];
      expect(only.map(readable)).toEqual([t('NEXT')]);
      expect(only[0].classList).toContain('bq-primary');
    });

    it('asks to start again or to choose a backup when the data cannot be read', async () => {
      const reload = spyOn(
        StartDataPageComponent.prototype as unknown as { reload(): void },
        'reload',
      );
      await show({ kind: 'unreadable', way: 'choose' });

      expect(readable(host().querySelector('h1'))).toBe(
        t('START_DATA.UNREADABLE_TITLE'),
      );
      expect(readable(host().querySelector('.text'))).toBe(
        t('START_DATA.UNREADABLE_TEXT'),
      );
      const choose = button(t('CHOOSE_BACKUP'));
      expect(said(choose, 'aria-description')).toBe(
        t('START_DATA.UNREADABLE_HINT'),
      );
      button(t('IOS_DATABASE_ISSUE_RELOAD_VIEW_BUTTON')).click();
      choose.click();
      expect(reload).toHaveBeenCalledTimes(1);
      expect(give.calls.allArgs()).toEqual([['choose']]);
    });

    it('offers only to load the page again the first time the database does not open', async () => {
      await show({ kind: 'unreadable', way: 'restart' });

      expect([...host().querySelectorAll('.text')].map(readable)).toEqual([
        t('START_DATA.UNREADABLE_TEXT'),
        t('START_DATA.UNREADABLE_AGAIN'),
      ]);
      expect([...host().querySelectorAll('ion-button')].map(readable)).toEqual([
        t('IOS_DATABASE_ISSUE_RELOAD_VIEW_BUTTON'),
      ]);
    });

    it('offers a new database when it does not open start after start', async () => {
      await show({ kind: 'unreadable', way: 'renew' });

      expect([...host().querySelectorAll('.text')].map(readable)).toEqual([
        t('START_DATA.UNREADABLE_TEXT'),
        t('START_DATA.UNREADABLE_AGAIN'),
      ]);
      const renew = button(t('START_DATA.RENEW'));
      expect(said(renew, 'aria-description')).toBe(t('START_DATA.RENEW_HINT'));
      renew.click();
      expect(give.calls.allArgs()).toEqual([['renew']]);
    });

    it('says how to save the backup when no database opens at all', async () => {
      await show({ kind: 'unreadable', way: 'rescue' });

      expect([...host().querySelectorAll('.text')].map(readable)).toEqual([
        t('START_DATA.UNREADABLE_TEXT'),
        t('START_DATA.UNREADABLE_AGAIN'),
      ]);
      const choose = button(t('CHOOSE_BACKUP'));
      expect(said(choose, 'aria-description')).toBe(
        t('START_DATA.RESCUE_HINT'),
      );
      choose.click();
      expect(give.calls.allArgs()).toEqual([['choose']]);
    });

    it('says how to keep photos and graphs as well on iOS, where the Files app shows them', async () => {
      system = 'ios';
      fixture = TestBed.createComponent(StartDataPageComponent);
      fixture.componentRef.setInput('flow', { view, give });

      await show({ kind: 'unreadable', way: 'rescue' });

      expect(said(button(t('CHOOSE_BACKUP')), 'aria-description')).toBe(
        t('START_DATA.RESCUE_HINT_IOS'),
      );
      // The names of the folder import and of the section with it.
      for (const key of ['FULL_IMPORT_FROM_DIRECTORY', 'SETTINGS_GROUP.DATA']) {
        expect(t('START_DATA.RESCUE_HINT_IOS')).toContain(t(key));
      }
    });

    it('asks to keep an older backup as well when the latest cannot be read, before the app is deleted', async () => {
      await show({ kind: 'unreadable', way: 'rescue', backupNotRead: true });

      expect(said(button(t('CHOOSE_BACKUP')), 'aria-description')).toBe(
        `${t('START_DATA.RESCUE_NOT_READ')} ${t('START_DATA.RESCUE_HINT')}`,
      );
    });

    it('shows the backup a new database starts with and what is lost, before it is deleted', async () => {
      await show({
        kind: 'renew',
        backup: {
          date: {
            kind: 'known',
            time: new Date(2026, 11, 22, 21, 30).getTime(),
            older: false,
          },
          counts: { BEANS: 312, BREWS: 4210, PREPARATION: 6, MILL: 3 },
        },
      });

      expect(readable(host().querySelector('h1'))).toBe(
        t('START_DATA.RENEW_TITLE'),
      );
      expect(readable(host().querySelector('.sub'))).toContain('21:30');
      expect([...host().querySelectorAll('.counts li')].map(readable)).toEqual([
        `${t('NAV_BEANS')}312`,
        `${t('NAV_BREWS')}${THOUSANDS[language]}`,
        `${t('NAV_PREPARATION')}6`,
        `${t('NAV_MILL')}3`,
      ]);
      expect([...host().querySelectorAll('.text')].map(readable)).toEqual([
        t('START_DATA.RENEW_TEXT'),
        t('START_DATA.RENEW_LOST'),
      ]);
      button(t('BACK')).click();
      button(t('START_DATA.RENEW_CONFIRM')).click();
      expect(give.calls.allArgs()).toEqual([['next'], ['delete']]);
      button(t('START_DATA.UNSURE')).click();
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('says when the date of that backup is not known, and when there is none', async () => {
      await show({
        kind: 'renew',
        backup: {
          date: { kind: 'unknown' },
          counts: { BEANS: 1, BREWS: 0, PREPARATION: 1, MILL: 1 },
        },
      });
      expect(readable(host().querySelector('.sub'))).toBe(
        t('START_DATA.DATE_UNKNOWN'),
      );

      await show({ kind: 'renew', backup: undefined });
      expect(host().querySelector('.counts')).toBeNull();
      expect([...host().querySelectorAll('.text')].map(readable)).toEqual([
        t('START_DATA.RENEW_TEXT_EMPTY'),
      ]);
    });

    it('focuses the title of each view it shows', async () => {
      await show({ kind: 'unreadable', way: 'choose' });
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();
      expect(document.activeElement?.textContent?.trim()).toBe(
        t('START_DATA.UNREADABLE_TITLE'),
      );
    });

    it('names the dialog after the title of each view it shows', async () => {
      // The page reuses its open modal; Ionic renders the dialog role in its shadow root.
      const modal = document.createElement('ion-modal');
      document.body.appendChild(modal);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      modal.appendChild(host());
      const dialog = modal.shadowRoot.querySelector('[role="dialog"]');
      dialog.setAttribute('aria-label', t('START_DATA.LOSS_TITLE'));
      try {
        for (const [next, title] of [
          [
            {
              kind: 'done',
              titleKey: 'DATA_BACKUP.DONE_TITLE',
              asOf: undefined,
              counts: { BEANS: 1, BREWS: 2, PREPARATION: 1, MILL: 1 },
              backedUp: false,
            },
            'DATA_BACKUP.DONE_TITLE',
          ],
          [
            {
              kind: 'failed',
              messageKey: 'START_DATA.NOT_ROLLED_BACK_NO_BACKUP',
              previous: false,
            },
            'DATA_BACKUP.FAILED_TITLE',
          ],
        ] as [StartView, string][]) {
          await show(next);
          await new Promise((resolve) => requestAnimationFrame(resolve));
          expect(dialog.getAttribute('aria-label')).toBe(t(title));
        }
      } finally {
        modal.remove();
      }
    });

    it('holds hardware back until the page is closed', () => {
      fixture.destroy();
      expect(unsubscribe).toHaveBeenCalled();
    });
  });
}
