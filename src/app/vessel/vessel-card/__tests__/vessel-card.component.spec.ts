import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Vessel } from '../../../../classes/vessel/vessel';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { VesselCardComponent } from '../vessel-card.component';

function carafe(fields: Partial<IVessel> = {}): DeepReadonly<IVessel> {
  const vessel = Object.assign(
    new Vessel(),
    { name: 'Hario-Kanne', weight: 238.5 },
    fields,
  );
  vessel.config.uuid = 'v1';
  return JSON.parse(JSON.stringify(vessel)) as IVessel;
}

const BREWS = [
  { config: { unix_timestamp: 100 }, method_of_preparation: 'kalita' },
  { config: { unix_timestamp: 200 }, method_of_preparation: 'v60' },
  { config: { unix_timestamp: 300 }, method_of_preparation: 'v60' },
  { config: { unix_timestamp: 400 }, method_of_preparation: 'gone' },
];

describe('VesselCardComponent', () => {
  let fixture: ComponentFixture<VesselCardComponent>;
  const usage = signal(new Map<string, object>());
  let storedBrewsOf: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const sub = () =>
    [...element().querySelectorAll('.sub .part')]
      .map((part) => part.textContent.replace(/\u00a0/g, ' '))
      .join(' · ');
  const said = () =>
    element()
      .querySelector('button.head .title')
      .textContent.replace(/\u00a0/g, ' ');
  const facts = () =>
    [...element().querySelectorAll('.extra .bq-card-value')].map((cell) =>
      `${cell.querySelector('dt').textContent}: ${cell.querySelector('dd').textContent.trim()}`.replace(
        /\u00a0/g,
        ' ',
      ),
    );
  /** The empty weight at the end of the line below the name. */
  const weight = () =>
    element()
      .querySelector('.amount')
      ?.textContent.replace(/\u00a0/g, ' ');

  async function show(vessel: DeepReadonly<IVessel>, expanded = false) {
    fixture = TestBed.createComponent(VesselCardComponent);
    fixture.componentRef.setInput('vessel', vessel);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    usage.set(new Map());
    storedBrewsOf = jasmine.createSpy('storedBrewsOf').and.returnValue(BREWS);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: BrewUsageStore,
          useValue: { byVessel: usage, storedBrewsOf },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([
              { name: 'V60 02', config: { uuid: 'v60' } },
              { name: 'Kalita Wave', config: { uuid: 'kalita' } },
            ]),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      PREPARATION_LIST_BREWS_ONE: '{{count}} Brühung',
      PREPARATION_LIST_BREWS_OTHER: '{{count}} Brühungen',
      SETTINGS_STEPPER: { UNIT_GRAMS: 'Gramm' },
      MILL_CARD_SAY_ARCHIVED: 'archiviert',
      DETAIL_ALL: 'Alle Details',
      EDIT: 'Bearbeiten',
      VESSEL: {
        PREPARATIONS: 'Zubereitungen',
        UNNAMED: 'Gefäß ohne Namen',
        UNNAMED_WEIGHT_SCREEN_READER: 'Gefäß ohne Namen, {{weightInGrams}}',
      },
    });
    translate.use('de');
  });

  it('shows a jug and the empty weight large at the end, said in words', async () => {
    await show(carafe());

    expect(sub()).toBe('');
    expect(weight()).toBe('238,5 g');
    expect(
      element().querySelector('app-thumb ion-icon').getAttribute('name'),
    ).toBe('beanconqueror-nodo-water-jug');
    expect(said()).toContain('Hario-Kanne, 238,5 Gramm');
    expect(facts()).toEqual([]);
  });

  it('says that a vessel named by its weight has no name, the weight once', async () => {
    await show(carafe({ name: '238.5 g' }), true);

    expect(said()).toBe('Gefäß ohne Namen, 238,5 Gramm');
    expect(weight()).toBe('238,5 g');
    // Several have no name: what stands apart from the weight names it.
    expect(
      element()
        .querySelector('app-card-actions [role=group]')
        .getAttribute('aria-label'),
    ).toBe('ACTION_BAR_LABEL');
    expect(
      fixture.debugElement
        .query((node) => node.name === 'app-card-actions')
        .componentInstance.name(),
    ).toBe('Gefäß ohne Namen, 238,5 Gramm');
  });

  it('shows a vessel with neither name nor weight', async () => {
    await show(carafe({ name: '', weight: 0 }), true);

    expect(said()).toBe('Gefäß ohne Namen');
    expect(weight()).toBeUndefined();
    expect(sub()).toBe('');
    expect(facts()).toEqual([]);
  });

  it('leads to all details and Edit, also while archived: restoring is in the sheet', async () => {
    await show(carafe({ finished: true }), true);
    expect(
      [...element().querySelectorAll('app-card-actions button')].map((key) =>
        key.textContent.trim(),
      ),
    ).toEqual(['Alle Details', 'Bearbeiten', '']);
  });

  it('adds its brews, and says that it is archived', async () => {
    usage.set(new Map([['v1', { brews: 4, lastBrew: BREWS[3] }]]));
    await show(carafe({ finished: true, weight: 0 }));

    expect(sub()).toMatch(/^4 Brühungen · /);
    expect(said()).toMatch(/, 4 Brühungen, .*, archiviert$/);
  });

  it('lists the methods of its brews, most first, only once it is opened', async () => {
    usage.set(new Map([['v1', { brews: 4, lastBrew: BREWS[3] }]]));
    await show(carafe());
    expect(storedBrewsOf).not.toHaveBeenCalled();

    fixture.componentRef.setInput('expanded', true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(facts()).toEqual(['Zubereitungen: V60 02 (2), Kalita Wave (1)']);
    expect(storedBrewsOf).toHaveBeenCalledWith('vessel', 'v1');
  });

  it('keeps a count beside its method, at large text whole in the next line', async () => {
    usage.set(new Map([['v1', { brews: 4, lastBrew: BREWS[3] }]]));
    const shown = () => element().querySelector('.extra dd').textContent;
    await show(carafe(), true);
    expect(shown()).toContain('V60 02\u00a0(2)');

    try {
      document.documentElement.style.fontSize = '400%';
      refreshTextScale(document);
      await fixture.whenStable();
      expect(shown()).toContain('V60 02 (2)');
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('shows no methods for brews whose methods are gone', async () => {
    usage.set(new Map([['v1', { brews: 1, lastBrew: BREWS[3] }]]));
    storedBrewsOf.and.returnValue([BREWS[3]]);
    await show(carafe(), true);

    expect(facts()).toEqual([]);
  });

  it('puts the actions after the values, as the last line of an open card', async () => {
    usage.set(new Map([['v1', { brews: 4, lastBrew: BREWS[3] }]]));
    await show(carafe(), true);

    const actions = element().querySelector('app-card-actions');
    const list = element().querySelector('.extra dl');
    expect(
      actions.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  });

  it('opens the sheet of "…" on a long press', async () => {
    await show(carafe());
    let more = 0;
    fixture.componentInstance.more.subscribe(() => more++);

    fixture.debugElement
      .query((node) => node.name === 'app-list-row')
      .triggerEventHandler('held');

    expect(more).toBe(1);
  });
});
