import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { GrinderDevice } from '../../../../classes/devices/grinderBluetoothDevice';
import { GrinderType } from '../../../../classes/devices/types';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill } from '../../../../interfaces/mill/iMill';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { DeviceState } from '../../../../stores/devices/device-state';
import { MillStore } from '../../../../stores/mills/mill.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { MillCardComponent } from '../mill-card.component';

function niche(fields: Partial<IMill> = {}): DeepReadonly<IMill> {
  const mill = new Mill();
  mill.name = 'Niche Zero';
  mill.config.uuid = 'm1';
  Object.assign(mill, fields);
  return JSON.parse(JSON.stringify(mill)) as IMill;
}

describe('MillCardComponent', () => {
  let fixture: ComponentFixture<MillCardComponent>;
  const usage = signal(new Map());
  const beans = signal(new Map<string, { name: string; finished?: boolean }>());
  let storedBrews: unknown[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }
  /** The line below the name, its parts joined as they are shown. */
  function sub(): string {
    return [...element().querySelectorAll('.sub .part')]
      .map((part) => part.textContent)
      .join(' · ');
  }

  function head(): HTMLButtonElement {
    return element().querySelector('button.head');
  }

  /** The name of the button: the title and what is said after it. */
  function said(): string {
    return head().querySelector('.title').textContent;
  }

  /** The values of `part` of the card, each as its label and what is shown. */
  function valuesIn(part: '.values' | '.extra'): string[] {
    return [...element().querySelectorAll(`${part} .bq-card-value`)].map(
      (cell) => {
        const value = cell.querySelector('dd');
        const shown = value.querySelector('[aria-hidden=true]') ?? value;
        return `${cell.querySelector('dt').textContent}: ${shown.textContent}`
          .replace(/\s+/g, ' ')
          .trim();
      },
    );
  }

  /** What the keys of the opened card say; a symbol says nothing here. */
  function keys(): string[] {
    return [
      ...element().querySelectorAll<HTMLElement>('app-card-actions button'),
    ].map((key) => key.textContent.trim());
  }

  async function show(mill: DeepReadonly<IMill>, expanded = false) {
    fixture = TestBed.createComponent(MillCardComponent);
    fixture.componentRef.setInput('mill', mill);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    usage.set(new Map());
    beans.set(new Map());
    storedBrews = [];
    const settings = new Settings();
    settings.date_format = 'DD.MM.YYYY';
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries: signal([]) } },
        {
          provide: BrewUsageStore,
          useValue: { byMill: usage, storedBrewsOf: () => storedBrews },
        },
        { provide: BeanStore, useValue: { byUuid: beans } },
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
        { provide: UIFileHelper, useValue: {} },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      MILL_SCALE_KIND_NUMBER: 'Zahl',
      MILL_SCALE_KIND_TEXT: 'Freitext',
      MILL_KIND_ELECTRIC: 'Elektrische Mühle',
      MILL_SCALE_KIND_CLICKS: 'Klicks',
      BREW_FIELD: { CLICKS: 'Klicks' },
      MILL_GRIND_SAY_CLICKS: '{{value}} Klicks',
      MILL_SPEED: 'Drehzahl',
      MILL_SPEED_UNIT: 'U/min',
      MILL_SPEED_UNIT_SAY: 'Umdrehungen pro Minute',
      MILL_CARD_LAST_BEAN: 'Zuletzt mit',
      MILL_CARD_LAST_GRIND_SCREEN_READER: 'Letzter Mahlgrad {{grindSize}}',
      MILL_CARD_GRIND: 'Mahlgrad',
      EQUIPMENT_CARD_BREWS_ONE: 'Brühung',
      EQUIPMENT_CARD_BREWS_OTHER: 'Brühungen',
      MILL_CARD_SAY_ARCHIVED: 'archiviert',
      PREPARATION_LIST_BREWS_ONE: '{{count}} Brühung',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} Brühungen',
      MILL_GRIND_SAY_NUMBER: '{{value}}',
      MILL_SCALE_KIND: 'Art der Skala',
      PREPARATION_LIST_TODAY: 'heute',
      PREPARATION_LIST_YESTERDAY: 'gestern',
      PREPARATION_LIST_DATE: 'D. MMM',
      PREPARATION_LIST_DATE_YEAR: 'D. MMM YYYY',
      LAST_USED_GRIND_SIZE_SETTING: 'Letzter Mahlgrad',
      LAST_USE: 'Zuletzt verwendet',
      CONNECT: 'Verbinden',
      GRINDER: {
        NEVER_CONNECTED: 'noch nicht verbunden',
        AWAY: 'nicht verbunden',
        CONNECTED: 'verbunden',
      },
      MACHINE_PAGE: {
        CONNECTS_ITSELF: 'Verbindet sich in der Brühung von selbst.',
      },
      EDIT: 'Bearbeiten',
      DETAIL_ALL: 'Alle Details',
      MILL_UNARCHIVE: 'Zurückholen',
    });
    translate.use('de');
  });

  describe('with a Bluetooth grinder', () => {
    const connectedMillDevice = {
      type: GrinderType.BOOKOO_MOTTO,
      bluetoothId: 'AA:BB',
      bluetoothName: '',
      label: '',
      stayConnected: true,
    };
    const MOTTO = { model: 'bookoo-motto-80' };

    /** The line with its state, the name of the card, the keys and the red one. */
    const told = async (fields: Partial<IMill>) => {
      await show(niche(fields), true);
      const red = element().querySelector('app-card-actions .bq-primary');
      return {
        standing: element().querySelector('app-standing')?.textContent.trim(),
        said: said(),
        keys: keys().slice(1, -1),
        red: red?.textContent.trim(),
        itself: element().querySelector('.itself')?.textContent.trim(),
      };
    };

    it('asks in red to connect one that was never connected', async () => {
      expect(await told(MOTTO)).toEqual({
        standing: 'noch nicht verbunden',
        said: 'Niche Zero, noch nicht verbunden, Elektrische Mühle',
        keys: ['Bearbeiten', 'Verbinden'],
        red: 'Verbinden',
        itself: undefined,
      });
    });

    it('offers to connect it quietly, as a brew does that by itself', async () => {
      expect(await told({ ...MOTTO, connectedMillDevice })).toEqual({
        standing: 'nicht verbunden',
        said: 'Niche Zero, nicht verbunden, Elektrische Mühle',
        keys: ['Bearbeiten', 'Verbinden'],
        red: undefined,
        itself: 'Verbindet sich in der Brühung von selbst.',
      });
      const asked: string[] = [];
      fixture.componentInstance.action.subscribe((role) => asked.push(role));
      element()
        .querySelectorAll<HTMLElement>('app-card-actions .pill')[1]
        .click();
      expect(asked).toEqual(['RECONNECT_GRINDER']);
    });

    it('offers nothing once it is connected, archived or cannot be connected', async () => {
      TestBed.inject(DeviceState).setGrinder({
        device_id: 'AA:BB',
        device_name: '',
      } as GrinderDevice);
      expect(await told({ ...MOTTO, connectedMillDevice })).toEqual({
        standing: 'verbunden',
        said: 'Niche Zero, verbunden, Elektrische Mühle',
        keys: ['Bearbeiten'],
        red: undefined,
        itself: undefined,
      });
      // As quiet as the line below the name.
      expect(
        getComputedStyle(element().querySelector('app-standing')).fontWeight,
      ).toBe('400');
      for (const fields of [
        { ...MOTTO, connectedMillDevice, finished: true },
        { model: 'niche-zero' },
        { model: '' },
      ]) {
        const { standing, keys: shown } = await told(fields);
        expect(standing).toBeUndefined();
        expect(shown).not.toContain('Verbinden');
      }
    });
  });

  /** Unix seconds of noon `days` before today. */
  function daysAgo(days: number): number {
    return moment()
      .startOf('day')
      .subtract(days, 'days')
      .add(12, 'hours')
      .unix();
  }

  /** The usage of the grinder with `lastBrew`, brewed `days` ago. */
  function used(brews: number, lastBrew: object = {}, days = 0): void {
    usage.set(
      new Map([
        [
          'm1',
          {
            brews,
            lastBrew: {
              config: { unix_timestamp: daysAgo(days) },
              ...lastBrew,
            },
          },
        ],
      ]),
    );
  }

  const NUMBERS = {
    grind_scale: { kind: 'number', min: 0, max: 50, step: 0.5 },
  } as Partial<IMill>;

  it('shows the month of the last use short and says it in full', async () => {
    // Other tests may leave a locale whose months have one form only.
    const locale = moment.locale();
    moment.locale('en');
    try {
      const at = moment('2024-02-26T12:00:00').unix();
      used(3, { config: { unix_timestamp: at } });
      await show(niche(), true);

      expect(valuesIn('.extra')).toContain('Zuletzt verwendet: 26. Feb 2024');
      expect(
        element().querySelector('.extra dd .visually-hidden')?.textContent,
      ).toBe('26. February 2024');
      // The last use is a value of the open card, as for a water.
      expect(said()).toBe('Niche Zero, 3 Brühungen');
    } finally {
      moment.locale(locale);
    }
  });

  it('says the card anew when the language of the app changes', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_KIND_ELECTRIC: 'Electric grinder',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
      EQUIPMENT_CARD_BREWS_OTHER: 'Brews',
    });
    usage.set(new Map([['m1', { brews: 1234 }]]));
    await show(niche({ model: 'niche-zero' }));
    expect(sub()).toBe('Elektrische Mühle');
    expect(valuesIn('.values')).toEqual(['Brühungen: 1.234']);

    translate.use('en');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(sub()).toBe('Electric grinder');
    expect(valuesIn('.values')).toEqual(['Brews: 1,234']);
    expect(said()).toBe('Niche Zero, Electric grinder, 1,234 brews');
  });

  it('shows the kind below the name, brews and last grind size at their places', async () => {
    used(1234, { grind_size: '12.5', mill_speed: 900 }, 1);
    await show(niche({ model: 'niche-zero', ...NUMBERS }));

    expect(sub()).toBe('Elektrische Mühle');
    expect(valuesIn('.values')).toEqual(['Brühungen: 1.234', 'Mahlgrad: 12,5']);
    expect(said()).toBe(
      'Niche Zero, Elektrische Mühle, 1.234 Brühungen, Letzter Mahlgrad 12,5',
    );
    expect(
      element().querySelector('app-thumb ion-icon').getAttribute('name'),
    ).toBe('beanconqueror-mill-electric');
    expect(element().querySelector('.extra')).toBeNull();
    expect(element().querySelector('app-card-actions')).toBeNull();
  });

  it('counts a single brew, and what the grinder counts in with the grind size', async () => {
    used(1, { grind_size: '24' });
    await show(
      niche({
        grind_scale: { kind: 'clicks', min: 0, max: 40, step: 1, rc: false },
      }),
    );

    expect(valuesIn('.values')).toEqual(['Brühung: 1', 'Mahlgrad: 24 Klicks']);
    expect(said()).toBe('Niche Zero, 1 Brühung, Letzter Mahlgrad 24 Klicks');
  });

  it('takes the last grind size that was entered, with the speed of its brew', async () => {
    used(2, { grind_size: '', mill_speed: 400, bean: 'b2' });
    storedBrews = [
      {
        grind_size: '14.5',
        mill_speed: 900,
        config: { unix_timestamp: daysAgo(3) },
      },
    ];
    await show(niche(NUMBERS), true);

    expect(valuesIn('.values')).toContain('Mahlgrad: 14,5');
    expect(valuesIn('.extra')).toContain('Drehzahl: 900 U/min');
  });

  it('opens to kind of scale, last use, the last bean and speed, its actions last', async () => {
    beans.set(new Map([['b1', { name: 'Kiambu AA', finished: true }]]));
    used(1234, { grind_size: '12.5', mill_speed: 900, bean: 'b1' });
    await show(niche(NUMBERS), true);

    // The bean also where it is archived by now.
    expect(valuesIn('.extra')).toEqual([
      'Art der Skala: Zahl',
      'Zuletzt verwendet: heute',
      'Zuletzt mit: Kiambu AA',
      'Drehzahl: 900 U/min',
    ]);
    const actions = element().querySelector('app-card-actions');
    const list = element().querySelector('.extra dl');
    expect(
      actions.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    expect(list.closest('[aria-hidden]')).toBeNull();
  });

  it('leaves out a speed of 0 and a bean that was deleted', async () => {
    used(3, { grind_size: '12.5', mill_speed: 0, bean: 'gone' });
    await show(niche(NUMBERS), true);

    expect(valuesIn('.extra')).toEqual([
      'Art der Skala: Zahl',
      'Zuletzt verwendet: heute',
    ]);
  });

  it('sets a grind size in a word as a text, one of digits as a number', async () => {
    for (const [grind, isNumber] of [
      ['sehr fein', false],
      ['2.4.7', true],
      ['3B', true],
    ] as const) {
      used(7, { grind_size: grind });
      await show(niche());
      const value = element().querySelector('[data-key=grind] dd');
      expect(value.textContent.trim()).toBe(grind);
      expect(value.classList.contains('figure'))
        .withContext(grind)
        .toBe(isNumber);
    }
  });

  it('gives a grind size in many words the width of the opened card only', async () => {
    used(4, { grind_size: 'kurz vor der Vier' });
    await show(niche());
    expect(valuesIn('.values')).toEqual(['Brühungen: 4']);
    expect(said()).toBe('Niche Zero, 4 Brühungen');

    await show(niche(), true);
    expect(valuesIn('.values')).toEqual(['Brühungen: 4']);
    expect(valuesIn('.extra')).toEqual([
      'Art der Skala: Freitext',
      'Zuletzt verwendet: heute',
      'Letzter Mahlgrad: kurz vor der Vier',
    ]);
  });

  it('guesses no kind: the neutral drawing and no line below the name', async () => {
    used(2);
    await show(niche());

    expect(sub()).toBe('');
    expect(valuesIn('.values')).toEqual(['Brühungen: 2']);
    expect(
      element().querySelector('app-thumb ion-icon').getAttribute('name'),
    ).toBe('beanconqueror-mill');
  });

  it('shows the photo, no places without brews, and says that it is archived', async () => {
    await show(niche({ finished: true, attachments: ['mill.jpg'] }), true);

    expect(said()).toBe('Niche Zero, archiviert');
    expect(sub()).toBe('');
    // The archive is said by the head it stands under, not by every card.
    expect(element().querySelector('.side')).toBeNull();
    expect(element().querySelector('app-thumb async-image')).not.toBeNull();
    expect(element().querySelector('[bqValues]')).toBeNull();
    expect(valuesIn('.extra')).toEqual(['Art der Skala: Freitext']);
  });

  it('adds the row to all details, Edit and "…" when open and reports them', async () => {
    await show(niche(), true);
    const chosen: string[] = [];
    fixture.componentInstance.action.subscribe((id) => chosen.push(id));
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);

    expect(keys()).toEqual(['Alle Details', 'Bearbeiten', '']);
    for (const key of element().querySelectorAll<HTMLElement>(
      'app-card-actions button',
    )) {
      key.click();
    }
    expect(chosen).toEqual(['DETAIL', 'EDIT']);
    expect(more).toBe(1);
  });

  it('offers Restore in red on an archived card', async () => {
    await show(niche({ finished: true }), true);
    const chosen: string[] = [];
    fixture.componentInstance.action.subscribe((id) => chosen.push(id));

    expect(keys()).toEqual(['Alle Details', 'Bearbeiten', 'Zurückholen', '']);
    const red = element().querySelectorAll<HTMLElement>('.bq-primary');
    expect(red.length).toBe(1);
    red[0].click();
    expect(chosen).toEqual(['UNARCHIVE']);
  });

  it('opens the sheet of "…" on a long press', async () => {
    await show(niche());
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);

    fixture.debugElement
      .query((node) => node.name === 'app-list-row')
      .triggerEventHandler('held');

    expect(more).toBe(1);
  });
});
