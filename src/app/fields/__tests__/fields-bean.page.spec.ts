import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import { Settings } from '../../../classes/settings/settings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { withPatch } from '../../../stores/settings/settings-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FieldsBeanPage } from '../fields-bean.page';

describe('FieldsBeanPage', () => {
  const route = { snapshot: { data: {} as Record<string, unknown> } };
  let settings: ReturnType<typeof signal<Settings>>;
  let change: jasmine.Spy;
  let fixture: ComponentFixture<FieldsBeanPage>;

  beforeEach(() => {
    route.snapshot.data = {};
    settings = signal(new Settings());
    change = jasmine.createSpy('change').and.callFake((patch: object) => {
      settings.set(withPatch(settings(), patch) as Settings);
      return Promise.resolve(true);
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
        { provide: UIAlert, useValue: {} },
        {
          provide: UIToast,
          useValue: { showInfoToast: () => Promise.resolve() },
        },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: ModalController, useValue: {} },
        { provide: BeanStore, useValue: { entries: signal([]) } },
        { provide: BeanUsageStore, useValue: { usage: signal(new Map()) } },
        { provide: ActivatedRoute, useValue: route },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(false), tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(data: Record<string, unknown>): Promise<HTMLElement> {
    route.snapshot.data = data;
    fixture = TestBed.createComponent(FieldsBeanPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const tab = (element: HTMLElement) =>
    words(element.querySelector('app-detail-head [aria-checked=true]'));
  const press = async (element: HTMLElement, label: string) => {
    [...element.querySelectorAll<HTMLElement>('app-detail-head [role=radio]')]
      .find((each) => words(each) === label)
      ?.click();
    await fixture.whenStable();
  };

  it('says whose fields they are, and opens at the tab of its route', async () => {
    const form = await render({ tab: 'form' });
    expect(words(form.querySelector('h1'))).toBe(de.FIELDS_TITLE);
    expect(words(form.querySelector('app-detail-head h2'))).toBe(
      de.BEAN_DETAIL_TITLE,
    );
    expect(words(form.querySelector('app-detail-head'))).toContain(
      de.FIELDS_BEAN_FOR_ALL,
    );
    expect(tab(form)).toBe(de.FIELDS_TAB_FORM);
    expect(form.querySelector('app-bean-field-list')).not.toBeNull();
    expect(form.querySelector('app-bean-card-levels')).toBeNull();
    expect(form.querySelector('ion-back-button')?.defaultHref).toBe(
      '/home/profile/fields',
    );

    await press(form, de.FIELDS_TAB_CARD);
    expect(form.querySelector('app-bean-field-list')).toBeNull();
    expect(form.querySelector('app-bean-card-levels')).not.toBeNull();
    // Nothing that is stored is changed by looking at it.
    expect(change).not.toHaveBeenCalled();
  });

  it('opens at the card from the list of the beans and goes back to it', async () => {
    const element = await render({ tab: 'card', back: '/home/beans' });

    expect(tab(element)).toBe(de.FIELDS_TAB_CARD);
    // The card comes before the values in its views.
    expect(
      element
        .querySelector('app-bean-card-levels')
        ?.firstElementChild?.tagName.toLowerCase(),
    ).toBe('app-bean-card-preview');
    expect(element.querySelector('ion-back-button')?.defaultHref).toBe(
      '/home/beans',
    );
  });

  it('puts a switched field in its place once the tab or the page is opened again', async () => {
    const element = await render({ tab: 'form' });
    const last = () =>
      [...element.querySelectorAll('app-toggle-list')]
        .at(-1)
        ?.querySelector('ion-item[id$="-cost"]');
    const off = async () => {
      element
        .querySelector('ion-item[id$="-cost"] ion-toggle')
        ?.dispatchEvent(
          new CustomEvent('ionChange', { detail: { checked: false } }),
        );
      await fixture.whenStable();
    };
    await off();
    expect(last()).toBeNull();
    fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();
    expect(last()).not.toBeNull();

    settings.set(new Settings());
    await fixture.whenStable();
    await off();
    expect(last()).toBeNull();
    await press(element, de.FIELDS_TAB_CARD);
    await press(element, de.FIELDS_TAB_FORM);
    expect(last()).not.toBeNull();
  });
});
