import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { ScaleSwitch } from '../../../../services/scale-switch.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIToast } from '../../../../services/uiToast';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { rebuyOf } from '../../../../stores/beans/bean-rebuy-rules';
import { PackGroupCommands } from '../../../../stores/beans/pack-group-commands';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeviceState } from '../../../../stores/devices/device-state';
import { GreenBeanCommands } from '../../../../stores/green-beans/green-bean-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanPhotoCopies } from '../../bean-freeze/bean-photo-copies';
import {
  BeanRebuySheetComponent,
  RebuyDraft,
} from '../bean-rebuy-sheet.component';

const NOW = Date.parse('2026-12-17T09:00:00.000Z');

function stored(uuid: string, fields: Record<string, unknown> = {}): IBean {
  const bean = new Bean();
  Object.assign(
    bean,
    {
      name: 'Kiambu AA',
      roaster: 'Nord',
      weight: 250,
      cost: 17.9,
      attachments: ['a.jpg', 'gone.jpg'],
      bean_information: [{ country: 'Kenia', region: 'Kiambu' }],
    },
    fields,
  );
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

describe('BeanRebuySheetComponent', () => {
  let fixture: ComponentFixture<BeanRebuySheetComponent>;
  let element: HTMLElement;
  let settings: Settings;
  let commands: Record<string, jasmine.Spy>;
  let photos: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let scale: ReturnType<typeof signal<unknown>>;
  let create: jasmine.Spy;
  const DONE = { changes: [], declined: { added: [], removed: [] } };

  beforeEach(() => {
    settings = new Settings();
    for (const key of Object.keys(settings.bean_manage_parameters)) {
      (settings.bean_manage_parameters as unknown as Record<string, boolean>)[
        key
      ] = true;
    }
    commands = jasmine.createSpyObj('PackGroupCommands', ['buyAgain']);
    commands.buyAgain.and.resolveTo(DONE);
    photos = jasmine.createSpyObj('BeanPhotoCopies', ['remove']);
    photos.remove.and.resolveTo();
    alert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce');
    scale = signal<unknown>(undefined);
    create = jasmine.createSpy('create');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: IonModalToken,
          useValue: { dismiss, addEventListener: () => undefined },
        },
        { provide: PackGroupCommands, useValue: commands },
        { provide: BeanCommands, useValue: {} },
        { provide: GreenBeanCommands, useValue: {} },
        { provide: BeanPhotoCopies, useValue: photos },
        {
          provide: UIFileHelper,
          useValue: {
            duplicateInternalFile: (path: string) =>
              path === 'gone.jpg'
                ? Promise.reject(new Error('gone'))
                : Promise.resolve(`copy-${path}`),
            getInternalFileSrc: () => Promise.resolve(''),
          },
        },
        {
          provide: UIAnalytics,
          useValue: jasmine.createSpyObj('UIAnalytics', [
            'trackEvent',
            'trackBulkEvents',
            'trackBulkContentImpressions',
          ]),
        },
        { provide: UIToast, useValue: {} },
        {
          provide: AppClock,
          useValue: {
            now: signal(NOW),
            today: signal(new Date(NOW).setHours(0, 0, 0, 0)),
            take: () => NOW,
            tick: () => undefined,
          },
        },
        {
          provide: DeviceState,
          useValue: { scale, scaleConnected: () => !!scale() },
        },
        { provide: ScaleSwitch, useValue: { forBeans: () => undefined } },
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
        { provide: UIAlert, useValue: alert },
        { provide: Announcer, useValue: { announce } },
        { provide: ModalController, useValue: { create } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.setTranslation('en', de);
    translate.use('de');
  });

  async function render(...beans: IBean[]): Promise<BeanRebuySheetComponent> {
    fixture = TestBed.createComponent(BeanRebuySheetComponent);
    fixture.componentRef.setInput(
      'rebuy',
      rebuyOf(beans.length ? beans : [stored('a')], 'a'),
    );
    element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  afterEach(() => element.remove());

  const button = (name: string) =>
    [...element.querySelectorAll('button')].find(
      (one) => (one.textContent ?? '').replace(/\u00ad/g, '').trim() === name,
    );
  const labels = () =>
    [...element.querySelectorAll('app-cell')].map(
      (cell) =>
        cell.querySelector('input, textarea')?.getAttribute('aria-label') ??
        cell.textContent.trim(),
    );
  async function type(label: string, text: string): Promise<void> {
    const cell = [...element.querySelectorAll('app-cell')].find((one) =>
      one.textContent.trim().startsWith(label),
    );
    const field = cell.querySelector<HTMLInputElement>('input, textarea');
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  }
  const bought = () => commands.buyAgain.calls.mostRecent().args[1] as IBean;

  it('stores the next bag with today as its roast date, its weight and cost taken over', async () => {
    const sheet = await render();

    button('Heute').click();
    await fixture.whenStable();
    await sheet.add();

    const [from, , join] = commands.buyAgain.calls.mostRecent().args;
    expect([from, join]).toEqual(['a', true]);
    expect(bought()).toEqual(
      jasmine.objectContaining({
        name: 'Kiambu AA',
        weight: 250,
        cost: 17.9,
        roastingDate: new Date(NOW).toISOString(),
        attachments: ['copy-a.jpg'],
      }),
    );
    expect(bought().bean_information[0].region).toBe('Kiambu');
    expect(dismiss.calls.allArgs()).toEqual([[DONE, 'saved']]);
  });

  it('reads numbers in the language of the app', async () => {
    const sheet = await render();
    await type('Gewicht', '1.000');
    await type('Kosten', '17,95');
    await sheet.add();
    expect([bought().weight, bought().cost]).toEqual([1000, 17.95]);

    TestBed.inject(TranslateService).use('en');
    await fixture.whenStable();
    await type('Gewicht', '1,000');
    await type('Kosten', '17.95');
    await sheet.add();
    expect([bought().weight, bought().cost]).toEqual([1000, 17.95]);
  });

  it('shows only the fields that are on, the others go along unsaid', async () => {
    Object.assign(settings.bean_manage_parameters, {
      cost: false,
      buyDate: false,
      aromatics: false,
      bean_information: false,
    });
    const sheet = await render(stored('a', { aromatics: 'Currant' }));
    element.querySelector<HTMLElement>('app-more-row button').click();
    await fixture.whenStable();

    expect(element.textContent).not.toContain('Kosten');
    expect(element.textContent).not.toContain('Kaufdatum');
    expect(element.textContent).not.toContain('Geschmack');
    expect(element.textContent).not.toContain('Kenia');
    expect(labels().length).toBe(3);

    await sheet.add();
    expect(bought().aromatics).toBe('Currant');
    expect(bought().cost).toBe(17.9);
  });

  it('takes the purchase date where its field is on', async () => {
    const sheet = await render();
    const row = [...element.querySelectorAll('app-bean-date-row')].find((one) =>
      one.textContent.includes('Kaufdatum'),
    );
    [...row.querySelectorAll('button')]
      .find((one) => one.textContent.trim() === 'Heute')
      .click();
    await sheet.add();

    expect(new Date(bought().buyDate).toDateString()).toBe(
      new Date(NOW).toDateString(),
    );
    expect(bought().roastingDate).toBe('');
  });

  it('shows and changes the origin that holds something after an empty one', async () => {
    const origins = [{}, { country: 'Kenia' }];
    const sheet = await render(stored('a', { bean_information: origins }));
    element.querySelector<HTMLElement>('app-more-row button').click();
    await fixture.whenStable();
    const country = [...element.querySelectorAll('app-cell')].find((cell) =>
      cell.textContent.trim().startsWith('Herkunftsland'),
    );
    expect(
      country.querySelector<HTMLInputElement>('input, textarea').value,
    ).toBe('Kenia');

    await type('Herkunftsland', 'Ruanda');
    await sheet.add();
    expect(bought().bean_information.map(({ country }) => country)).toEqual([
      undefined,
      'Ruanda',
    ]);
  });

  it('shows several origins to read and keeps them', async () => {
    const origins = [{ country: 'Kenia' }, { country: 'Brasilien' }];
    const sheet = await render(stored('a', { bean_information: origins }));
    element.querySelector<HTMLElement>('app-more-row button').click();
    await fixture.whenStable();

    expect(
      [...element.querySelectorAll('.origin')].map((one) => one.textContent),
    ).toEqual(['Kenia', 'Brasilien']);
    await sheet.add();
    expect(bought().bean_information.map(({ country }) => country)).toEqual([
      'Kenia',
      'Brasilien',
    ]);
  });

  it('changes only the country of the origin taken over', async () => {
    const sheet = await render();
    element.querySelector<HTMLElement>('app-more-row button').click();
    await fixture.whenStable();
    await type('Herkunftsland', 'Ruanda');
    await sheet.add();

    expect(bought().bean_information[0]).toEqual(
      jasmine.objectContaining({ country: 'Ruanda', region: 'Kiambu' }),
    );
  });

  it('says a roast date in the future at once and does not save it', async () => {
    const sheet = await render();
    sheet.setRoastDate('2026-12-19T09:00:00.000Z');
    await fixture.whenStable();

    expect(announce.calls.allArgs()).toEqual([
      ['Das Röstdatum liegt in der Zukunft.'],
    ]);
    await sheet.add();
    expect(commands.buyAgain).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement?.closest('app-bean-date-row')).toBeTruthy();
  });

  it('unfolds the name where it is missing', async () => {
    const sheet = await render();
    sheet.set('name', ' ');
    await sheet.add();
    await fixture.whenStable();

    expect(commands.buyAgain).not.toHaveBeenCalled();
    expect(element.querySelector('#bean-rebuy-name').textContent).toContain(
      (de.BEAN.VALIDATION as Record<string, string>).NAME_REQUIRED,
    );
  });

  it('stays open and leaves no photo behind when the bag is not saved', async () => {
    commands.buyAgain.and.resolveTo(undefined);
    const sheet = await render();
    await sheet.add();

    expect(dismiss).not.toHaveBeenCalled();
    expect(photos.remove).toHaveBeenCalledOnceWith(['copy-a.jpg']);
    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(sheet.busy()).toBeFalse();
  });

  it('takes the weight from a connected scale', async () => {
    const sheet = await render();
    expect(element.querySelector('app-cell .scale')).toBeNull();
    scale.set({ getWeight: () => 249.96 });
    await fixture.whenStable();
    element.querySelector<HTMLElement>('app-cell .scale').click();
    expect(sheet.draft().weight).toBe(250);
  });

  it('names the switch after how many bags there are, and hands its state on', async () => {
    const sheet = await render();
    expect(element.textContent).toContain('Mit der anderen Packung');
    sheet.join.set(false);
    await sheet.add();
    expect(commands.buyAgain.calls.mostRecent().args[2]).toBeFalse();
    element.remove();

    await render(
      stored('a', { packGroupId: 'packs' }),
      stored('b', { packGroupId: 'packs' }),
    );
    expect(element.textContent).toContain('Mit den anderen Packungen');
  });

  it('goes on to all fields with what it holds, and whether that was changed', async () => {
    await render();
    button('Alle Felder').click();
    expect(dismiss.calls.mostRecent().args).toEqual([
      jasmine.objectContaining({ join: true, changed: false }),
      'fields',
    ]);

    await type('Gewicht', '500');
    button('Alle Felder').click();
    const draft = dismiss.calls.mostRecent().args[0] as RebuyDraft;
    expect(draft.changed).toBeTrue();
    expect(draft.bean.weight).toBe(500);
    expect(commands.buyAgain).not.toHaveBeenCalled();
  });

  it('closes at once without input', async () => {
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ role: 'cancel' }),
      querySelector: () => null,
    });
    const sheet = await render();
    await sheet.close();
    expect(create).not.toHaveBeenCalled();
    expect(dismiss.calls.mostRecent().args[1]).toBe('closed');
  });

  it('keeps the input when the question is not answered', async () => {
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ role: 'cancel' }),
      querySelector: () => null,
    });
    const sheet = await render();
    await type('Gewicht', '500');
    await sheet.close();
    expect(create).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
  });
});
