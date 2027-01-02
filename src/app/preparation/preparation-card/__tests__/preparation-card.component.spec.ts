import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { ThumbnailService } from '../../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../stores/brews/brew-usage.store';
import { PreparationMenu } from '../../preparation-menu';
import { PreparationCardComponent } from '../preparation-card.component';

function method(fields: Partial<IPreparation> = {}): IPreparation {
  const entry = new Preparation();
  entry.name = 'V60 02';
  entry.config.uuid = 'v60';
  entry.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  Object.assign(entry, fields);
  return JSON.parse(JSON.stringify(entry)) as IPreparation;
}

describe('PreparationCardComponent', () => {
  const usage = signal(new Map<string, EquipmentUsage>());
  const powers = signal(new Map<string, string>());
  let fixture: ComponentFixture<PreparationCardComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }
  /** The line below the name, its parts joined as they are shown. */
  function sub(): string {
    return [...element().querySelectorAll('.sub .part')]
      .map((part) => part.textContent)
      .join(' · ');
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

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    usage.set(
      new Map([
        [
          'v60',
          {
            brews: 412,
            grindWeight: 0,
            quantity: 0,
            beans: new Set<string>(),
            lastBrew: { config: { unix_timestamp: moment().unix() } },
          },
        ],
      ]),
    );
    powers.set(new Map());
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BrewUsageStore, useValue: { byPreparation: usage } },
        { provide: PreparationMenu, useValue: { powers } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      PREPARATION_LIST_TODAY: 'heute',
      PREPARATION_LIST_DATE_YEAR: 'D. MMM YYYY',
      PREPARATION_STYLE_POUR_OVER: 'Handfilter',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} Brühungen',
      PREPARATION_LIST_BREWS_ONE: '{{count}} Brühung',
      PREPARATION_TOOLS: 'Zubehör',
      PREPARATION_DETAIL_FIELDS: 'Felder',
      PREPARATION_CARD_OWN_FIELDS: 'eigene',
      EQUIPMENT_CARD_BREWS_OTHER: 'Brühungen',
      EQUIPMENT_CARD_LAST_USED: 'zuletzt',
      EQUIPMENT_CARD_DATE_OTHER_YEAR: 'MMM YYYY',
      LAST_USE: 'Zuletzt verwendet',
      MILL_CARD_SAY_LAST: 'zuletzt {{date}}',
      PREPARATION_LIST_MACHINE_ON: 'an',
      PREPARATION_LIST_IN_ARCHIVE: 'im Archiv',
      PREPARATION_LIST_MACHINE_STANDBY: 'Standby',
      PREPARATION_DEVICE: { TYPE: { SANREMO_YOU: 'Sanremo YOU' } },
    });
    translate.use('de');
    fixture = TestBed.createComponent(PreparationCardComponent);
    fixture.componentRef.setInput('preparation', method());
    await settle();
  });

  it('shows the drawing of its type on the tile of every list', () => {
    const thumb = element().querySelector('app-thumb');
    expect(thumb.getAttribute('aria-hidden')).toBe('true');
    expect(thumb.querySelector('ion-icon').getAttribute('name')).toMatch(
      /^beanconqueror-preparation/,
    );
  });

  it('shows the photo of a machine over a portafilter, and an own photo before it', async () => {
    spyOn(TestBed.inject(ThumbnailService), 'getThumbnailSrc').and.resolveTo(
      'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=',
    );
    fixture.componentRef.setInput(
      'preparation',
      method({ type: PREPARATION_TYPES.SANREMO_YOU }),
    );
    await settle();
    let thumb = element().querySelector('app-thumb');
    // Angular sets the name as a property, not as an attribute.
    expect((thumb.querySelector('ion-icon') as { name?: string }).name).toBe(
      'beanconqueror-preparation-portafilter',
    );
    expect(thumb.querySelector(':scope > img').getAttribute('src')).toBe(
      'assets/custom-ion-icons/beanconqueror-preparation-sanremo-you.svg',
    );
    expect(thumb.querySelector('async-image')).toBeNull();

    fixture.componentRef.setInput(
      'preparation',
      method({
        type: PREPARATION_TYPES.SANREMO_YOU,
        attachments: ['mine.jpg'],
      }),
    );
    await settle();
    thumb = element().querySelector('app-thumb');
    expect(thumb.querySelector('async-image')).not.toBeNull();
    expect(thumb.querySelector(':scope > img')).toBeNull();
  });

  it('says the card anew when the language of the app changes', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      PREPARATION_LIST_TODAY: 'today',
      PREPARATION_STYLE_POUR_OVER: 'Pour-over',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
      EQUIPMENT_CARD_BREWS_OTHER: 'Brews',
      EQUIPMENT_CARD_LAST_USED: 'last used',
    });
    usage.update(
      (all) => new Map([['v60', { ...all.get('v60'), brews: 1234 }]]),
    );
    await settle();
    expect(sub()).toBe('Handfilter');
    expect(valuesIn('.values')).toEqual(['Brühungen: 1.234', 'zuletzt: heute']);

    translate.use('en');
    await settle();

    expect(sub()).toBe('Pour-over');
    expect(valuesIn('.values')).toEqual(['Brews: 1,234', 'last used: today']);
  });

  it('shows the style below the name, brews and last use at their places, said as one name', () => {
    expect(sub()).toBe('Handfilter');
    expect(valuesIn('.values')).toEqual(['Brühungen: 412', 'zuletzt: heute']);
    expect(element().querySelector('.title').textContent).toBe(
      'V60 02, Handfilter, 412 Brühungen, zuletzt heute',
    );
    expect(element().querySelector('app-card-actions')).toBeNull();
    expect(
      element().querySelector('[data-preparation]') ??
        element().getAttribute('data-preparation'),
    ).toBe('v60');
  });

  it('shows only month and year of a last use in another year, the day once opened, and says it in full', async () => {
    // Other tests may leave a locale whose months have one form only.
    const locale = moment.locale();
    moment.locale('en');
    try {
      const at = moment('2024-02-26T12:00:00').unix();
      usage.set(
        new Map([
          [
            'v60',
            {
              ...usage().get('v60'),
              lastBrew: { config: { unix_timestamp: at } },
            },
          ],
        ]),
      );
      await settle();

      expect(valuesIn('.values')).toContain('zuletzt: Feb 2024');
      expect(element().querySelector('.title').textContent).toBe(
        'V60 02, Handfilter, 412 Brühungen, zuletzt 26. February 2024',
      );

      fixture.componentRef.setInput('expanded', true);
      await settle();
      expect(valuesIn('.extra')).toEqual(['Zuletzt verwendet: 26. Feb 2024']);
    } finally {
      moment.locale(locale);
    }
  });

  it('opens with its tools, then its buttons at the end of the card, no foot', async () => {
    fixture.componentRef.setInput(
      'preparation',
      method({
        tools: [
          { name: 'Melodrip', archived: false },
          { name: 'Old', archived: true },
        ] as IPreparation['tools'],
      }),
    );
    fixture.componentRef.setInput('expanded', true);
    await settle();

    expect(element().querySelector('.panel app-card-actions')).not.toBeNull();
    const extra = element().querySelector('.extra');
    expect(extra.nextElementSibling).toBe(element().querySelector('.panel'));
    const places = [
      ...element().querySelectorAll('app-card-actions button.pill'),
    ].map((place) => place.textContent.trim());
    expect(places).toEqual(['EDIT', 'PREPARATION_ACTION_BREW']);
    expect(valuesIn('.extra')).toEqual(['Zubehör: Melodrip']);
    expect(element().querySelector('.pill.bq-primary').textContent.trim()).toBe(
      'PREPARATION_ACTION_BREW',
    );

    const actions: string[] = [];
    fixture.componentInstance.action.subscribe((role) => actions.push(role));
    element().querySelector<HTMLElement>('app-card-actions button').click();
    expect(actions).toEqual(['DETAIL']);
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);
    element().querySelector<HTMLElement>('app-card-actions .more').click();
    expect(more).toBe(1);
  });

  it('says on the opened card that a method has fields of its own', async () => {
    fixture.componentRef.setInput('expanded', true);
    await settle();
    expect(valuesIn('.extra')).toEqual([]);

    fixture.componentRef.setInput(
      'preparation',
      method({ use_custom_parameters: true }),
    );
    await settle();
    expect(valuesIn('.extra')).toEqual(['Felder: eigene']);
  });

  it('has no places before its first brew', async () => {
    usage.set(new Map());
    await settle();
    expect(element().querySelector('[bqValues]')).toBeNull();
    expect(element().querySelector('.title').textContent).toBe(
      'V60 02, Handfilter',
    );
  });

  it('opens the sheet of "…" on a long press, also while closed', () => {
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);
    const row = fixture.debugElement.query(
      (node) => node.name === 'app-list-row',
    );
    row.triggerEventHandler('held');
    expect(more).toBe(1);
  });

  it('names a machine with the state its menu learned, and the archive', async () => {
    fixture.componentRef.setInput(
      'preparation',
      method({
        finished: true,
        connectedPreparationDevice: {
          type: PreparationDeviceType.SANREMO_YOU,
          url: '',
          customParams: {},
        } as IPreparation['connectedPreparationDevice'],
      }),
    );
    await settle();
    expect(sub()).toBe('Sanremo YOU');
    expect(element().querySelector('.lamp')).toBeNull();

    powers.set(new Map([['v60', 'off']]));
    await settle();
    expect(sub()).toBe('Sanremo YOU · Standby');
    expect(element().querySelector('.lamp').classList).not.toContain('on');

    powers.set(new Map([['v60', 'on']]));
    await settle();
    expect(sub()).toBe('Sanremo YOU · an');
    expect(element().querySelector('.lamp').classList).toContain('on');
    expect(element().querySelector('.title').textContent).toContain(
      ', im Archiv',
    );
  });

  it('does not repeat the machine below a method named as it is', async () => {
    powers.set(new Map([['v60', 'off']]));
    fixture.componentRef.setInput(
      'preparation',
      method({
        name: 'Sanremo YOU',
        connectedPreparationDevice: {
          type: PreparationDeviceType.SANREMO_YOU,
          url: '',
          customParams: {},
        } as IPreparation['connectedPreparationDevice'],
      }),
    );
    await settle();
    expect(sub()).toBe('Standby');
  });

  it('names Barista as the main action with a Sanremo YOU', async () => {
    fixture.componentRef.setInput(
      'preparation',
      method({
        connectedPreparationDevice: {
          type: PreparationDeviceType.SANREMO_YOU,
          url: '',
          customParams: {},
        } as IPreparation['connectedPreparationDevice'],
      }),
    );
    fixture.componentRef.setInput('expanded', true);
    await settle();

    const places = [
      ...element().querySelectorAll('app-card-actions button.pill'),
    ].map((place) => place.textContent.trim());
    expect(places).toEqual(['EDIT', 'PREPARATION_ACTION_BARISTA']);
  });

  it('lifts while its menu is open', async () => {
    fixture.componentRef.setInput('menuOpen', true);
    await settle();
    expect(element().classList).toContain('lifted');
  });
});
