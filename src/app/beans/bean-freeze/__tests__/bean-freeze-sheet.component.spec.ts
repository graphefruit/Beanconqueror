import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../../interfaces/bean/iBean';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import {
  BeanFreezeCommands,
  Frozen,
} from '../../../../stores/beans/bean-freeze-commands';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { ingestBean } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { FakeValuePickerPort } from '../../../../test-utils/fake-value-picker-port';
import {
  BeanFreezeSheetComponent,
  FROZEN_ROLE,
} from '../bean-freeze-sheet.component';
import { BeanPhotoCopies } from '../bean-photo-copies';

const NOW = Date.parse('2026-12-17T09:00:00.000Z');

function stored(fields: Partial<IBean> = {}): DeepReadonly<IBean> {
  const bean = new Bean();
  Object.assign(bean, { name: 'Kiambu AA', weight: 250, cost: 15 }, fields);
  bean.config.uuid = 'kiambu';
  return ingestBean(JSON.stringify(bean));
}

const FROZEN: Frozen = {
  done: { before: stored(), portions: ['p1'] },
  end: 'rest',
  ids: ['b8i2d4'],
};

describe('BeanFreezeSheetComponent', () => {
  let fixture: ComponentFixture<BeanFreezeSheetComponent>;
  let element: HTMLElement;
  let usage: ReturnType<typeof signal<Map<string, BeanUsage>>>;
  let commands: Record<string, jasmine.Spy>;
  let photos: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let picker: FakeValuePickerPort;
  let modals: Record<string, jasmine.Spy>;

  beforeEach(() => {
    usage = signal(
      new Map([['kiambu', { brews: 9, grams: 50, lastBrewAt: 1 }]]),
    );
    commands = jasmine.createSpyObj('BeanFreezeCommands', ['freeze']);
    commands.freeze.and.resolveTo(FROZEN);
    photos = jasmine.createSpyObj('BeanPhotoCopies', ['copies', 'remove']);
    photos.copies.and.resolveTo([['c1.jpg'], ['c2.jpg']]);
    photos.remove.and.resolveTo();
    alert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce');
    picker = new FakeValuePickerPort();
    modals = jasmine.createSpyObj('ModalController', ['create']);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: IonModalToken, useValue: { dismiss } },
        { provide: BeanFreezeCommands, useValue: commands },
        { provide: BeanPhotoCopies, useValue: photos },
        { provide: BeanUsageStore, useValue: { usage } },
        {
          provide: AppClock,
          useValue: {
            now: signal(NOW),
            today: signal(new Date(NOW).setHours(0, 0, 0, 0)),
          },
        },
        { provide: VALUE_PICKER_PORT, useValue: picker },
        { provide: UIAlert, useValue: alert },
        { provide: UILog, useValue: { error: jasmine.createSpy('error') } },
        { provide: Announcer, useValue: { announce } },
        { provide: ModalController, useValue: modals },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(bean = stored()): Promise<void> {
    fixture = TestBed.createComponent(BeanFreezeSheetComponent);
    fixture.componentRef.setInput('bean', bean);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const text = (selector: string) =>
    (element.querySelector(selector)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const texts = (selector: string) =>
    [...element.querySelectorAll(selector)].map((node) =>
      (node.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
  const radios = () => [
    ...element.querySelectorAll<HTMLElement>('[role="radio"]'),
  ];
  const main = () =>
    element.querySelector<HTMLElement>('ion-button.bq-primary');
  /** An ARIA attribute of the main button; Ionic moves it to its inner button. */
  const mainAria = (name: string) =>
    main().getAttribute(name) ??
    main().shadowRoot?.querySelector('button')?.getAttribute(name) ??
    null;

  async function step(index: number, label: string): Promise<void> {
    const stepper = element.querySelectorAll('app-stepper')[index];
    const button = [...stepper.querySelectorAll('button')].find((one) =>
      one.getAttribute('aria-label')?.includes(label),
    );
    button.click();
    await fixture.whenStable();
  }

  async function typeInto(index: number, value: string): Promise<void> {
    const field =
      element.querySelectorAll<HTMLInputElement>('app-stepper input')[index];
    field.value = value;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  const storageRows = () =>
    [...element.querySelectorAll<HTMLElement>('.bq-pick')].map((row) => ({
      size: row
        .closest('.size')
        ?.querySelector('h2')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
      value: row.querySelector('.bq-pick-value').textContent.trim(),
    }));

  /** Chooses `storage` in the sheet the row at `index` opens. */
  async function chooseStorage(
    index: number,
    storage: BEAN_FREEZING_STORAGE_ENUM,
  ): Promise<void> {
    modals.create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data: storage, role: 'choose' }),
      onDidDismiss: () => Promise.resolve({ data: storage, role: 'choose' }),
    });
    element.querySelectorAll<HTMLElement>('.bq-pick')[index].click();
    await fixture.whenStable();
    await fixture.whenStable();
  }

  it('names the bean and what is left after the brews', async () => {
    await render();

    expect(text('h1')).toBe('Kiambu AA einfrieren');
    expect(text('.subtitle')).toBe('Noch 200 g in der Packung');
    expect(radios().map((radio) => radio.getAttribute('aria-checked'))).toEqual(
      ['true', 'false'],
    );
  });

  it('starts with four portions of 25 g and says the sum in the foot', async () => {
    await render();

    expect(texts('.size h2')).toEqual(['4 Portionen, je 25 g']);
    expect(text('.line')).toBe('Zusammen 100 g · bleiben 100 g');
    expect(text('.after')).toContain('Der Rest bleibt in der Liste.');
    expect(main().textContent?.trim()).toBe('4 Portionen einfrieren');
    expect(mainAria('aria-disabled')).toBeNull();
  });

  it('starts with today as the freeze date', async () => {
    await render();

    expect(text('#bean-freeze-date')).toMatch(/^Heute, /);
  });

  it('adds and removes a size', async () => {
    await render();

    element.querySelector<HTMLElement>('.more').click();
    await fixture.whenStable();
    expect(texts('.size h2')).toEqual([
      '4 Portionen, je 25 g',
      '1 Portion, je 25 g',
    ]);
    expect(text('.line')).toBe('Zusammen 125 g · bleiben 75 g');

    element.querySelector<HTMLElement>('.remove').click();
    await fixture.whenStable();
    expect(texts('.size h2')).toEqual(['4 Portionen, je 25 g']);
  });

  it('keeps typed half grams in name, sum and what is frozen, and steps on by one', async () => {
    await render();
    await typeInto(0, '2');
    await typeInto(1, '18,5');
    expect(texts('.size h2')).toEqual(['2 Portionen, je 18,5 g']);
    expect(text('.line')).toBe('Zusammen 37 g · bleiben 163 g');

    await step(1, 'erhöhen');
    expect(texts('.size h2')).toEqual(['2 Portionen, je 19,5 g']);
    await step(1, 'verringern');

    element.querySelector<HTMLElement>('.more').click();
    await fixture.whenStable();
    await typeInto(3, '40');
    expect(text('.line')).toBe('Zusammen 77 g · bleiben 123 g');

    main().click();
    await fixture.whenStable();
    expect(commands.freeze.calls.mostRecent().args[1].sizes).toEqual([
      jasmine.objectContaining({ count: 2, grams: 18.5 }),
      jasmine.objectContaining({ count: 1, grams: 40 }),
    ]);
  });

  it('asks for one storage for one size, and for one in each of several', async () => {
    await render(
      stored({ frozenStorageType: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK }),
    );
    expect(storageRows()).toEqual([
      { size: undefined, value: 'Gefrierbeutel' },
    ]);

    element.querySelector<HTMLElement>('.more').click();
    await fixture.whenStable();
    expect(storageRows()).toEqual([
      { size: '4 Portionen, je 25 g', value: 'Gefrierbeutel' },
      { size: '1 Portion, je 25 g', value: 'Gefrierbeutel' },
    ]);

    await chooseStorage(1, BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED);
    await chooseStorage(0, BEAN_FREEZING_STORAGE_ENUM.COFFEE_JAR);
    expect(storageRows().map((row) => row.value)).toEqual([
      de.BEAN_FREEZING_STORAGE_TYPE_COFFEE_JAR,
      de.BEAN_FREEZING_STORAGE_TYPE_VACUUM_SEALED,
    ]);

    main().click();
    await fixture.whenStable();
    const request = commands.freeze.calls.mostRecent().args[1];
    expect(request.fields.storage).toBe(BEAN_FREEZING_STORAGE_ENUM.COFFEE_JAR);
    expect(request.sizes[0].storage).toBeUndefined();
    expect(request.sizes[1].storage).toBe(
      BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
    );
  });

  it('goes back to one storage, that of the size that stays', async () => {
    await render();
    element.querySelector<HTMLElement>('.more').click();
    await fixture.whenStable();
    await chooseStorage(0, BEAN_FREEZING_STORAGE_ENUM.COFFEE_JAR);
    element.querySelector<HTMLElement>('.remove').click();
    await fixture.whenStable();

    expect(storageRows()).toEqual([
      { size: undefined, value: de.BEAN_FREEZING_STORAGE_TYPE_COFFEE_JAR },
    ]);
  });

  it('asks for one storage for the whole bag, whatever the sizes', async () => {
    await render();
    element.querySelector<HTMLElement>('.more').click();
    await fixture.whenStable();
    radios()[1].click();
    await fixture.whenStable();

    expect(storageRows().length).toBe(1);
  });

  it('names each row of a storage and returns the focus to it', async () => {
    await render();
    element.querySelector<HTMLElement>('.more').click();
    await fixture.whenStable();
    await chooseStorage(1, BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK);

    const rows = [...element.querySelectorAll<HTMLElement>('.size .bq-pick')];
    expect(new Set(rows.map((row) => row.id)).size).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(rows[1]);
  });

  it('tells sizes alike apart, in the group and in the sheet of its storage', async () => {
    await render();
    const group = () =>
      [...element.querySelectorAll('.size')].map((size) =>
        size.getAttribute('aria-label')?.replace(/\s/g, ' '),
      );
    const dialog = () =>
      (
        modals.create.calls.mostRecent().args[0] as ModalOptions
      ).htmlAttributes?.['aria-label']?.replace(/\s/g, ' ') as
        string | undefined;
    expect(group()).toEqual(['4 Portionen, je 25 g']);
    await chooseStorage(0, BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK);
    expect(dialog()).toBeUndefined();

    await typeInto(0, '1');
    element.querySelector<HTMLElement>('.more').click();
    await fixture.whenStable();
    expect(group()).toEqual([
      'Größe 1 von 2: 1 Portion, je 25 g',
      'Größe 2 von 2: 1 Portion, je 25 g',
    ]);
    await chooseStorage(1, BEAN_FREEZING_STORAGE_ENUM.TUBE);
    expect(dialog()).toBe(
      'Behälter für das Einfrieren, Größe 2 von 2: 1 Portion, je 25 g',
    );
  });

  it('says below the switch that the copies are made smaller', async () => {
    await render(stored({ attachments: ['bag.jpg'] }));

    const row = element.querySelector('app-switch-row');
    expect(row.querySelector('.hint').textContent).toBe(
      'Die Kopien werden verkleinert.',
    );
    expect(row.querySelector('ion-toggle').textContent.trim()).toBe(
      'Fotos übernehmen',
    );
    await new Promise(requestAnimationFrame);
    expect(
      row.querySelector('ion-toggle').getAttribute('aria-description'),
    ).toBe('Die Kopien werden verkleinert.');
  });

  it('marks too much in the foot, the button described by it and storing nothing', async () => {
    await render();
    for (let i = 0; i < 4; i++) {
      await step(0, 'erhöhen');
    }
    await step(0, 'erhöhen');

    expect(text('.line')).toBe('25 g mehr als in der Packung');
    expect(mainAria('aria-disabled')).toBe('true');
    expect(mainAria('aria-describedby')).toBe('bean-freeze-line');

    main().click();
    await fixture.whenStable();

    expect(commands.freeze).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledWith(
      '25\u00a0g mehr als in der Packung',
      'polite',
      jasmine.any(String),
    );
  });

  it('freezes the portions and closes with what was frozen', async () => {
    await render();

    main().click();
    await fixture.whenStable();

    expect(commands.freeze).toHaveBeenCalledOnceWith(
      'kiambu',
      jasmine.objectContaining({
        mode: 'portions',
        sizes: [jasmine.objectContaining({ count: 4, grams: 25 })],
        fields: {
          date: new Date(NOW).toISOString(),
          storage: BEAN_FREEZING_STORAGE_ENUM.UNKNOWN,
          note: '',
        },
        photos: [],
      }),
    );
    expect(photos.copies).not.toHaveBeenCalled();
    expect(alert.showMessage).not.toHaveBeenCalled();
  });

  it('freezes the whole bag', async () => {
    await render();

    radios()[1].click();
    await fixture.whenStable();
    expect(element.querySelector('.size')).toBeNull();
    expect(main().textContent?.trim()).toBe('Ganze Packung einfrieren');
    expect(text('.after')).toContain(
      'Bleibt eine Bohne mit ihren 9 Brühungen.',
    );

    main().click();
    await fixture.whenStable();
    expect(commands.freeze.calls.mostRecent().args[1].mode).toBe('whole');
  });

  it('stays open and tells when nothing could be stored', async () => {
    commands.freeze.and.resolveTo(undefined);
    await render(stored({ attachments: ['bag.jpg'] }));
    const toggle = element.querySelector('ion-toggle');
    toggle.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    await fixture.whenStable();

    main().click();
    await fixture.whenStable();

    expect(photos.copies).toHaveBeenCalledOnceWith(['bag.jpg'], 4);
    expect(photos.remove).toHaveBeenCalledOnceWith(['c1.jpg', 'c2.jpg']);
    expect(alert.showMessage).toHaveBeenCalledWith(
      'BEAN_FREEZE_NOTHING_FROZEN',
      'CARE',
      undefined,
      true,
    );
    expect(mainAria('aria-disabled')).toBeNull();
  });

  it('freezes nothing and keeps the copies away when a photo cannot be written', async () => {
    photos.copies.and.rejectWith(new Error('full'));
    await render(stored({ attachments: ['bag.jpg'] }));
    element
      .querySelector('ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    await fixture.whenStable();

    main().click();
    await fixture.whenStable();

    expect(commands.freeze).not.toHaveBeenCalled();
    expect(alert.showMessage).toHaveBeenCalled();
  });

  it('offers photos only for a bean with photos', async () => {
    await render();

    expect(element.querySelector('ion-toggle')).toBeNull();
  });

  it('offers only the whole bag for a bean without weight, and says why', async () => {
    await render(stored({ weight: 0 }));

    expect(text('.subtitle')).toBe('Ohne Packungsgewicht');
    expect(radios()[0].getAttribute('aria-disabled')).toBe('true');
    expect(radios()[0].textContent).toContain('Nur mit Packungsgewicht');
    expect(radios()[1].getAttribute('aria-checked')).toBe('true');
    expect(element.querySelector('.line')).toBeNull();
  });

  it('offers to archive a bag brewed empty', async () => {
    await render(stored({ weight: 50 }));

    expect(radios()[0].textContent).toContain('Nichts mehr in der Packung');
    const archive = element.querySelector<HTMLElement>('.foot .bq-textlink');
    expect(archive.textContent?.trim()).toBe('Leere Packung archivieren');
    // It stays a bean with its brews; brewed empty, it no longer ages.
    expect(text('.after')).toBe('Bleibt eine Bohne mit ihren 9 Brühungen.');
  });

  it('says what becomes of a bag the portions use up', async () => {
    await render();
    for (let i = 0; i < 4; i++) {
      await step(0, 'erhöhen');
    }
    expect(text('.after')).toContain(
      'die App fragt, ob „Kiambu AA“ ins Archiv geht',
    );

    usage.set(new Map());
    await render();
    for (let i = 0; i < 6; i++) {
      await step(0, 'erhöhen');
    }
    expect(text('.after')).toContain('die leere Packung verschwindet');
  });

  it('takes a new date from the picker and keeps it when cancelled', async () => {
    await render();
    picker.answer = {
      ok: true,
      value: { kind: 'chosen', date: new Date('2026-12-01T10:00:00Z') },
    };

    element.querySelector<HTMLElement>('#bean-freeze-date').click();
    await fixture.whenStable();
    expect(text('#bean-freeze-date')).not.toMatch(/^Heute/);

    picker.answer = { ok: true, value: { kind: 'cancelled' } };
    element.querySelector<HTMLElement>('#bean-freeze-date').click();
    await fixture.whenStable();
    expect(text('#bean-freeze-date')).not.toMatch(/^Heute/);
  });

  it('starts with the storage and note of the bean, older entries without them', async () => {
    await render(
      stored({
        frozenStorageType: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
        frozenNote: 'Keller',
      }),
    );
    expect(text('#bean-freeze-storage .bq-pick-value')).toBe('Gefrierbeutel');

    await render({
      ...stored(),
      frozenStorageType: undefined,
      frozenNote: null,
    });
    expect(text('#bean-freeze-storage .bq-pick-value')).toContain('–');
    main().click();
    await fixture.whenStable();
    expect(commands.freeze.calls.mostRecent().args[1].fields).toEqual(
      jasmine.objectContaining({
        storage: BEAN_FREEZING_STORAGE_ENUM.UNKNOWN,
        note: '',
      }),
    );
  });

  it('closes with the role of a freezing', () => {
    expect(FROZEN_ROLE).toBe('frozen');
  });

  it('lets a foot that takes too much of the screen scroll with the sheet', async () => {
    await render();
    expect(element.querySelector('ion-footer .foot')).not.toBeNull();

    const large = document.createElement('style');
    large.textContent = '.foot { min-height: 50vh }';
    document.head.append(large);
    await render();
    await fixture.whenStable();
    const foot = element.querySelector('ion-content .foot');
    large.remove();
    expect(foot?.querySelector('.bq-answers')).toBeTruthy();
    expect(element.querySelector('ion-footer')).toBeNull();
  });
});
