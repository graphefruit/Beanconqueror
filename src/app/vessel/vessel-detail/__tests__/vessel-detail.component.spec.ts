import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Vessel } from '../../../../classes/vessel/vessel';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { VesselDetailComponent } from '../vessel-detail.component';

function carafe(weight = 238): DeepReadonly<IVessel> {
  const vessel = Object.assign(new Vessel(), { name: 'Carafe', weight });
  vessel.config.uuid = 'v1';
  return JSON.parse(JSON.stringify(vessel)) as IVessel;
}

const BREWS = [
  { config: { unix_timestamp: 100 }, method_of_preparation: 'v60' },
  { config: { unix_timestamp: 200 }, method_of_preparation: 'kalita' },
  { config: { unix_timestamp: 300 }, method_of_preparation: 'v60' },
];

describe('VesselDetailComponent', () => {
  let fixture: ComponentFixture<VesselDetailComponent>;
  const usage = signal(new Map<string, object>());
  let showAssociatedBrews: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const values = () =>
    [...element().querySelectorAll('app-value-row .pair')].map((pair) =>
      [...pair.querySelectorAll('.label, .value [aria-hidden]')]
        .map((one) => one.textContent.replace(/\u00a0/g, ' '))
        .join(': '),
    );
  const rows = (selector: string) =>
    [...element().querySelectorAll(`${selector} .visually-hidden`)].map(
      (one) => one.textContent,
    );

  async function show(vessel: DeepReadonly<IVessel>, titleId = '') {
    fixture = TestBed.createComponent(VesselDetailComponent);
    fixture.componentRef.setInput('vessel', vessel);
    fixture.componentRef.setInput('titleId', titleId);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    usage.set(new Map());
    showAssociatedBrews = jasmine
      .createSpy('showAssociatedBrews')
      .and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: BrewUsageStore,
          useValue: {
            byVessel: usage,
            storedBrewsOf: () => BREWS,
          },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([
              { name: 'V60', config: { uuid: 'v60' } },
              { name: 'Kalita', config: { uuid: 'kalita' } },
            ]),
          },
        },
        { provide: UIBrewHelper, useValue: { showAssociatedBrews } },
      ],
    });
    TestBed.overrideComponent(VesselDetailComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      PREPARATION_LIST_BREWS_ONE: '{{count}} brew',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
      SETTINGS_STEPPER: { UNIT_GRAMS: 'grams' },
      VESSEL: { BREWS_WITH: 'Brews with this vessel' },
    });
    translate.use('en');
  });

  it('shows the empty weight, no brews and no use of a new vessel', async () => {
    await show(carafe(0));

    expect(element().querySelector('h1')).toBeNull();
    expect(element().querySelector('h2.title').textContent.trim()).toBe(
      'Carafe',
    );
    expect(values()).toEqual([
      'VESSEL.EMPTY_WEIGHT: –',
      'NAV_BREWS: 0',
      'LAST_USE: –',
    ]);
    expect(
      element().querySelector('app-value-row .date [aria-hidden]').textContent,
    ).toBe('–');
    expect(element().querySelectorAll('ion-item').length).toBe(0);
  });

  it('is titled by the weight a vessel is named by, in the language', async () => {
    await show({ ...carafe(), name: '238 g' });

    expect(element().querySelector('h2.title').textContent.trim()).toBe(
      '238\u00a0g',
    );
  });

  it('lists the methods of its brews and opens its brews', async () => {
    usage.set(new Map([['v1', { brews: 3, lastBrew: BREWS[2] }]]));
    await show(carafe(), 'pane-title');

    expect(element().querySelector('h2#pane-title').textContent.trim()).toBe(
      'Carafe',
    );
    expect(values().slice(0, 2)).toEqual([
      'VESSEL.EMPTY_WEIGHT: 238 g',
      'NAV_BREWS: 3',
    ]);
    expect(rows('ion-list:not(.use)')).toEqual([
      'V60, 2 brews',
      'Kalita, 1 brew',
    ]);
    expect(rows('.use')).toEqual(['Brews with this vessel, 3 brews']);

    element().querySelector<HTMLElement>('.use ion-item').click();
    expect(showAssociatedBrews).toHaveBeenCalledOnceWith('v1', 'vessel');
  });
});
