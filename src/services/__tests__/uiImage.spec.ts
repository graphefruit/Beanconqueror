import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { FilePickerWeb } from '@capawesome/capacitor-file-picker/dist/esm/web';
import { TranslateService } from '@ngx-translate/core';

import { PhotoPopoverComponent } from '../../popover/photo-popover/photo-popover.component';
import {
  createMockUIAlert,
  createMockUIFileHelper,
  createMockUILog,
} from '../../test-utils';
import { PHOTO_REFERENCES } from '../attachmentManifest/photo-references';
import { UIAlert } from '../uiAlert';
import { UIFileHelper } from '../uiFileHelper';
import { UIImage } from '../uiImage';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';

/** Files a stored entry refers to. */
let referenced: Set<string>;
const manifest = {
  isReferenced: (path: string) => referenced.has(path),
};

beforeEach(() => {
  referenced = new Set();
});

describe('UIImage photos removed in a form', () => {
  let uiImage: UIImage;
  let uiFileHelper: jasmine.SpyObj<any>;

  beforeEach(() => {
    uiFileHelper = createMockUIFileHelper();
    uiFileHelper.deleteInternalFile.and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        { provide: PHOTO_REFERENCES, useValue: manifest },
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UILog, useValue: createMockUILog() },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    uiImage = TestBed.inject(UIImage);
  });

  it('keeps their files until the entry was saved', async () => {
    const entry = { attachments: ['b.jpg'] };

    uiImage.removePhotoOnSave(entry, 'a.jpg');

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('deletes their files once the entry was saved, and only once', async () => {
    const entry = { attachments: [] as string[] };
    uiImage.removePhotoOnSave(entry, 'a.jpg');
    uiImage.removePhotoOnSave(entry, 'b.jpg');

    await uiImage.deleteRemovedPhotos(entry);
    await uiImage.deleteRemovedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile.calls.allArgs()).toEqual([
      ['a.jpg'],
      ['b.jpg'],
    ]);
  });

  it('deletes nothing for another entry', async () => {
    uiImage.removePhotoOnSave({ attachments: [] }, 'a.jpg');

    await uiImage.deleteRemovedPhotos({ attachments: [] });

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('keeps the file of a photo the saved entry shows again', async () => {
    const entry = { attachments: ['a.jpg'] };
    uiImage.removePhotoOnSave(entry, 'a.jpg');

    await uiImage.deleteRemovedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('keeps the file of a photo another stored entry still shows', async () => {
    const entry = { attachments: [] as string[] };
    uiImage.removePhotoOnSave(entry, 'a.jpg');
    referenced.add('a.jpg');

    await uiImage.deleteRemovedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('goes on with the next file when one cannot be deleted', async () => {
    const entry = { attachments: [] as string[] };
    uiImage.removePhotoOnSave(entry, 'a.jpg');
    uiImage.removePhotoOnSave(entry, 'b.jpg');
    uiFileHelper.deleteInternalFile.and.callFake((_path: string) =>
      _path === 'a.jpg'
        ? Promise.reject(new Error('no file'))
        : Promise.resolve(),
    );

    await expectAsync(uiImage.deleteRemovedPhotos(entry)).toBeResolved();

    expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledWith('b.jpg');
  });
});

describe('UIImage photos added in a form', () => {
  let uiImage: UIImage;
  let uiFileHelper: ReturnType<typeof createMockUIFileHelper>;
  let uiLog: ReturnType<typeof createMockUILog>;

  beforeEach(() => {
    uiFileHelper = createMockUIFileHelper();
    uiFileHelper.deleteInternalFile.and.resolveTo();
    uiLog = createMockUILog();
    TestBed.configureTestingModule({
      providers: [
        { provide: PHOTO_REFERENCES, useValue: manifest },
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UILog, useValue: uiLog },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    uiImage = TestBed.inject(UIImage);
  });

  it('deletes their files when the form is left without saving, and only once', async () => {
    const entry = { attachments: ['a.jpg', 'new.jpg', 'other.jpg'] };
    uiImage.photoAdded(entry, 'new.jpg');
    uiImage.photoAdded(entry, 'other.jpg');
    uiImage.photoAdded({ attachments: [] }, 'elsewhere.jpg');

    expect(uiImage.wasAdded(entry, 'new.jpg')).toBeTrue();
    expect(uiImage.wasAdded(entry, 'a.jpg')).toBeFalse();

    await uiImage.deleteAddedPhotos(entry);
    await uiImage.deleteAddedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile.calls.allArgs()).toEqual([
      ['new.jpg'],
      ['other.jpg'],
    ]);
    expect(uiImage.wasAdded(entry, 'new.jpg')).toBeFalse();
  });

  it('never deletes the file of a photo a stored entry refers to', async () => {
    const entry = { attachments: ['new.jpg'] };
    uiImage.photoAdded(entry, 'new.jpg');
    // Stored meanwhile, e.g. by an automatic save.
    referenced.add('new.jpg');

    await uiImage.deleteAddedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('keeps their files once the entry was saved', async () => {
    const entry = { attachments: ['new.jpg'] };
    uiImage.photoAdded(entry, 'new.jpg');

    await uiImage.deleteRemovedPhotos(entry);
    await uiImage.deleteAddedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('deletes a photo taken off in the form once, not again on leaving', async () => {
    const entry = { attachments: [] as string[] };
    uiImage.photoAdded(entry, 'new.jpg');

    await uiImage.deletePhoto(entry, 'new.jpg');
    await uiImage.deleteAddedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith('new.jpg');
  });

  it('deletes nothing without the stored entries to look at', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UILog, useValue: uiLog },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    const alone = TestBed.inject(UIImage);
    const entry = { attachments: [] as string[] };
    alone.photoAdded(entry, 'new.jpg');

    await alone.deleteAddedPhotos(entry);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('logs a file that cannot be deleted or checked, and resolves', async () => {
    const entry = { attachments: [] as string[] };
    uiFileHelper.deleteInternalFile.and.rejectWith(new Error('no file'));

    await expectAsync(uiImage.deletePhoto(entry, 'a.jpg')).toBeResolved();
    spyOn(manifest, 'isReferenced').and.throwError('not loaded');
    await expectAsync(uiImage.deletePhoto(entry, 'b.jpg')).toBeResolved();

    expect(uiLog.warn).toHaveBeenCalledTimes(2);
    expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledTimes(1);
  });
});

describe('UIImage telling why a photo was not added', () => {
  let uiImage: UIImage;
  let uiAlert: jasmine.SpyObj<any>;
  let uiLog: jasmine.SpyObj<any>;

  beforeEach(() => {
    uiAlert = createMockUIAlert();
    uiLog = Object.assign(createMockUILog(), {
      warn: jasmine.createSpy('warn'),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: PHOTO_REFERENCES, useValue: manifest },
        { provide: UIFileHelper, useValue: createMockUIFileHelper() },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: uiLog },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    uiImage = TestBed.inject(UIImage);
  });

  // What @capacitor/camera rejects with on iOS, Android and the web when the
  // camera or the photo picker is closed without a photo.
  it('shows nothing when the user closed the camera or the picker', () => {
    uiImage.reportPhotoNotAdded(new Error('User cancelled photos app'));

    expect(uiAlert.showMessage).not.toHaveBeenCalled();
    expect(uiLog.warn).not.toHaveBeenCalled();
    expect(uiLog.debugLogs).toEqual([
      'Photo not added: camera or photo picker closed',
    ]);
  });

  it('tells when the camera or the photos may not be used', () => {
    const cause = new Error('User denied access to camera');

    uiImage.reportPhotoNotAdded(cause);

    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'PHOTO_ACCESS_DENIED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
    expect(uiLog.warn).toHaveBeenCalledOnceWith(
      'Photo could not be added',
      cause,
    );
  });

  it('tells when a photo could not be read', () => {
    const cause = { message: 'File does not exist' };

    uiImage.reportPhotoNotAdded(cause);

    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'PHOTO_COULD_NOT_BE_ADDED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
    expect(uiLog.warn).toHaveBeenCalledOnceWith(
      'Photo could not be added',
      cause,
    );
  });

  it('tells when the picker returned no photo', () => {
    uiImage.reportPhotoNotAdded('We found no file urls');

    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'PHOTO_COULD_NOT_BE_ADDED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
  });
});

describe('UIImage choosing a photo', () => {
  let uiImage: UIImage;
  let uiAlert: jasmine.SpyObj<any>;
  let uiLog: jasmine.SpyObj<any>;

  beforeEach(() => {
    uiAlert = createMockUIAlert();
    uiLog = Object.assign(createMockUILog(), {
      warn: jasmine.createSpy('warn'),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: PHOTO_REFERENCES, useValue: manifest },
        { provide: UIFileHelper, useValue: createMockUIFileHelper() },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: uiLog },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    uiImage = TestBed.inject(UIImage);
  });

  // What @capawesome/capacitor-file-picker rejects with on iOS, Android and
  // the web when the picker is closed without a photo.
  it('gives up quietly when the picker was closed', async () => {
    const cause = new Error('pickFiles canceled.');
    spyOn(FilePickerWeb.prototype, 'pickFiles').and.rejectWith(cause);

    await expectAsync(uiImage.choosePhoto()).toBeRejectedWith(cause);
    uiImage.reportPhotoNotAdded(cause);

    expect(uiAlert.showMessage).not.toHaveBeenCalled();
    expect(uiLog.warn).not.toHaveBeenCalled();
    expect(uiLog.debugLogs).toEqual([
      'Photo not added: camera or photo picker closed',
    ]);
  });

  it('passes on when the picker failed', async () => {
    const cause = new Error('Permission denial');
    spyOn(FilePickerWeb.prototype, 'pickFiles').and.rejectWith(cause);

    await expectAsync(uiImage.choosePhoto()).toBeRejectedWith(cause);
    expect(uiAlert.showLoadingSpinner).not.toHaveBeenCalled();
  });
});

describe('UIImage choosing a photo on iOS', () => {
  let uiImage: UIImage;
  let uiAlert: jasmine.SpyObj<any>;
  let uiFileHelper: jasmine.SpyObj<any>;

  beforeEach(() => {
    uiAlert = createMockUIAlert();
    uiFileHelper = Object.assign(createMockUIFileHelper(), {
      readFileAsBase64: jasmine.createSpy('readFileAsBase64'),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: PHOTO_REFERENCES, useValue: manifest },
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: { is: (_p: string) => _p === 'ios' } },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: createMockUILog() },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    uiImage = TestBed.inject(UIImage);
  });

  // iOS hands out HEIC photos as they are unless the picker transcodes them.
  it('lets the picker turn the photo into a JPEG and stores it as .jpg', async () => {
    const pickImages = spyOn(
      FilePickerWeb.prototype,
      'pickImages',
    ).and.resolveTo({
      files: [
        {
          path: 'tmp/IMG_1.jpeg',
          mimeType: 'image/jpeg',
          name: 'IMG_1.jpeg',
          size: 3,
        },
      ],
    });
    uiFileHelper.readFileAsBase64.and.resolveTo('/9j/');
    uiFileHelper.generateInternalPath.and.resolveTo('photo_1.jpg');
    uiFileHelper.writeInternalFileFromBase64.and.resolveTo({
      path: 'photo_1.jpg',
    });

    await expectAsync(uiImage.choosePhoto()).toBeResolvedTo(['photo_1.jpg']);

    expect(pickImages).toHaveBeenCalledOnceWith({ skipTranscoding: false });
    expect(uiFileHelper.readFileAsBase64).toHaveBeenCalledOnceWith(
      'tmp/IMG_1.jpeg',
    );
    expect(uiFileHelper.generateInternalPath).toHaveBeenCalledOnceWith(
      'photo',
      '.jpg',
    );
    expect(uiFileHelper.writeInternalFileFromBase64).toHaveBeenCalledOnceWith(
      '/9j/',
      'photo_1.jpg',
    );
  });

  it('passes on when the photo could not be transcoded', async () => {
    const cause = new Error('Unknown error occurred.');
    spyOn(FilePickerWeb.prototype, 'pickImages').and.rejectWith(cause);

    await expectAsync(uiImage.choosePhoto()).toBeRejectedWith(cause);
    expect(uiAlert.showLoadingSpinner).not.toHaveBeenCalled();
  });
});

describe('UIImage opening a photo of a form', () => {
  let uiImage: UIImage;
  let create: jasmine.Spy;
  let closed: (detail: { data?: unknown }) => void;

  beforeEach(() => {
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onDidDismiss: () =>
        new Promise<{ data?: unknown }>((resolve) => (closed = resolve)),
    };
    create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      providers: [
        { provide: PHOTO_REFERENCES, useValue: manifest },
        { provide: UIFileHelper, useValue: createMockUIFileHelper() },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: { create } },
        { provide: Platform, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UILog, useValue: createMockUILog() },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    uiImage = TestBed.inject(UIImage);
  });

  it('shows that photo in full and tells what the user chose', async () => {
    const chosen = uiImage.openPhoto(['a.jpg', 'b.jpg'], 1);
    await Promise.resolve();
    await Promise.resolve();

    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        id: PhotoPopoverComponent.COMPONENT_ID,
        componentProps: { photos: ['a.jpg', 'b.jpg'], index: 1 },
      }),
    );
    closed({ data: { dismissed: true, action: 'delete' } });
    expect(await chosen).toBe('delete');
  });

  it('tells nothing when the photo is closed with Back', async () => {
    const chosen = uiImage.openPhoto(['a.jpg'], 0);
    await Promise.resolve();
    await Promise.resolve();

    closed({ data: { dismissed: true } });
    expect(await chosen).toBeUndefined();
  });

  it('tells nothing when the photo is closed by the system', async () => {
    const chosen = uiImage.openPhoto(['a.jpg'], 0);
    await Promise.resolve();
    await Promise.resolve();

    closed({});
    expect(await chosen).toBeUndefined();
  });
});

describe('UIImage picking photos', () => {
  let uiImage: UIImage;
  let uiAlert: ReturnType<typeof createMockUIAlert>;
  let uiFileHelper: ReturnType<typeof createMockUIFileHelper>;
  let chooser: jasmine.Spy;
  let takePhoto: jasmine.Spy;
  let choosePhoto: jasmine.Spy;
  let reportPhotoNotAdded: jasmine.Spy;

  beforeEach(() => {
    uiAlert = createMockUIAlert();
    uiFileHelper = createMockUIFileHelper();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: AlertController, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key },
        },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: createMockUILog() },
        { provide: UISettingsStorage, useValue: {} },
      ],
    });
    uiImage = TestBed.inject(UIImage);
    chooser = spyOn(uiImage, 'showOptionChooser');
    takePhoto = spyOn(uiImage, 'takePhoto');
    choosePhoto = spyOn(uiImage, 'choosePhoto');
    reportPhotoNotAdded = spyOn(uiImage, 'reportPhotoNotAdded');
  });

  // The clipboard plugin runs its browser implementation here, which reads
  // `navigator.clipboard`.
  function clipboardHolds(text: string): void {
    spyOn(navigator.clipboard, 'read').and.rejectWith(new Error('no item'));
    spyOn(navigator.clipboard, 'readText').and.resolveTo(text);
  }

  it('gives the photo taken with the camera', async () => {
    chooser.and.resolveTo('TAKE');
    takePhoto.and.resolveTo('taken.jpg');

    expect(await uiImage.pickPhotos()).toEqual(['taken.jpg']);
    expect(choosePhoto).not.toHaveBeenCalled();
  });

  it('gives all photos chosen from the library', async () => {
    chooser.and.resolveTo('CHOOSE');
    choosePhoto.and.resolveTo(['one.jpg', 'two.jpg']);

    expect(await uiImage.pickPhotos()).toEqual(['one.jpg', 'two.jpg']);
    expect(takePhoto).not.toHaveBeenCalled();
  });

  it('tells why the camera or the library gave no photo and gives none', async () => {
    const denied = new Error('User denied access');
    chooser.and.resolveTo('TAKE');
    takePhoto.and.rejectWith(denied);
    expect(await uiImage.pickPhotos()).toEqual([]);

    chooser.and.resolveTo('CHOOSE');
    choosePhoto.and.rejectWith('We found no file urls');
    expect(await uiImage.pickPhotos()).toEqual([]);

    expect(reportPhotoNotAdded.calls.allArgs()).toEqual([
      [denied],
      ['We found no file urls'],
    ]);
  });

  it('stores a PNG image of the clipboard as a photo', async () => {
    const image = 'data:image/png;base64,AAAA';
    clipboardHolds(image);
    chooser.and.resolveTo('CLIPBOARD');
    uiFileHelper.generateInternalPath.and.resolveTo('photo-1.png');
    uiFileHelper.writeInternalFileFromBase64.and.resolveTo({
      path: 'stored/photo-1.png',
    });

    expect(await uiImage.pickPhotos()).toEqual(['stored/photo-1.png']);
    expect(uiFileHelper.generateInternalPath).toHaveBeenCalledOnceWith(
      'photo',
      '.png',
    );
    expect(uiFileHelper.writeInternalFileFromBase64).toHaveBeenCalledOnceWith(
      image,
      'photo-1.png',
    );
    expect(takePhoto).not.toHaveBeenCalled();
    expect(choosePhoto).not.toHaveBeenCalled();
  });

  it('stores any other image of the clipboard as a JPEG photo', async () => {
    clipboardHolds('data:image/jpeg;base64,AAAA');
    chooser.and.resolveTo('CLIPBOARD');
    uiFileHelper.generateInternalPath.and.resolveTo('photo-1.jpg');
    uiFileHelper.writeInternalFileFromBase64.and.resolveTo({
      path: 'stored/photo-1.jpg',
    });

    expect(await uiImage.pickPhotos()).toEqual(['stored/photo-1.jpg']);
    expect(uiFileHelper.generateInternalPath).toHaveBeenCalledOnceWith(
      'photo',
      '.jpg',
    );
  });

  it('reports an image of the clipboard that cannot be stored and gives none', async () => {
    clipboardHolds('data:image/png;base64,AAAA');
    chooser.and.resolveTo('CLIPBOARD');
    const cause = new Error('disk full');
    uiFileHelper.generateInternalPath.and.resolveTo('photo-1.png');
    uiFileHelper.writeInternalFileFromBase64.and.rejectWith(cause);

    expect(await uiImage.pickPhotos()).toEqual([]);
    expect(reportPhotoNotAdded).toHaveBeenCalledOnceWith(cause);
  });

  it('tells when the clipboard holds no image', async () => {
    clipboardHolds('some text');
    chooser.and.resolveTo('CLIPBOARD');

    expect(await uiImage.pickPhotos()).toEqual([]);
    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'NO_IMAGE_IN_CLIPBOARD',
    );
    expect(uiFileHelper.writeInternalFileFromBase64).not.toHaveBeenCalled();
  });
});
