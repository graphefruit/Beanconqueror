import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { Settings } from '../../../../classes/settings/settings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIToast } from '../../../../services/uiToast';
import { BeanFieldKey } from '../../../../stores/beans/bean-field-rows-rules';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { withPatch } from '../../../../stores/settings/settings-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { provideSettingsEditor } from '../../../parameter/custom-parameter-editor';
import { CardLevelSheetComponent } from '../../../ui/card-level-sheet/card-level-sheet.component';
import {
  BeanFieldSheetComponent,
  ON_CARD_ROLE,
} from '../../bean-field-sheet/bean-field-sheet.component';
import { BeanFieldListComponent } from '../bean-field-list.component';

@Component({
  imports: [BeanFieldListComponent],
  providers: [provideSettingsEditor()],
  template: `<app-bean-field-list [opening]="opening()" />`,
})
class HostComponent {
  public readonly opening = signal(0);
}

describe('BeanFieldListComponent', () => {
  let change: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let announce: jasmine.Spy;
  let create: jasmine.Spy;
  let settings: ReturnType<typeof signal<Settings>>;
  let fixture: ComponentFixture<HostComponent>;
  /** What the next sheet closes with. */
  let role: string | undefined;

  beforeEach(() => {
    settings = signal(new Settings());
    role = undefined;
    change = jasmine.createSpy('change').and.callFake((patch: object) => {
      settings.set(withPatch(settings(), patch) as Settings);
      return Promise.resolve(true);
    });
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    announce = jasmine.createSpy('announce');
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        querySelector: () => null,
        onWillDismiss: () => {
          const closed = { role };
          role = undefined;
          return Promise.resolve(closed);
        },
      }),
    );
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { create } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: Announcer, useValue: { announce } },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(false), tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.setTranslation('en', en);
    translate.use('de');
  });

  async function render(
    form: Partial<Record<BeanFieldKey, boolean>> = {},
  ): Promise<void> {
    settings.set(
      withPatch(new Settings(), { bean_manage_parameters: form }) as Settings,
    );
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  }

  const element = () => fixture.nativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const heads = () => [...element().querySelectorAll('h2')].map(words);
  const row = (key: string) =>
    element().querySelector<HTMLElement>(`ion-item[id$="-${key}"]`);
  const toggle = (key: string) =>
    row(key)?.querySelector<HTMLIonToggleElement>('ion-toggle');
  /** The heading of the section the row stands in. */
  const headOf = (key: string) =>
    words(row(key)?.closest('app-toggle-list')?.previousElementSibling);
  const press = async (key: string, checked: boolean) => {
    toggle(key)?.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked } }),
    );
    await fixture.whenStable();
  };
  const search = async (value: string) => {
    element()
      .querySelector('ion-searchbar')
      ?.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    await fixture.whenStable();
  };
  const order = () =>
    [...element().querySelectorAll('ion-item')].map(({ id }) => id);

  it('lists the fields in the sections of the form with their counts, those off last', async () => {
    await render();

    expect(heads()).toEqual([
      `${de.PREPARATION_FORM_CAPTURE_QUESTION} 24 Felder im Formular`,
      `${de.BEAN_FORM_SECTION_BEAN} 6`,
      `${de.BEAN_PAGE_ROAST} 4`,
      `${de.BEAN_FORM_GROUP_ORIGIN} 11`,
      `${de.BEAN_PAGE_TASTING} 3`,
      `${de.FIELDS_BEAN_MORE} 10`,
    ]);
    expect(
      [...element().querySelectorAll('h2')].map((head) =>
        head.getAttribute('aria-label'),
      ),
    ).toEqual([
      null,
      'Bohne: 6 Felder im Formular',
      'Röstung: 4 Felder im Formular',
      'Herkunft: 11 Felder im Formular',
      'Verkostung: 3 Felder im Formular',
      'Unter „Weitere Felder“: 10 Felder',
    ]);
    // The order of the form is fixed.
    expect(element().querySelector('ion-reorder')).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });

  it('says what a bean needs and the photos in words, without a switch', async () => {
    await render({ attachments: false, weight: false });

    for (const key of ['name', 'roaster', 'roastingDate', 'weight']) {
      expect(toggle(key)).withContext(key).toBeNull();
      expect(words(row(key)?.querySelector('.state')))
        .withContext(key)
        .toBe(de.PREPARATION_FIELDS_ALWAYS);
    }
    expect(toggle('attachments')).toBeNull();
    expect(words(row('attachments')?.querySelector('.state'))).toBe(
      de.FIELDS_BEAN_PHOTO,
    );
    expect(headOf('attachments')).toBe(`${de.BEAN_FORM_SECTION_BEAN} 6`);
  });

  it('keeps photos that are stored off when another field is switched', async () => {
    await render({ attachments: false });

    await press('cost', false);

    expect(change).toHaveBeenCalledOnceWith({
      bean_manage_parameters: { cost: false },
    });
    expect(settings().bean_manage_parameters.attachments).toBeFalse();
  });

  it('leaves a switched field and the focus in place, and says where it is now', async () => {
    await render();
    document.body.append(element());
    const before = order();
    const cost = toggle('cost');
    cost.tabIndex = 0;
    cost.focus();

    await press('cost', false);

    expect(order()).toEqual(before);
    expect(toggle('cost')).toBe(cost);
    expect(document.activeElement).toBe(cost);
    expect(row('cost')?.classList).toContain('off');
    expect(headOf('cost')).toBe(`${de.BEAN_FORM_SECTION_BEAN} 5`);
    expect(heads()[0]).toContain('23 Felder im Formular');
    expect(showInfoToast.calls.allArgs()).toEqual([
      ['„Kosten“ liegt jetzt unter „Weitere Felder“', false],
    ]);

    await press('url', true);
    expect(order()).toEqual(before);
    expect(headOf('url')).toBe(`${de.FIELDS_BEAN_MORE} 9`);
    expect(showInfoToast.calls.mostRecent().args).toEqual([
      '„Webseite“ steht jetzt im Formular',
      false,
    ]);

    // Opened again, both stand where the form has them.
    fixture.componentInstance.opening.set(1);
    await fixture.whenStable();
    expect(headOf('cost')).toBe(`${de.FIELDS_BEAN_MORE} 10`);
    expect(headOf('url')).toBe(`${de.BEAN_FORM_SECTION_BEAN} 6`);
    element().remove();
  });

  it('brings and takes the values of the variety with its switch', async () => {
    await render();
    const values = () =>
      ['country', 'region', 'fob_price'].filter((key) => row(key) !== null);
    expect(values().length).toBe(3);

    await press('bean_information', false);
    expect(values()).toEqual([]);
    expect(headOf('bean_information')).toBe(`${de.BEAN_FORM_GROUP_ORIGIN} 1`);
    expect(heads()[0]).toContain('14 Felder im Formular');

    await press('bean_information', true);
    expect(values().length).toBe(3);
    expect(headOf('fob_price')).toBe(`${de.FIELDS_BEAN_MORE} 10`);
  });

  it('keeps its height when the values of the variety go, until something is searched', async () => {
    await render();
    document.body.append(element());
    const box = () =>
      element().querySelector<HTMLElement>('app-bean-field-list > div');
    const before = box().offsetHeight;

    await press('bean_information', false);
    expect(box().offsetHeight).toBe(before);
    await search('kosten');
    expect(box().offsetHeight).toBeLessThan(before / 2);
    element().remove();
  });

  it('says of the opening that it sets itself, in words that keep the row as high', async () => {
    await render();
    const hint = () =>
      words(row('openDate')?.querySelector('.hint span:not(.unseen)'));
    const said = (key: BeanFieldKey = 'openDate') =>
      row(key)?.querySelector('.open')?.getAttribute('aria-label');
    expect(hint()).toBe(de.FIELDS_OPEN_DATE_OFF);
    expect(said()).toBe('Geöffnet am: eingeschaltet setzt es sich selbst.');

    await press('openDate', true);
    expect(hint()).toBe(de.FIELDS_OPEN_DATE_ON);
    expect(said()).toBe(
      'Geöffnet am: setzt sich mit der ersten Brühung selbst.',
    );
    expect(words(row('bean_information')?.querySelector('.hint'))).toBe(
      de.FIELDS_BEAN_ORIGIN_HINT,
    );
    expect(said('bean_information')).toBe(
      'Sorteninformation: Land, Region, Varietät und weitere.',
    );
    expect(said('cost')).toBe('Kosten');
  });

  it('draws the sign of a section as large as its text', async () => {
    await render();
    const sign = () =>
      element().querySelector('h2 ion-icon').getBoundingClientRect().width;
    document.body.append(element());
    try {
      expect(sign()).toBe(24);
      document.documentElement.style.fontSize = '200%';
      expect(sign()).toBe(48);
    } finally {
      document.documentElement.style.fontSize = '';
      element().remove();
    }
  });

  it('finds fields in every section and keeps the hits while one is switched', async () => {
    await render();

    await search('a');
    expect(heads().slice(1)).toEqual([
      `${de.BEAN_FORM_SECTION_BEAN} 1`,
      `${de.BEAN_FORM_GROUP_ORIGIN} 3`,
      `${de.FIELDS_BEAN_MORE} 2`,
    ]);
    expect(element().querySelectorAll('h2')[2].getAttribute('aria-label')).toBe(
      'Herkunft: 3 Felder gefunden',
    );
    const before = order();
    await press('elevation', false);
    expect(order()).toEqual(before);
    expect(heads().length).toBe(4);

    await search(' zzzz ');
    expect(order()).toEqual([]);
    expect(words(element().querySelector('.none'))).toBe(
      'Kein Feld zu „zzzz“ gefunden.',
    );
  });

  it('searches the names in the language of the app after a change', async () => {
    await render();
    await search('opened');
    expect(order()).toEqual([]);

    TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    expect(row('openDate')).not.toBeNull();
    expect(order().length).toBe(1);
  });

  it('shows the stored value again and says no new place when storing failed', async () => {
    change.and.callFake(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(false), 30);
        }),
    );
    await render();

    // As Ionic does before it tells of it.
    toggle('cost').checked = false;
    await press('cost', false);
    expect(row('cost')?.classList).toContain('off');
    await new Promise((resolve) => setTimeout(resolve, 60));
    await fixture.whenStable();

    expect(toggle('cost')?.checked).toBeTrue();
    expect(row('cost')?.classList).not.toContain('off');
    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  it('opens the sheet of a field and comes back to its row', async () => {
    await render();
    document.body.append(element());

    row('cost')?.querySelector<HTMLElement>('.open')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const list: BeanFieldListComponent =
      fixture.debugElement.children[0].componentInstance;
    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: BeanFieldSheetComponent,
        componentProps: { list, key: 'cost' },
      }),
    );
    expect(document.activeElement).toBe(row('cost').querySelector('.open'));
    element().remove();
  });

  it('only says the new place from the sheet, where a message would lie over the switch', async () => {
    await render();
    const list: BeanFieldListComponent =
      fixture.debugElement.children[0].componentInstance;

    await list.switchInForm('cost', false);

    expect(announce).toHaveBeenCalledOnceWith(
      '„Kosten“ liegt jetzt unter „Weitere Felder“',
    );
    expect(showInfoToast).not.toHaveBeenCalled();
    expect(list.field('cost').on).toBeFalse();
    // On the card it stays, whatever the form has.
    expect(list.level('cost')).toBe('standard');
    expect(list.level('note')).toBeUndefined();
    expect(list.level('roastingDate')).toBe('compact');
  });

  it('goes on from the sheet to that of the value on the card', async () => {
    await render();
    role = ON_CARD_ROLE;

    row('cost')?.querySelector<HTMLElement>('.open')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(create.calls.allArgs().flat()).toEqual([
      jasmine.objectContaining({ component: BeanFieldSheetComponent }),
      jasmine.objectContaining({
        component: CardLevelSheetComponent,
        componentProps: jasmine.objectContaining({ key: 'cost' }),
      }),
    ]);
  });
});
