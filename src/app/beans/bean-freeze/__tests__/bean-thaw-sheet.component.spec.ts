import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import {
  BeanFreezeCommands,
  Thawed,
} from '../../../../stores/beans/bean-freeze-commands';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore, ingestBean } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanPhotoCopies } from '../bean-photo-copies';
import {
  BeanThawSheetComponent,
  THAWED_ROLE,
} from '../bean-thaw-sheet.component';

const NOW = Date.parse('2026-12-17T09:00:00.000Z');

function stored(
  uuid: string,
  fields: Partial<IBean> = {},
): DeepReadonly<IBean> {
  const bean = new Bean();
  Object.assign(
    bean,
    {
      name: 'Gesha',
      weight: 60,
      cost: 6,
      roastingDate: '2026-08-10T09:00:00.000Z',
      frozenDate: '2026-08-20T09:00:00.000Z',
      frozenId: `id-${uuid}`,
      frozenGroupId: 'bag',
    },
    fields,
  );
  bean.config.uuid = uuid;
  bean.config.unix_timestamp = Number(uuid.replace(/\D/g, '')) || 1;
  return ingestBean(JSON.stringify(bean));
}

const THAWED: Thawed = {
  done: { before: stored('p2'), portions: ['part'] },
  mode: 'part',
  uuid: 'part',
  grams: 20,
};

