import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { Vessel } from '../../../../classes/vessel/vessel';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIAlert } from '../../../../services/uiAlert';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { VesselActionRunner } from '../../../../stores/vessels/vessel-action-runner';
import { VesselCommands } from '../../../../stores/vessels/vessel-commands';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { VesselOrderPage } from '../vessel-order.page';

function vessel(
  name: string,
  sort_index: number,
  finished = false,
): DeepReadonly<IVessel> {
  const entry = Object.assign(new Vessel(), {
    name,
    sort_index,
    finished,
    weight: 100,
  });
  entry.config.uuid = name;
  return JSON.parse(JSON.stringify(entry)) as IVessel;
}

/** What the tests reach of the page beyond its template. */
interface PageView {
  rows(): { uuid: string; name: string; said: string; line: string }[];
  move(move: { from: number; to: number }): Promise<void>;
  dropped(event: CustomEvent<{ from: number; to: number }>): void;
}

describe('VesselOrderPage', () => {
  const entries = signal<readonly DeepReadonly<IVessel>[]>([]);
  const hidden = signal<ReadonlySet<string>>(new Set());
  let fixture: ComponentFixture<VesselOrderPage>;
  let reorder: jasmine.Spy;

  const page = () => fixture.componentInstance as unknown as PageView;
  const names = () =>
    page()
      .rows()
      .map((row) => row.name);

  beforeEach(() => {
    entries.set([
      vessel('Carafe', 2),
      vessel('Mug', 0),
      vessel('Cup', 1),
      vessel('Old', 0, true),
    ]);
    hidden.set(new Set());
    reorder = jasmine.createSpy('reorder').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: VesselStore, useValue: { entries } },
        { provide: VesselActionRunner, useValue: { hidden } },
        { provide: VesselCommands, useValue: { reorder } },
        { provide: BrewUsageStore, useValue: { byVessel: signal(new Map()) } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: Announcer, useValue: { announce: () => undefined } },
      ],
    });
    TestBed.overrideComponent(VesselOrderPage, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(VesselOrderPage);
    fixture.detectChanges();
  });

  it('lists the current vessels in their own order, each with buttons to move it', () => {
    expect(names()).toEqual(['Mug', 'Cup', 'Carafe']);
    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'app-reorder-buttons',
      ).length,
    ).toBe(3);
  });

  it('says of a vessel without a name that it has none, its weight below, and which one in words', () => {
    entries.set([vessel('100 g', 0)]);
    fixture.detectChanges();

    const [{ name, said, line }] = page().rows();
    expect([name, said, line]).toEqual([
      'VESSEL.UNNAMED',
      'VESSEL.UNNAMED_WEIGHT_SCREEN_READER',
      '100\u00a0g',
    ]);
  });

  it('shows a move at once and saves the places that changed', async () => {
    await page().move({ from: 2, to: 0 });

    expect(names()).toEqual(['Carafe', 'Mug', 'Cup']);
    expect([
      ...(reorder.calls.mostRecent().args[0] as Map<string, number>),
    ]).toEqual([
      ['Carafe', 0],
      ['Mug', 1],
      ['Cup', 2],
    ]);
  });

  it('takes a dropped vessel to its place', () => {
    const complete = jasmine.createSpy('complete');
    page().dropped(
      new CustomEvent('ionReorderEnd', {
        detail: { from: 0, to: 1, complete },
      }),
    );

    expect(complete).toHaveBeenCalledTimes(1);
    expect(names()).toEqual(['Cup', 'Mug', 'Carafe']);
  });

  it('goes back to the order before when the move could not be saved', async () => {
    reorder.and.resolveTo(false);

    await page().move({ from: 0, to: 1 });

    expect(names()).toEqual(['Mug', 'Cup', 'Carafe']);
  });
});
