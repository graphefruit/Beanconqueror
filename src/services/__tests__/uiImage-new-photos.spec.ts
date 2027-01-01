import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { CameraWeb } from '@capacitor/camera/dist/esm/web';
import type { PickedFile } from '@capawesome/capacitor-file-picker';
import { FilePickerWeb } from '@capawesome/capacitor-file-picker/dist/esm/web';
import { TranslateService } from '@ngx-translate/core';

import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { UIAlert } from '../uiAlert';
import { UIFileHelper } from '../uiFileHelper';
import { UIImage } from '../uiImage';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';

describe('UIImage storing new photos on Android', () => {
  useFakeClock();

  let uiImage: UIImage;
  let uiAlert: jasmine.SpyObj<
    Pick<UIAlert, 'showLoadingCount' | 'setLoadingCount' | 'hideLoadingSpinner'>
  >;
  let files: jasmine.SpyObj<
    Pick<
      UIFileHelper,
      | 'generateInternalPath'
      | 'readFileAsBase64'
      | 'writeInternalFileFromBase64'
    >
  >;

  beforeEach(() => {
    uiAlert = jasmine.createSpyObj<typeof uiAlert>('UIAlert', [
      'showLoadingCount',
      'setLoadingCount',
      'hideLoadingSpinner',
    ]);
    files = jasmine.createSpyObj<typeof files>('UIFileHelper', [
      'generateInternalPath',
      'readFileAsBase64',
      'writeInternalFileFromBase64',
    ]);
    files.generateInternalPath.and.resolveTo('photo_1.jpg');
    files.readFileAsBase64.and.resolveTo('/9j/');
    files.writeInternalFileFromBase64.and.callFake((_base64, path) =>
      Promise.resolve({ path, fullpath: `file:///${path}` }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: UIFileHelper, useValue: files },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        {
          provide: Platform,
          useValue: { is: (name: string) => name === 'android' },
        },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: {} },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ image_quality: 70 }) },
        },
      ],
    });
    uiImage = TestBed.inject(UIImage);
  });

  function picked(name: string, mimeType: string): PickedFile {
    return { path: `content://${name}`, name, mimeType, size: 3 };
  }

  it('takes a photo in the quality of the settings and stores it as .jpg', async () => {
    const getPhoto = spyOn(CameraWeb.prototype, 'getPhoto').and.resolveTo({
      base64String: '/9j/',
      format: 'jpeg',
      saved: false,
    });

    expect(await uiImage.takePhoto()).toBe('photo_1.jpg');

    expect(getPhoto).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ quality: 70, saveToGallery: false }),
    );
    expect(files.generateInternalPath).toHaveBeenCalledOnceWith(
      'photo',
      '.jpg',
    );
    expect(files.writeInternalFileFromBase64).toHaveBeenCalledOnceWith(
      '/9j/',
      'photo_1.jpg',
    );
  });

  // The picker there offers any file, whatever types it was asked for.
  it('leaves out chosen files that are no images', async () => {
    spyOn(FilePickerWeb.prototype, 'pickFiles').and.resolveTo({
      files: [
        picked('backup.zip', 'application/zip'),
        picked('cup.png', 'image/png'),
      ],
    });

    expect(await uiImage.choosePhoto()).toEqual(['photo_1.jpg']);
    await advance(50);

    expect(files.readFileAsBase64).toHaveBeenCalledOnceWith(
      'content://cup.png',
    );
  });

  it('shows the spinner until the chosen photos are stored', async () => {
    spyOn(FilePickerWeb.prototype, 'pickFiles').and.resolveTo({
      files: [picked('cup.png', 'image/png')],
    });

    await uiImage.choosePhoto();
    expect(uiAlert.showLoadingCount).toHaveBeenCalledTimes(1);
    expect(uiAlert.hideLoadingSpinner).not.toHaveBeenCalled();

    await advance(50);
    expect(uiAlert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
  });

  it('counts every chosen photo it is through with, also one that is no image', async () => {
    spyOn(FilePickerWeb.prototype, 'pickFiles').and.resolveTo({
      files: [
        picked('a.png', 'image/png'),
        picked('b.zip', 'application/zip'),
        picked('c.png', 'image/png'),
        picked('d.png', 'image/png'),
      ],
    });

    expect((await uiImage.choosePhoto()).length).toBe(3);
    await advance(50);

    expect(uiAlert.showLoadingCount.calls.allArgs()).toEqual([
      ['WAIT.PHOTOS', 4, 'PLEASE_WAIT'],
    ]);
    expect(uiAlert.setLoadingCount.calls.allArgs()).toEqual(
      [1, 2, 3, 4].map((done) => ['WAIT.PHOTOS', done, 4]),
    );
  });

  it('passes on why a chosen photo cannot be read and hides the spinner', async () => {
    const cause = new Error('Permission denial');
    files.readFileAsBase64.and.rejectWith(cause);
    spyOn(FilePickerWeb.prototype, 'pickFiles').and.resolveTo({
      files: [picked('cup.png', 'image/png')],
    });

    await expectAsync(uiImage.choosePhoto()).toBeRejectedWith(cause);
    await advance(50);

    expect(uiAlert.hideLoadingSpinner).toHaveBeenCalled();
    expect(files.writeInternalFileFromBase64).not.toHaveBeenCalled();
  });

  it('gives up when none of the chosen photos could be stored', async () => {
    files.writeInternalFileFromBase64.and.rejectWith(new Error('no space'));
    spyOn(FilePickerWeb.prototype, 'pickFiles').and.resolveTo({
      files: [picked('cup.png', 'image/png')],
    });

    await expectAsync(uiImage.choosePhoto()).toBeRejectedWith(
      'We found no file urls',
    );
    await advance(50);
  });
});