describe('BeanThawSheetComponent', () => {
  let fixture: ComponentFixture<BeanThawSheetComponent>;
  let element: HTMLElement;
  let usage: ReturnType<typeof signal<Map<string, BeanUsage>>>;
  let entries: ReturnType<typeof signal<DeepReadonly<IBean>[]>>;
  let commands: Record<string, jasmine.Spy>;
  let photos: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;

  beforeEach(() => {
    usage = signal(new Map());
    entries = signal([stored('p1'), stored('p2'), stored('p3')]);
    commands = jasmine.createSpyObj('BeanFreezeCommands', ['thaw']);
    commands.thaw.and.resolveTo(THAWED);
    photos = jasmine.createSpyObj('BeanPhotoCopies', ['copies', 'remove']);
    photos.copies.and.resolveTo([['c1.jpg']]);
    photos.remove.and.resolveTo();
    alert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce');
    const settings = new Settings();
    settings.currency = 'EUR';
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: IonModalToken, useValue: { dismiss } },
        { provide: BeanFreezeCommands, useValue: commands },
        { provide: BeanPhotoCopies, useValue: photos },
        { provide: BeanUsageStore, useValue: { usage } },
        { provide: BeanStore, useValue: { entries } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(settings) },
        },
        {
          provide: AppClock,
          useValue: {
            now: signal(NOW),
            today: signal(new Date(NOW).setHours(0, 0, 0, 0)),
          },
        },
        { provide: UIAlert, useValue: alert },
        { provide: UILog, useValue: { error: jasmine.createSpy('error') } },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(bean = stored('p2')): Promise<void> {
    fixture = TestBed.createComponent(BeanThawSheetComponent);
    fixture.componentRef.setInput('bean', bean);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const clean = (value: string | null | undefined) =>
    (value ?? '').replace(/\s+/g, ' ').trim();
  const text = (selector: string) =>
    clean(element.querySelector(selector)?.textContent);
  const figures = () =>
    [...element.querySelectorAll('.figure')].map((row) =>
      [...row.children].map((cell) => clean(cell.textContent)).join(' | '),
    );
  const radios = () => [
    ...element.querySelectorAll<HTMLElement>('[role="radio"]'),
  ];
  const main = () =>
    element.querySelector<HTMLElement>('ion-button.bq-primary');

  async function choosePart(): Promise<void> {
    radios()[1].click();
    await fixture.whenStable();
  }

  it('names the portion and its id, said spelled', async () => {
    await render();

    expect(text('h1')).toBe('Gesha auftauen');
    expect(text('.subtitle')).toBe('Portion 2 · id-p2');
    expect(text('app-sheet-head .visually-hidden')).toBe(
      'Portion 2, Gefrier-ID i d - p 2',
    );
    expect(clean(radios()[0].textContent)).toContain(`Ganze Portion · 60 g`);
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
  });

  it('says what stays in the bag, the cost and the age after a whole portion', async () => {
    await render();

    expect(figures()).toEqual([
      `In der Packung bleiben | 2 Portionen · 120 g`,
      `Kosten anteilig | 6,00 €`,
      'Bohnenalter danach 119 Tage gefroren zählen als 1 Tag | 11 Tage',
    ]);
    expect(main().textContent?.trim()).toBe('Portion auftauen');
  });

  it('thaws a part: what stays frozen, its share of the cost', async () => {
    await render();
    await choosePart();

    expect(element.querySelector('app-stepper')).not.toBeNull();
    expect(figures().slice(0, 2)).toEqual([
      `Von Portion 2 bleiben eingefroren | 40 g`,
      `Kosten anteilig | 2,00 €`,
    ]);
    expect(text('.after')).toBe(
      'Die Teilmenge wird eine eigene Bohne in der Liste.',
    );
    expect(clean(main().textContent)).toBe('20 g auftauen');

    main().click();
    await fixture.whenStable();

    expect(commands.thaw).toHaveBeenCalledOnceWith('p2', {
      mode: 'part',
      grams: 20,
      date: new Date(NOW).toISOString(),
      photos: [],
    });
    expect(alert.showMessage).not.toHaveBeenCalled();
    expect(THAWED_ROLE).toBe('thawed');
  });

  it('names the typed grams on the button while the field still has the focus', async () => {
    await render();
    await choosePart();

    const field = element.querySelector<HTMLInputElement>('app-stepper input');
    field.value = '10';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(clean(main().textContent)).toBe('10 g auftauen');
    expect(figures()[0]).toBe('Von Portion 2 bleiben eingefroren | 50 g');
  });

  it('thaws the half grams that were typed', async () => {
    await render();
    await choosePart();

    const field = element.querySelector<HTMLInputElement>('app-stepper input');
    field.value = '18,5';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(field.value).toBe('18,5');
    expect(clean(main().textContent)).toBe('18,5 g auftauen');
    expect(figures()[0]).toBe('Von Portion 2 bleiben eingefroren | 41,5 g');

    main().click();
    await fixture.whenStable();
    expect(commands.thaw.calls.mostRecent().args[1].grams).toBe(18.5);
  });

  it('starts a part with no more than the last half gram', async () => {
    await render(stored('p2', { weight: 0.5 }));
    await choosePart();

    main().click();
    await fixture.whenStable();
    expect(commands.thaw.calls.mostRecent().args[1].grams).toBe(0.5);
  });

  it('says below the switch that the copies are made smaller', async () => {
    await render(stored('p2', { attachments: ['bag.jpg'] }));
    await choosePart();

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

  it('says what stays frozen when the stepper changes', async () => {
    await render();
    await choosePart();

    const more = [...element.querySelectorAll('app-stepper button')].find(
      (button) => button.getAttribute('aria-label')?.includes('erhöhen'),
    ) as HTMLElement;
    more.click();
    await fixture.whenStable();

    expect(announce).toHaveBeenCalledWith(
      jasmine.stringMatching(/Von Portion 2 bleiben eingefroren 39\u00a0g$/),
      'polite',
      jasmine.any(String),
    );
  });

  it('copies the photos of a part only when asked to', async () => {
    await render(stored('p2', { attachments: ['bag.jpg'] }));
    expect(element.querySelector('ion-toggle')).toBeNull();
    await choosePart();
    element
      .querySelector('ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    await fixture.whenStable();

    main().click();
    await fixture.whenStable();

    expect(photos.copies).toHaveBeenCalledOnceWith(['bag.jpg'], 1);
    expect(commands.thaw.calls.mostRecent().args[1].photos).toEqual(['c1.jpg']);
  });

  it('stays open, removes the copies and tells when nothing could be stored', async () => {
    commands.thaw.and.resolveTo(undefined);
    await render(stored('p2', { attachments: ['bag.jpg'] }));
    await choosePart();
    element
      .querySelector('ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    await fixture.whenStable();

    main().click();
    await fixture.whenStable();

    expect(photos.remove).toHaveBeenCalledOnceWith(['c1.jpg']);
    expect(alert.showMessage).toHaveBeenCalledWith(
      'BEAN_THAW_NOTHING_THAWED',
      'CARE',
      undefined,
      true,
    );
  });

  it('tells when a photo cannot be copied, storing nothing', async () => {
    photos.copies.and.rejectWith(new Error('full'));
    await render(stored('p2', { attachments: ['bag.jpg'] }));
    await choosePart();
    element
      .querySelector('ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    await fixture.whenStable();

    main().click();
    await fixture.whenStable();

    expect(commands.thaw).not.toHaveBeenCalled();
    expect(alert.showMessage).toHaveBeenCalled();
  });

  it('names a bean frozen whole by its id, with what is left after the brews', async () => {
    usage.set(new Map([['whole', { brews: 2, grams: 50, lastBrewAt: 1 }]]));
    const bean = stored('whole', {
      weight: 250,
      cost: 12,
      frozenGroupId: '',
    });
    entries.set([bean]);
    await render(bean);

    expect(text('.subtitle')).toBe('Gefroren · id-whole');
    expect(clean(radios()[0].textContent)).toContain(`Alles · 200 g`);
    expect(figures()[0]).toBe(`Kosten anteilig | 12,00 €`);
    expect(main().textContent?.trim()).toBe('Auftauen');
  });

  it('offers no part of a bag brewed empty, and leaves out a cost of old entries', async () => {
    usage.set(new Map([['p2', { brews: 3, grams: 60, lastBrewAt: 1 }]]));
    await render(stored('p2', { cost: undefined, roastingDate: '' }));

    expect(radios()[1].getAttribute('aria-disabled')).toBe('true');
    expect(clean(radios()[1].textContent)).toContain(
      'Nichts mehr in der Packung',
    );
    expect(figures()).toEqual([`In der Packung bleiben | 2 Portionen · 120 g`]);
  });

  it('says the last other portion stays frozen', async () => {
    entries.set([stored('p1'), stored('p2')]);
    await render();

    expect(figures()[0]).toBe(`Bleiben eingefroren | 1 Portion · 60 g`);
  });
});
