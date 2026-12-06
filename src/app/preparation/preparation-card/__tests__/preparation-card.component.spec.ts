// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../../services/uiPreparationHelper';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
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
            speedUsed: false,
            timerUsed: false,
          },
        ],
      ]),
    );
    powers.set(new Map());
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: BrewUsageStore, useValue: { byPreparation: usage } },
        { provide: PreparationMenu, useValue: { powers } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      PREPARATION_LIST_TODAY: 'heute',
      PREPARATION_STYLE_POUR_OVER: 'Handfilter',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} Brühungen',
      PREPARATION_LIST_BREWS_ONE: '{{count}} Brühung',
      PREPARATION_LIST_TOOLS: 'Zubehör: {{tools}}',
      PREPARATION_LIST_IN_ARCHIVE: 'im Archiv',
      PREPARATION_LIST_MACHINE_STANDBY: 'Standby',
      PREPARATION_LIST_ALL_DETAILS: 'Alle Details',
      PREPARATION_DEVICE: { TYPE: { SANREMO_YOU: 'Sanremo YOU' } },
    });
    translate.use('de');
    fixture = TestBed.createComponent(PreparationCardComponent);
    fixture.componentRef.setInput('preparation', method());
    await settle();
  });

  it('shows the style and the brews as a sentence, said as one name', () => {
    expect(element().querySelector('.sub').textContent).toBe('Handfilter');
    expect(element().querySelector('.sentence').textContent).toBe(
      '412 Brühungen · heute',
    );
    expect(element().querySelector('.title').textContent).toBe(
      'V60 02, Handfilter, 412 Brühungen, heute',
    );
    expect(element().querySelector('app-action-bar')).toBeNull();
    expect(
      element().querySelector('[data-preparation]') ??
        element().getAttribute('data-preparation'),
    ).toBe('v60');
  });

  it('opens with the bar right below the head, then its tools and all details', async () => {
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

    expect(element().querySelector('.panel app-action-bar')).not.toBeNull();
    const places = [
      ...element().querySelectorAll('app-action-bar button span'),
    ].map((place) => place.textContent);
    expect(places).toEqual([
      'EDIT',
      'PREPARATION_ACTION_BREW',
      'ACTION_BAR_MORE',
    ]);
    expect(element().querySelector('.extra .tools').textContent).toBe(
      'Zubehör: Melodrip',
    );

    let details = 0;
    fixture.componentInstance.details.subscribe(() => details++);
    element().querySelector<HTMLElement>('.extra .details').click();
    expect(details).toBe(1);

    const actions: string[] = [];
    fixture.componentInstance.action.subscribe((role) => actions.push(role));
    element().querySelector<HTMLElement>('app-action-bar button').click();
    expect(actions).toEqual(['EDIT']);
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
    expect(element().querySelector('.sub').textContent).toBe('Sanremo YOU');

    powers.set(new Map([['v60', 'off']]));
    await settle();
    expect(element().querySelector('.sub').textContent).toBe(
      'Sanremo YOU · Standby',
    );
    expect(element().querySelector('.title').textContent).toContain(
      ', im Archiv',
    );
  });

  it('draws the symbol of Barista on its place, not an empty spot', async () => {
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

    const names = [
      ...element().querySelectorAll('app-action-bar button ion-icon'),
    ].map((icon) => icon.getAttribute('name'));
    expect(names).toContain('flash-outline');
    // Ionicons keeps what addIcons registered on window.Ionicons.map.
    const registered = (
      window as unknown as { Ionicons: { map: Map<string, string> } }
    ).Ionicons.map;
    expect(names.filter((name) => !registered.has(name))).toEqual([]);
  });

  it('lifts while its menu is open', async () => {
    fixture.componentRef.setInput('menuOpen', true);
    await settle();
    expect(element().classList).toContain('lifted');
  });
});
