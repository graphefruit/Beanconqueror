import { signal, Signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { BREW_ACTION } from '../../../../enums/brews/brewAction';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { BrewListRow } from '../../../../stores/brews/brew-list-rules';
import { FakeStoreSource } from '../../../../stores/core/__tests__/fake-store-source';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { WaterStore } from '../../../../stores/waters/water.store';
import { BrewMenu } from '../../brew-menu';
import { AssociatedBrewsComponent } from '../associated-brews.component';

function brew(uuid: string, at: number, refs: Record<string, string>) {
  return { ...refs, config: { uuid, unix_timestamp: at } };
}

describe('AssociatedBrewsComponent', () => {
  let brews: FakeStoreSource;
  let fixture: ComponentFixture<AssociatedBrewsComponent>;
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let announce: jasmine.Spy;
  let mills: FakeStoreSource;

  beforeEach(async () => {
    announce = jasmine.createSpy('announce');
    mills = new FakeStoreSource();
    brews = new FakeStoreSource();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: Announcer, useValue: { announce } },
        { provide: UIBrewStorage, useValue: brews },
        { provide: UIBeanStorage, useValue: new FakeStoreSource() },
        { provide: UIMillStorage, useValue: mills },
        { provide: UIPreparationStorage, useValue: new FakeStoreSource() },
        { provide: SettingsStore, useValue: { settings: signal({}) } },
        { provide: WaterStore, useValue: { entries: signal([]) } },
        { provide: VesselStore, useValue: { entries: signal([]) } },
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: BrewMenu, useValue: {} },
      ],
    });
    // The cards are tested with the brew list; here, which brews it shows.
    TestBed.overrideComponent(AssociatedBrewsComponent, {
      set: { template: '', imports: [] },
    });
    await brews.load([
      brew('old', 1, { bean: 'b', mill: 'm', method_of_preparation: 'p' }),
      brew('new', 3, { bean: 'b', water: 'w' }),
      brew('other', 2, { bean: 'x', mill: 'm' }),
      brew('ssp', 4, {
        bean: 'b',
        mill: 'm',
        method_of_preparation: 'p',
        mill_burr: 'ssp',
      }),
    ]);
    await mills.load([
      {
        config: { uuid: 'm', unix_timestamp: 1 },
        name: 'DF64',
        burrs: [
          {
            config: { uuid: 'm', unix_timestamp: 1 },
            name: 'Original',
            archived: false,
          },
          {
            config: { uuid: 'ssp', unix_timestamp: 2 },
            name: 'SSP',
            archived: false,
          },
        ],
      },
    ]);
    fixture = TestBed.createComponent(AssociatedBrewsComponent);
  });

  function shown(uuid: string | string[], type: string): string[] {
    fixture.componentRef.setInput('uuid', uuid);
    fixture.componentRef.setInput('type', type);
    const rows = (
      fixture.componentInstance as unknown as {
        rows: Signal<readonly { item: BrewListRow }[]>;
      }
    ).rows();
    return rows.map((row) => row.item.uuid);
  }

  it('shows the brews of a bean, grinder, method or water, newest first', () => {
    expect(shown('b', 'bean')).toEqual(['ssp', 'new', 'old']);
    expect(shown('m', 'mill')).toEqual(['ssp', 'other', 'old']);
    expect(shown('p', 'preparation')).toEqual(['ssp', 'old']);
    expect(shown('w', 'water')).toEqual(['new']);
  });

  it('shows the brews of all bags of a coffee together', () => {
    expect(shown(['b', 'x'], 'bean')).toEqual(['ssp', 'new', 'other', 'old']);
  });

  it('follows the brews, so a card action shows its change at once', () => {
    expect(shown('x', 'bean')).toEqual(['other']);

    brews.change([...brews.entries, brew('added', 9, { bean: 'x' })]);

    expect(shown('x', 'bean')).toEqual(['added', 'other']);
  });

  it('narrows the brews of a grinder to a bean, preparation and burrs until its chip is removed', () => {
    fixture.componentRef.setInput('narrowing', {
      bean: 'b',
      preparation: 'p',
      burr: 'm',
    });
    fixture.componentRef.setInput('narrowLabel', 'DF64 · Original · b');
    expect(shown('m', 'mill')).toEqual(['old']);
    fixture.componentRef.setInput('narrowing', { burr: 'ssp' });
    expect(shown('m', 'mill')).toEqual(['ssp']);

    (
      fixture.componentInstance as unknown as { removeNarrowing: () => void }
    ).removeNarrowing();

    expect(shown('m', 'mill')).toEqual(['ssp', 'other', 'old']);
    expect(announce).toHaveBeenCalledOnceWith('LIST_FILTER_REMOVED');
  });

  it('counts the opening and closes', () => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.componentInstance.dismiss();

    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      AssociatedBrewsComponent.COMPONENT_ID,
    );
  });
});

