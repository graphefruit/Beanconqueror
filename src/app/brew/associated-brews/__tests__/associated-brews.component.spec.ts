import { signal, Signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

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
      imports: [TranslateModule.forRoot()],
      providers: [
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

  function shown(uuid: string, type: string): string[] {
    fixture.componentRef.setInput('uuid', uuid);
    fixture.componentRef.setInput('type', type);
    const rows = (
      fixture.componentInstance as unknown as {
        rows: Signal<readonly BrewListRow[]>;
      }
    ).rows();
    return rows.map((row) => row.uuid);
  }

  it('shows the brews of a bean, grinder, method or water, newest first', () => {
    expect(shown('b', 'bean')).toEqual(['ssp', 'new', 'old']);
    expect(shown('m', 'mill')).toEqual(['ssp', 'other', 'old']);
    expect(shown('p', 'preparation')).toEqual(['ssp', 'old']);
    expect(shown('w', 'water')).toEqual(['new']);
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
    expect(announce).toHaveBeenCalledOnceWith('BREWS_FILTER_REMOVED');
  });

  it('hands the bean to the cards only for the brews of a bean', () => {
    const forBean = () =>
      (
        fixture.componentInstance as unknown as { forBean: Signal<string> }
      ).forBean();

    shown('b', 'bean');
    expect(forBean()).toBe('b');
    shown('m', 'mill');
    expect(forBean()).toBe('');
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
