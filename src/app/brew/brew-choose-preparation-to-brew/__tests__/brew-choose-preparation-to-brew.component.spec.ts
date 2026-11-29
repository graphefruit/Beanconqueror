import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationSortFilterHelperService } from '../../../../services/preparationSortFilterHelper/preparation-sort-filter-helper.service';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHelper } from '../../../../services/uiHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { FakeStoreSource } from '../../../../stores/core/__tests__/fake-store-source';
import { BrewChoosePreparationToBrewComponent } from '../brew-choose-preparation-to-brew.component';

function preparation(uuid: string): Preparation {
  const entry = new Preparation();
  entry.config.uuid = uuid;
  return entry;
}

function brew(method: string, at: number | null): object {
  return {
    method_of_preparation: method,
    config:
      at === null ? null : { uuid: `${method}-${at}`, unix_timestamp: at },
  };
}

describe('BrewChoosePreparationToBrewComponent', () => {
  let brews: FakeStoreSource;
  let component: BrewChoosePreparationToBrewComponent;

  beforeEach(async () => {
    brews = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [
        BrewChoosePreparationToBrewComponent,
        { provide: UIBrewStorage, useValue: brews },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        ...[
          ModalController,
          UIPreparationStorage,
          UIHelper,
          PreparationSortFilterHelperService,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    component = TestBed.inject(BrewChoosePreparationToBrewComponent);
    await brews.load([
      brew('v60', 300),
      brew('espresso', 100),
      brew('v60', 500),
      brew('v60', 200),
      brew('broken', null),
    ]);
  });

  it('shows how many brews a method has and when it was last used', () => {
    expect(component.getBrewsCount(preparation('v60'))).toBe(3);
    expect(component.lastUsed(preparation('v60'))).toBe(500);
    expect(component.getBrewsCount(preparation('espresso'))).toBe(1);
    expect(component.lastUsed(preparation('espresso'))).toBe(100);
  });

  it('shows no last use for a method without brews', () => {
    expect(component.getBrewsCount(preparation('unused'))).toBe(0);
    expect(component.lastUsed(preparation('unused'))).toBe(-1);
  });

  it('does not fail on a brew without its time', () => {
    expect(component.getBrewsCount(preparation('broken'))).toBe(1);
    expect(component.lastUsed(preparation('broken'))).toBe(-1);
  });

  it('follows brews stored after it opened', () => {
    brews.change([...brews.entries, brew('espresso', 900)]);

    expect(component.getBrewsCount(preparation('espresso'))).toBe(2);
    expect(component.lastUsed(preparation('espresso'))).toBe(900);
  });
});