describe('AssociatedBrewsComponent cards', () => {
  let run: jasmine.Spy;

  beforeEach(async () => {
    const brews = new FakeStoreSource();
    run = jasmine.createSpy('run').and.resolveTo();
    localStorage.setItem('CARD_LEVEL_BREWS', 'compact');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: Announcer, useValue: { announce: jasmine.createSpy() } },
        { provide: UIBrewStorage, useValue: brews },
        { provide: UIBeanStorage, useValue: new FakeStoreSource() },
        { provide: UIMillStorage, useValue: new FakeStoreSource() },
        { provide: UIPreparationStorage, useValue: new FakeStoreSource() },
        { provide: SettingsStore, useValue: { settings: signal({}) } },
        { provide: WaterStore, useValue: { entries: signal([]) } },
        { provide: VesselStore, useValue: { entries: signal([]) } },
        { provide: ModalController, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: BrewMenu, useValue: { run } },
      ],
    });
    // The rows are tested with `app-brew-card-row`; here, what it is given.
    TestBed.overrideComponent(AssociatedBrewsComponent, {
      set: { template: '', imports: [] },
    });
    // 14 December 2026 twice and the day before, at noon UTC.
    const dec14 = Date.UTC(2026, 11, 14, 12) / 1000;
    await brews.load([
      brew('old', dec14 - 86_400, { bean: 'b' }),
      brew('new', dec14, { bean: 'b' }),
      brew('mid', dec14 - 3600, { bean: 'b' }),
      brew('other', dec14, { bean: 'x' }),
    ]);
  });

  afterEach(() => localStorage.removeItem('CARD_LEVEL_BREWS'));

  interface Shown {
    rows: Signal<
      readonly {
        key: string;
        timeOnly?: boolean;
        heads?: { count: number };
      }[]
    >;
    cards?: {
      level: Signal<string>;
      open: Signal<string | null>;
      toggle(key: string): void;
      act(brew: unknown, role: string): Promise<void>;
    };
  }

  function shown(): Shown {
    const fixture = TestBed.createComponent(AssociatedBrewsComponent);
    fixture.componentRef.setInput('uuid', 'b');
    fixture.componentRef.setInput('type', 'bean');
    return fixture.componentInstance as unknown as Shown;
  }

  it('lists the brews as the brew list does: under the heads of their days, in its view', () => {
    const list = shown();

    expect(
      list.rows().map((row) => [row.key, row.timeOnly, row.heads?.count ?? 0]),
    ).toEqual([
      ['new', true, 2],
      ['mid', true, 0],
      ['old', true, 1],
    ]);
    expect(list.cards?.level()).toBe('compact');
  });

  it('opens one card at a time and runs the actions of its buttons', async () => {
    const cards = shown().cards;
    const brewOfCard = {};

    cards?.toggle('new');
    expect(cards?.open()).toBe('new');
    cards?.toggle('mid');
    expect(cards?.open()).toBe('mid');
    await cards?.act(brewOfCard, BREW_ACTION.TOGGLE_FAVOURITE);

    expect(run).toHaveBeenCalledOnceWith(
      brewOfCard,
      BREW_ACTION.TOGGLE_FAVOURITE,
    );
  });
});
