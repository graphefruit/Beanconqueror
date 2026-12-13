import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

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
    [...element().querySelectorAll('.bq-facts > div')].map((row) =>
      `${row.querySelector('dt').textContent}: ${row.querySelector('dd').textContent}`.replace(
        /\u00a0/g,
        ' ',
      ),
    );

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
      VESSEL: { PREPARATIONS: 'Zubereitungen' },
    });
    translate.use('de');
  });

  it('shows the empty weight below the name, said in words', async () => {
    await show(carafe());

    expect(sub()).toBe('238,5 g');
    expect(said()).toContain('Hario-Kanne, 238,5 Gramm');
    expect(facts()).toEqual([]);
  });

  it('shows a vessel named by its weight by the weight, once, in the language', async () => {
    await show(carafe({ name: '238.5 g' }));

    expect(said()).toMatch(/^238,5 g/);
    expect(sub()).toBe('');
    expect(said()).not.toContain('Gramm');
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
    const list = element().querySelector('.bq-facts');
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
