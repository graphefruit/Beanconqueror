import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { StorageClass } from '../../../../classes/storageClass';
import { Water } from '../../../../classes/water/water';
import { WATER_ACTION } from '../../../../enums/water/waterActions';
import { IWater } from '../../../../interfaces/water/iWater';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { WaterActionRunner } from '../../../../stores/waters/water-action-runner';
import { WaterCommands } from '../../../../stores/waters/water-commands';
import { WaterMenu } from '../water-menu';

describe('WaterMenu adding a photo in the detail', () => {
  let menu: WaterMenu;
  let pickPhotos: jasmine.Spy;
  let addPhotos: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let deletePhoto: jasmine.Spy;
  let water: IWater;

  beforeEach(() => {
    pickPhotos = jasmine.createSpy('pickPhotos');
    addPhotos = jasmine.createSpy('addPhotos').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    deletePhoto = jasmine.createSpy('deletePhoto').and.resolveTo();
    water = new Water();
    water.config.uuid = 'w1';
    TestBed.configureTestingModule({
      providers: [
        { provide: UIImage, useValue: { pickPhotos, deletePhoto } },
        { provide: WaterCommands, useValue: { addPhotos } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: BrewUsageStore, useValue: {} },
        { provide: WaterActionRunner, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: TabletLayoutService, useValue: {} },
        { provide: TranslateService, useValue: {} },
      ],
    });
    menu = TestBed.inject(WaterMenu);
  });

  it('stores the photo taken or chosen as the cover photo of the water', async () => {
    pickPhotos.and.resolveTo(['new.jpg']);

    expect(await menu.addPhoto(water)).toBeTrue();

    expect(addPhotos).toHaveBeenCalledOnceWith('w1', ['new.jpg']);
    expect(deletePhoto).not.toHaveBeenCalled();
  });

  it('stores nothing when no photo was taken or chosen', async () => {
    pickPhotos.and.resolveTo([]);

    expect(await menu.addPhoto(water)).toBeFalse();

    expect(addPhotos).not.toHaveBeenCalled();
  });

  it('tells when the photo could not be stored and leaves no file of it', async () => {
    pickPhotos.and.resolveTo(['a.jpg', 'b.jpg']);
    addPhotos.and.resolveTo(false);
    spyOn(StorageClass, 'getMessagesShown').and.returnValue(0);

    expect(await menu.addPhoto(water)).toBeFalse();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    // Through UIImage, which keeps a file another water still refers to.
    expect(deletePhoto.calls.allArgs()).toEqual([
      [water, 'a.jpg'],
      [water, 'b.jpg'],
    ]);
  });

  it('changes the photo from the sheet of the detail', async () => {
    pickPhotos.and.resolveTo(['new.jpg']);

    await menu.run(water, WATER_ACTION.PHOTO_CHANGE, () => undefined);

    expect(addPhotos).toHaveBeenCalledOnceWith('w1', ['new.jpg']);
  });
});
