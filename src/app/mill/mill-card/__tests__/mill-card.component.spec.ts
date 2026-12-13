import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { IMill } from '../../../../interfaces/mill/iMill';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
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

  async function show(mill: DeepReadonly<IMill>, expanded = false) {
    fixture = TestBed.createComponent(MillCardComponent);
    fixture.componentRef.setInput('mill', mill);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    usage.set(new Map());
    const settings = new Settings();
    settings.date_format = 'DD.MM.YYYY';
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: MillStore, useValue: { entries: signal([]) } },
        {
          provide: BrewUsageStore,
          useValue: { byMill: usage, storedBrewsOf: () => [] },
        },
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
        { provide: UIFileHelper, useValue: {} },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      MILL_SCALE_KIND_NUMBER: 'Zahl',
      MILL_SCALE_KIND_TEXT: 'Freitext',
      MILL_KIND_ELECTRIC: 'Elektrische Mühle',
      MILL_CARD_SAY_LAST: 'zuletzt {{date}}',
      MILL_CARD_SAY_ARCHIVED: 'archiviert',
      PREPARATION_LIST_BREWS_ONE: '{{count}} Brühung',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} Brühungen',
      MILL_GRIND_SAY_NUMBER: '{{value}}',
      MILL_SCALE_KIND: 'Art der Skala',
      PREPARATION_LIST_SORT_BREWS: 'Brühungen',
      PREPARATION_LIST_TODAY: 'heute',
      PREPARATION_LIST_YESTERDAY: 'gestern',
      PREPARATION_LIST_DATE: 'D. MMM',
      PREPARATION_LIST_DATE_YEAR: 'D. MMM YYYY',
      LAST_USED_GRIND_SIZE_SETTING: 'Letzter Mahlgrad',
      LAST_USE: 'Zuletzt verwendet',
      EDIT: 'Bearbeiten',
      DETAIL: 'Details',
      MILL_UNARCHIVE: 'Zurückholen',
    });
    translate.use('de');
  });

  /** Unix seconds of noon `days` before today. */
  function daysAgo(days: number): number {
    return moment()
      .startOf('day')
      .subtract(days, 'days')
      .add(12, 'hours')
      .unix();
  }

  /** The values of the open card as shown. */
  function facts(): string[] {
    return [...element().querySelectorAll('.bq-facts > div')].map(
      (row) =>
        `${row.querySelector('dt').textContent.trim()}: ${(row.querySelector('dd [aria-hidden]') ?? row.querySelector('dd')).textContent.trim()}`,
    );
  }

  it('shows the month of the last use short and says it in full', async () => {
    // Other tests may leave a locale whose months have one form only.
    const locale = moment.locale();
    moment.locale('en');
    try {
      const at = moment('2024-02-26T12:00:00').unix();
      usage.set(
        new Map([
          ['m1', { brews: 3, lastBrew: { config: { unix_timestamp: at } } }],
        ]),
      );
      await show(niche(), true);

      // V5 3.2: the last use is a value of the open card, as for a water.
      expect(sub()).toBe('3 Brühungen');
      expect(said()).toBe('Niche Zero, 3 Brühungen');
      expect(facts()).toContain('Zuletzt verwendet: 26. Feb 2024');
      expect(
        element().querySelector('.bq-facts dd .visually-hidden')?.textContent,
      ).toBe('26. February 2024');
    } finally {
      moment.locale(locale);
    }
  });

  it('says the card anew when the language of the app changes', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_KIND_ELECTRIC: 'Electric grinder',
      PREPARATION_LIST_BREWS_ONE: '{{count}} brew',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
    });
    usage.set(new Map([['m1', { brews: 1234 }]]));
    await show(niche({ model: 'niche-zero' }));
    expect(sub()).toBe('Elektrische Mühle · 1.234 Brühungen');

    translate.use('en');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(sub()).toBe('Electric grinder · 1,234 brews');
    expect(said()).toBe('Niche Zero, Electric grinder, 1,234 brews');
  });

  it('shows the kind and the brews below the name, no values while closed (V5 T10, 3.2)', async () => {
    usage.set(
      new Map([
        [
          'm1',
          {
            brews: 1234,
            lastBrew: {
              grind_size: '12.5',
              config: { unix_timestamp: daysAgo(1) },
            },
          },
        ],
      ]),
    );
    await show(
      niche({
        model: 'niche-zero',
        grind_scale: { kind: 'number', min: 0, max: 50, step: 0.5 },
      }),
    );

    expect(sub()).toBe('Elektrische Mühle · 1.234 Brühungen');
    expect(said()).toBe('Niche Zero, Elektrische Mühle, 1.234 Brühungen');
    expect(
      element().querySelector('app-thumb ion-icon').getAttribute('name'),
    ).toBe('beanconqueror-mill-electric');
    expect(element().querySelector('.values').textContent.trim()).toBe('');
    expect(element().querySelector('.bq-facts')).toBeNull();
    expect(element().querySelector('app-card-actions')).toBeNull();
  });

  it('opens to kind of scale, last grind size and last use, its actions last, the brews only once (V5-01 b)', async () => {
    usage.set(
      new Map([
        [
          'm1',
          {
            brews: 1234,
            lastBrew: {
              grind_size: '12.5',
              config: { unix_timestamp: daysAgo(0) },
            },
          },
        ],
      ]),
    );
    await show(
      niche({ grind_scale: { kind: 'number', min: 0, max: 50, step: 0.5 } }),
      true,
    );

    expect(facts()).toEqual([
      'Art der Skala: Zahl',
      'Letzter Mahlgrad: 12,5',
      'Zuletzt verwendet: heute',
    ]);
    const actions = element().querySelector('app-card-actions');
    const list = element().querySelector('.bq-facts');
    expect(
      actions.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    expect(list.closest('[aria-hidden]')).toBeNull();
  });

  it('guesses no kind: the neutral drawing and the brews only', async () => {
    usage.set(
      new Map([
        [
          'm1',
          { brews: 2, lastBrew: { config: { unix_timestamp: daysAgo(0) } } },
        ],
      ]),
    );
    await show(niche());

    expect(sub()).toBe('2 Brühungen');
    expect(
      element().querySelector('app-thumb ion-icon').getAttribute('name'),
    ).toBe('beanconqueror-mill');
  });

  it('shows the photo in its tile and dashes without brews, and says that it is archived', async () => {
    await show(niche({ finished: true, attachments: ['mill.jpg'] }), true);

    expect(said()).toBe('Niche Zero, archiviert');
    expect(sub()).toBe('');
    // The archive is said by the head it stands under, not by every card.
    expect(element().querySelector('.side')).toBeNull();
    expect(element().querySelector('app-thumb async-image')).not.toBeNull();
    expect(facts()).toEqual([
      'Art der Skala: Freitext',
      'Letzter Mahlgrad: –',
      'Zuletzt verwendet: –',
    ]);
  });

  it('adds Edit, Details and "…" when open and reports them', async () => {
    await show(niche(), true);
    const chosen: string[] = [];
    fixture.componentInstance.action.subscribe((id) => chosen.push(id));
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);

    const places = [
      ...element().querySelectorAll<HTMLButtonElement>(
        'app-card-actions button',
      ),
    ];
    expect(places.map((place) => place.textContent.trim())).toEqual([
      'Bearbeiten',
      'Details',
      '',
    ]);
    places[1].click();
    places[2].click();
    expect(chosen).toEqual(['DETAIL']);
    expect(more).toBe(1);
  });

  it('offers Restore instead of Details on an archived card (V4 2d)', async () => {
    await show(niche({ finished: true }), true);
    const chosen: string[] = [];
    fixture.componentInstance.action.subscribe((id) => chosen.push(id));

    const places = [
      ...element().querySelectorAll<HTMLButtonElement>(
        'app-card-actions button',
      ),
    ];
    expect(places.map((place) => place.textContent.trim())).toEqual([
      'Bearbeiten',
      'Zurückholen',
      '',
    ]);
    places[1].click();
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
