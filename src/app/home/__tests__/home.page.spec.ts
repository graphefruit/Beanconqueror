import { CUSTOM_ELEMENTS_SCHEMA, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  TranslateModule,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { NavRailComponent } from '../../../components/nav-rail/nav-rail.component';
import { BeanStore } from '../../../stores/beans/bean.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { accessibleName } from '../../../test-utils';
import { HomePage } from '../home.page';

const TEXTS = { en, de } as const;
type Language = keyof typeof TEXTS;

interface Entry {
  readonly finished: boolean;
}

const current = (): Entry => ({ finished: false });
const archived = (): Entry => ({ finished: true });

/**
 * The tab bar of the app: four sections, and a red mark with words for
 * screen readers on a tab whose section misses something to brew with. The
 * Ionic tabs need the router outlet of the app, so the tab bar renders as
 * plain elements here; e2e/a11y-tabs.spec.ts checks it in the browser.
 */
describe('HomePage tab bar', () => {
  let beans: WritableSignal<readonly Entry[]>;
  let preparations: WritableSignal<readonly Entry[]>;
  let mills: WritableSignal<readonly Entry[]>;
  let fixture: ComponentFixture<HomePage>;

  beforeEach(() => {
    beans = signal([current()]);
    preparations = signal([current()]);
    mills = signal([current()]);
    TestBed.overrideComponent(HomePage, {
      set: {
        imports: [TranslatePipe, NavRailComponent],
        schemas: [CUSTOM_ELEMENTS_SCHEMA],
      },
    });
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: BeanStore, useValue: { entries: beans } },
        { provide: PreparationStore, useValue: { entries: preparations } },
        { provide: MillStore, useValue: { entries: mills } },
      ],
    });
  });

  function open(language: Language = 'en'): HTMLElement {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, TEXTS[language]);
    translate.use(language);
    fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** A store hands out new entries, as after a save; the page follows. */
  function changed(
    store: WritableSignal<readonly Entry[]>,
    entries: readonly Entry[],
  ): void {
    store.set(entries);
    fixture.detectChanges();
  }

  function tabs(page: HTMLElement): HTMLElement[] {
    return [...page.querySelectorAll<HTMLElement>('ion-tab-button')];
  }

  /** The tabs by the names screen readers read. */
  function tabNames(page: HTMLElement): string[] {
    return tabs(page).map(accessibleName);
  }

  /** The tabs that show the red mark. */
  function marked(page: HTMLElement): string[] {
    return tabs(page)
      .filter((tab) => tab.querySelector('ion-badge'))
      .map((tab) => tab.getAttribute('tab'));
  }

  it('has the four main sections', () => {
    const page = open();

    expect(tabs(page).map((tab) => tab.getAttribute('tab'))).toEqual([
      'dashboard',
      'brews',
      'beans',
      'profile',
    ]);
    expect(tabNames(page)).toEqual(['Home', 'Brews', 'Beans', 'Profile']);
    expect(marked(page)).toEqual([]);
  });

  it('names the tabs with the glossary terms in German', () => {
    expect(tabNames(open('de'))).toEqual([
      'Home',
      'Brühungen',
      'Bohnen',
      'Profil',
    ]);
  });

  for (const language of ['en', 'de'] as const) {
    it(`says what a red mark means (${language})`, () => {
      beans.set([archived()]);
      preparations.set([archived()]);
      const texts = TEXTS[language];
      const hint = (key: string, tab: string) =>
        texts.A11Y[key as keyof typeof texts.A11Y].replace('{{tab}}', tab);

      const page = open(language);

      expect(tabNames(page)).toEqual([
        texts.NAV_HOME,
        texts.NAV_BREWS,
        hint('TAB_HINT_NO_BEAN', texts.NAV_BEANS),
        hint('TAB_HINT_NO_PREPARATION_OR_MILL', texts.NAV_PROFILE),
      ]);
      // The mark is shown; only its words are read.
      const badges = [...page.querySelectorAll('ion-badge')];
      expect(badges.length).toBe(2);
      for (const badge of badges) {
        expect(badge.getAttribute('aria-hidden')).toBe('true');
        expect(badge.getAttribute('color')).toBe('danger');
      }
    });
  }

  it('marks the profile while a preparation method or a grinder is missing', () => {
    preparations.set([]);
    mills.set([]);
    const page = open();
    expect(marked(page)).toEqual(['profile']);

    changed(preparations, [current()]);
    // Only the grinder is missing now, and the tab still says so.
    expect(marked(page)).toEqual(['profile']);

    changed(mills, [current()]);
    expect(marked(page)).toEqual([]);
    expect(tabNames(page)[3]).toBe('Profile');
  });

  it('marks the profile while only the preparation method is missing', () => {
    preparations.set([]);
    expect(marked(open())).toEqual(['profile']);
  });

  it('marks the beans while no bean is active and leaves the mark once one is added', () => {
    beans.set([archived()]);
    const page = open();
    expect(marked(page)).toEqual(['beans']);

    changed(beans, [archived(), current()]);
    expect(marked(page)).toEqual([]);
  });

  describe('at a large text size', () => {
    const root = document.documentElement;

    afterEach(() => root.style.removeProperty('font-size'));

    function hiddenLabels(page: HTMLElement): boolean[] {
      return [...page.querySelectorAll('ion-tab-button > ion-label')].map(
        (label) => label.classList.contains('visually-hidden'),
      );
    }

    it('shows the labels at the default text size', () => {
      root.style.fontSize = '16px';

      expect(hiddenLabels(open())).toEqual([false, false, false, false]);
    });

    it('shows only the icons and keeps the names for screen readers', () => {
      root.style.fontSize = '200%';
      beans.set([archived()]);

      const page = open();

      expect(hiddenLabels(page)).toEqual([true, true, true, true]);
      expect(tabNames(page)).toEqual([
        'Home',
        'Brews',
        en.A11Y.TAB_HINT_NO_BEAN.replace('{{tab}}', 'Beans'),
        'Profile',
      ]);
    });

    it('measures again when the window is laid out anew', () => {
      root.style.fontSize = '16px';
      const page = open();

      root.style.fontSize = '200%';
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(hiddenLabels(page)).toEqual([true, true, true, true]);

      root.style.fontSize = '16px';
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(hiddenLabels(page)).toEqual([false, false, false, false]);
    });

    it('measures again when Android passes on another text size', () => {
      root.style.fontSize = '16px';
      const page = open();

      root.style.fontSize = '200%';
      window.dispatchEvent(new Event('bqandroidtextzoom'));
      fixture.detectChanges();
      expect(hiddenLabels(page)).toEqual([true, true, true, true]);
    });
  });

  /** The links of the navigation rail that landscape tablets show instead. */
  function railLinks(page: HTMLElement): HTMLElement[] {
    return [...page.querySelectorAll<HTMLElement>('app-nav-rail a')];
  }

  it('gives the navigation rail the same sections and names as the tab bar', () => {
    beans.set([archived()]);
    const page = open();

    expect(railLinks(page).map(accessibleName)).toEqual(tabNames(page));
  });

  it('marks the section the tabs show as the current page of the rail', () => {
    const page = open();
    const current = () =>
      railLinks(page).map((link) => link.getAttribute('aria-current'));
    expect(current()).toEqual([null, null, null, null]);

    page
      .querySelector('ion-tabs')
      .dispatchEvent(
        Object.assign(new Event('ionTabsDidChange'), { tab: 'brews' }),
      );
    fixture.detectChanges();

    expect(current()).toEqual([null, 'page', null, null]);
  });
});
