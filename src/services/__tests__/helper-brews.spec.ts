import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../classes/brew/brew';
import { FakeStoreSource } from '../../stores/core/__tests__/fake-store-source';
import { UIAnalytics } from '../uiAnalytics';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIHelper } from '../uiHelper';
import { UIMillHelper } from '../uiMillHelper';
import { UIPreparationHelper } from '../uiPreparationHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import { UIWaterHelper } from '../uiWaterHelper';

describe('brews of a grinder, preparation method or water', () => {
  let brews: FakeStoreSource;

  const uuids = (found: Brew[]) => found.map((brew) => brew.config.uuid);

  beforeEach(async () => {
    brews = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIBrewStorage, useValue: brews },
        ...[
          ModalController,
          UIAnalytics,
          UIHelper,
          TranslateService,
          HttpClient,
          UIToast,
          UISettingsStorage,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    await brews.load([
      { mill: 'm', method_of_preparation: 'p', config: { uuid: '1' } },
      { mill: 'n', water: 'w', config: { uuid: '2' } },
      { mill: 'm', water: 'w', config: { uuid: '3' } },
    ]);
  });

  it('finds the brews of a grinder', () => {
    const helper = TestBed.inject(UIMillHelper);

    expect(uuids(helper.getAllBrewsForThisMill('m'))).toEqual(['1', '3']);
    expect(helper.getAllBrewsForThisMill('unknown')).toEqual([]);
  });

  it('finds the brews of a preparation method', () => {
    const helper = TestBed.inject(UIPreparationHelper);

    expect(uuids(helper.getAllBrewsForThisPreparation('p'))).toEqual(['1']);
    expect(uuids(helper.getAllBrewsForThisPreparation(''))).toEqual(['2', '3']);
  });

  it('finds the brews of a water and sees a deleted one go', () => {
    const helper = TestBed.inject(UIWaterHelper);
    expect(uuids(helper.getAllBrewsForThisWater('w'))).toEqual(['2', '3']);

    brews.change(brews.entries.slice(0, 2));

    expect(uuids(helper.getAllBrewsForThisWater('w'))).toEqual(['2']);
  });
});
