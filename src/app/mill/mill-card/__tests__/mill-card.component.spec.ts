import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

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
      imports: [TranslateModule.forRoot()],
      providers: [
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
      MILL_CARD_SAY_BREWS_ONE: '1 Brühung',
      MILL_CARD_SAY_BREWS_OTHER: '{{count}} Brühungen',
      MILL_CARD_SAY_LAST: 'zuletzt {{date}}',
      MILL_CARD_SAY_GRIND: 'letzter Mahlgrad {{grind}}',
      MILL_CARD_SAY_ARCHIVED: 'archiviert',
      MILL_CARD_ARCHIVED: 'Archiviert',
      MILL_GRIND_SAY_NUMBER: '{{value}}',
      PAGE_HOME_TOTAL_BREWS: 'Brühungen',
      LAST_USE: 'Zuletzt',
      LAST_USED_GRIND_SIZE_SETTING: 'Mahlgrad',
      EDIT: 'Bearbeiten',
      DETAIL: 'Details',
    });
    translate.use('de');
  });

  it('names the card with its values in words and shows three values', async () => {
    usage.set(
      new Map([
        [
          'm1',
          {
            brews: 1234,
            lastBrew: {
              grind_size: '12.5',
              config: { unix_timestamp: 1_772_265_600 },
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

    expect(said()).toBe(
      'Niche Zero, Elektrische Mühle, Zahl, 1.234 Brühungen, zuletzt 28.02.2026, letzter Mahlgrad 12,5',
    );
    expect(element().querySelector('.sub').textContent).toBe(
      'Elektrische Mühle · Zahl',
    );
    const values = [...element().querySelectorAll('.pair .value')].map(
      (value) => value.textContent,
    );
    expect(values).toEqual(['1.234', '28.02.2026', '12,5']);
    expect(element().querySelector('app-card-actions')).toBeNull();
  });

  it('shows dashes without brews and says that it is archived', async () => {
    await show(niche({ finished: true }));

    expect(said()).toBe('Niche Zero, Freitext, 0 Brühungen, archiviert');
    expect(element().querySelector('.side').textContent).toBe('Archiviert');
    const values = [...element().querySelectorAll('.pair .value')].map(
      (value) => value.textContent,
    );
    expect(values).toEqual(['0', '–', '–']);
  });

  it('adds Edit, Details and "…" below its values when open and reports them', async () => {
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

  it('opens the sheet of "…" on a long press', async () => {
    await show(niche());
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);

    fixture.debugElement
      .query((node) => node.name === 'app-list-row')
      .triggerEventHandler('long-press', new Event('touchstart'));

    expect(more).toBe(1);
  });
});
