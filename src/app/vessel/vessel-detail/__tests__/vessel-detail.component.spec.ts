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
  const methodsStored = signal<object[]>([]);
  let showAssociatedBrews: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const values = () =>
    [...element().querySelectorAll('app-value-row .pair')].map((pair) =>
      [...pair.querySelectorAll('.label, .value [aria-hidden]')]
        .map((one) => one.textContent.replace(/\u00a0/g, ' '))
        .join(': '),
    );
  const title = () => element().querySelector('app-detail-head h2');
  const methods = () =>
    [...element().querySelectorAll('app-brew-shares li')].map((one) =>
      one.textContent.replace(/\s+/g, ' ').trim(),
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
    methodsStored.set([
      { name: 'V60', config: { uuid: 'v60' } },
      { name: 'Kalita', config: { uuid: 'kalita' } },
    ]);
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
            entries: methodsStored,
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
      NAV_BREWS: 'Brews',
      EQUIPMENT_DETAIL_BREWS_SCREEN_READER: 'Brews, {{brewCount}}',
      VESSEL: { UNNAMED: 'Vessel without a name' },
    });
    translate.use('en');
  });

  it('shows only its head while it has no brew: a jug, the empty weight, no brews and no use', async () => {
    await show(carafe(0));

    expect(element().querySelector('h1')).toBeNull();
    expect(title().textContent.trim()).toBe('Carafe');
    expect(
      element().querySelector<HTMLElement & { name?: string }>(
        'app-detail-head app-thumb ion-icon',
      ).name,
    ).toBe('beanconqueror-nodo-water-jug');
    expect(values()).toEqual([
      'VESSEL.EMPTY_WEIGHT: –',
      'PREPARATION_DETAIL_HEAD_BREWS_OTHER',
      'LAST_USE: –',
    ]);
    expect(element().querySelector('.detail')).toBeNull();
  });

  for (const name of ['238 g', '', '  ']) {
    it(`says of a vessel named "${name}" that it has no name, its weight below`, async () => {
      await show({ ...carafe(), name });

      expect(title().textContent.trim()).toBe('Vessel without a name');
      expect(values()[0]).toBe('VESSEL.EMPTY_WEIGHT: 238 g');
    });
  }

  it('reads a weight stored as text, and none that is no number', async () => {
    await show({ ...carafe(), weight: '96.5' as unknown as number });
    expect(values()[0]).toBe('VESSEL.EMPTY_WEIGHT: 96.5 g');
    await show({ ...carafe(), weight: 'light' as unknown as number });
    expect(values()[0]).toBe('VESSEL.EMPTY_WEIGHT: –');
  });

  it('lists the methods of its brews with a bar each and opens its brews', async () => {
    usage.set(new Map([['v1', { brews: 3, lastBrew: BREWS[2] }]]));
    await show(carafe(), 'pane-title');

    expect(title().id).toBe('pane-title');
    expect(values()[1]).toBe('PREPARATION_DETAIL_HEAD_BREWS_OTHER');
    expect(
      element().querySelectorAll('app-value-row .value')[1].textContent,
    ).toBe('3');
    expect(methods()).toEqual(['V60, 2 brews', 'Kalita, 1 brew']);
    expect(
      [
        ...element().querySelectorAll<HTMLElement>(
          'app-brew-shares app-rest-bar',
        ),
      ].map((bar) => bar.style.getPropertyValue('--bq-rest')),
    ).toEqual(['1', '0.5']);

    const row = element().querySelector<HTMLElement>('.brews');
    // One sentence in place of what is shown.
    expect(row.querySelector('.visually-hidden')?.textContent).toBe('Brews, 3');
    expect(row.querySelector('.entry')?.ariaHidden).toBe('true');
    row.click();
    expect(showAssociatedBrews).toHaveBeenCalledOnceWith('v1', 'vessel');
  });

  it('leaves out the methods where those of its brews are deleted', async () => {
    usage.set(new Map([['v1', { brews: 3, lastBrew: BREWS[2] }]]));
    methodsStored.set([]);
    await show(carafe());
    expect(element().querySelector('[data-group="preparations"]')).toBeNull();
    expect(element().querySelector('.brews')).not.toBeNull();
  });
});
