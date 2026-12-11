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
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { WaterActionRunner } from '../../../../stores/waters/water-action-runner';
import { WaterCommands } from '../../../../stores/waters/water-commands';
import { WaterMenu } from '../water-menu';

describe('WaterMenu adding a photo in the detail', () => {
  let menu: WaterMenu;
  let pickPhotos: jasmine.Spy;
  let addPhotos: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let deleteInternalFile: jasmine.Spy;
  let warn: jasmine.Spy;
  let water: IWater;

  beforeEach(() => {
    pickPhotos = jasmine.createSpy('pickPhotos');
    addPhotos = jasmine.createSpy('addPhotos').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    deleteInternalFile = jasmine
      .createSpy('deleteInternalFile')
      .and.resolveTo();
    warn = jasmine.createSpy('warn');
    water = new Water();
    water.config.uuid = 'w1';
    TestBed.configureTestingModule({
      providers: [
        { provide: UIImage, useValue: { pickPhotos } },
        { provide: WaterCommands, useValue: { addPhotos } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIFileHelper, useValue: { deleteInternalFile } },
        { provide: UILog, useValue: { warn } },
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
    expect(deleteInternalFile).not.toHaveBeenCalled();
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
    deleteInternalFile.and.callFake((path: string) =>
      path === 'a.jpg'
        ? Promise.reject(new Error('no file'))
        : Promise.resolve(),
    );

    expect(await menu.addPhoto(water)).toBeFalse();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(deleteInternalFile.calls.allArgs()).toEqual([['a.jpg'], ['b.jpg']]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('changes the photo from the sheet of the detail', async () => {
    pickPhotos.and.resolveTo(['new.jpg']);

    await menu.run(water, WATER_ACTION.PHOTO_CHANGE, () => undefined);

    expect(addPhotos).toHaveBeenCalledOnceWith('w1', ['new.jpg']);
  });
});
