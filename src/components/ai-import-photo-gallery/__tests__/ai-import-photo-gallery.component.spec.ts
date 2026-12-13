import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { CameraWeb } from '@capacitor/camera/dist/esm/web';
import { provideTranslateService } from '@ngx-translate/core';

import { UIAlert } from '../../../services/uiAlert';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import {
  advance,
  createMockModalController,
  createMockUIAlert,
  createMockUIFileHelper,
  createMockUIImage,
  createMockUILog,
  drainMicrotasks,
  installFakeClock,
  uninstallFakeClock,
} from '../../../test-utils';
import { AiImportPhotoGalleryComponent } from '../ai-import-photo-gallery.component';

describe('AiImportPhotoGalleryComponent', () => {
  let component: AiImportPhotoGalleryComponent;
  let fixture: ComponentFixture<AiImportPhotoGalleryComponent>;
  let mockModalCtrl: jasmine.SpyObj<any>;
  let mockUIImage: jasmine.SpyObj<any>;
  let mockUIFileHelper: jasmine.SpyObj<any>;
  let mockUIAlert: jasmine.SpyObj<any>;
  let mockUILog: jasmine.SpyObj<any> & { logs: string[]; errors: string[] };

  beforeEach(async () => {
    mockModalCtrl = createMockModalController();
    mockUIImage = createMockUIImage();
    mockUIFileHelper = createMockUIFileHelper();
    mockUIAlert = createMockUIAlert();
    mockUILog = createMockUILog();

    await TestBed.configureTestingModule({
      imports: [AiImportPhotoGalleryComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: UIImage, useValue: mockUIImage },
        { provide: UIFileHelper, useValue: mockUIFileHelper },
        { provide: UIAlert, useValue: mockUIAlert },
        { provide: UILog, useValue: mockUILog },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(AiImportPhotoGalleryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('initialization', () => {
    it('should create component with correct defaults', () => {
      // Assert
      expect(component).toBeTruthy();
      expect(component.photoPaths()).toEqual([]);
      expect(component.attachPhotos()).toBeFalse();
      expect(component.maxPhotos).toBe(4);
    });
  });

  describe('addPhoto', () => {
    it('should not add photo when already at maxPhotos limit', async () => {
      // WHY: Max limit prevents memory issues and ensures reasonable processing time

      // Arrange
      component.photoPaths.set(['path1', 'path2', 'path3', 'path4']);

      // Act
      await component.addPhoto();

      // Assert - showOptionChooser should not be called
      expect(mockUIImage.showOptionChooser).not.toHaveBeenCalled();
    });

    it('should show option chooser when under photo limit', async () => {
      // Arrange
      mockUIImage.showOptionChooser.and.returnValue(Promise.resolve(null));

      // Act
      await component.addPhoto();

      // Assert
      expect(mockUIImage.showOptionChooser).toHaveBeenCalled();
    });
  });

  describe('adding a photo with the camera or from the library', () => {
    let update: jasmine.Spy;
    let slideTo: jasmine.Spy;

    afterEach(() => {
      uninstallFakeClock();
    });

    /** The slider of the view; the test page has no swiper of its own. */
    function withSwiper(): void {
      fixture.detectChanges();
      const slides: { swiper?: unknown } | null =
        fixture.nativeElement.querySelector('swiper-container');
      if (slides) {
        slides.swiper = { update, slideTo };
      }
    }

    beforeEach(() => {
      update = jasmine.createSpy('update');
      slideTo = jasmine.createSpy('slideTo');
      mockUIFileHelper.generateInternalPath.and.resolveTo('photo-1.jpg');
      mockUIFileHelper.writeInternalFileFromBase64.and.callFake(
        (_data: string, name: string) => Promise.resolve({ path: name }),
      );
    });

    for (const [option, source] of [
      ['TAKE', 'CAMERA'],
      ['CHOOSE', 'PHOTOS'],
    ]) {
      it(`stores the photo as a JPEG and slides to it (${option})`, async () => {
        installFakeClock();
        const getPhoto = spyOn(CameraWeb.prototype, 'getPhoto').and.resolveTo({
          base64String: 'AAAA',
          format: 'jpeg',
          saved: false,
        });
        component.photoPaths.set(['first.jpg']);
        withSwiper();
        mockUIImage.showOptionChooser.and.resolveTo(option);

        void component.addPhoto();
        await drainMicrotasks();
        withSwiper();
        await advance(300);

        expect(getPhoto.calls.mostRecent().args[0].source as string).toBe(
          source,
        );
        expect(
          mockUIFileHelper.writeInternalFileFromBase64,
        ).toHaveBeenCalledWith('AAAA', 'photo-1.jpg');
        expect(component.photoPaths()).toEqual(['first.jpg', 'photo-1.jpg']);
        expect(update).toHaveBeenCalled();
        expect(slideTo).toHaveBeenCalledWith(1);
      });
    }

    it('adds nothing and logs nothing when the camera is closed', async () => {
      spyOn(CameraWeb.prototype, 'getPhoto').and.rejectWith(
        new Error('User cancelled photos app'),
      );
      mockUIImage.showOptionChooser.and.resolveTo('TAKE');

      await component.addPhoto();

      expect(component.photoPaths()).toEqual([]);
      expect(mockUILog.error).not.toHaveBeenCalled();
    });

    it('logs a camera error and adds nothing', async () => {
      spyOn(CameraWeb.prototype, 'getPhoto').and.rejectWith(
        new Error('No camera'),
      );
      mockUIImage.showOptionChooser.and.resolveTo('TAKE');

      await component.addPhoto();

      expect(component.photoPaths()).toEqual([]);
      expect(mockUILog.error).toHaveBeenCalledOnceWith(
        'AI Import Gallery: Camera error: No camera',
      );
    });

    it('logs a failing choice of the source', async () => {
      mockUIImage.showOptionChooser.and.rejectWith(new Error('broken'));

      await component.addPhoto();

      expect(mockUILog.error).toHaveBeenCalledOnceWith(
        'AI Import Gallery: Option chooser error: broken',
      );
    });

    it('slides to the photo before a removed last one', async () => {
      installFakeClock();
      mockUIFileHelper.deleteInternalFile.and.resolveTo();
      component.photoPaths.set(['a.jpg', 'b.jpg', 'c.jpg']);
      withSwiper();

      void component.removePhoto(2);
      await drainMicrotasks();
      withSwiper();
      await advance(300);

      expect(component.photoPaths()).toEqual(['a.jpg', 'b.jpg']);
      expect(slideTo).toHaveBeenCalledOnceWith(1);
    });

    it('leaves no timer behind once the gallery is closed', async () => {
      installFakeClock();
      mockUIFileHelper.deleteInternalFile.and.resolveTo();
      component.photoPaths.set(['a.jpg', 'b.jpg']);
      withSwiper();

      await component.removePhoto(0);
      fixture.destroy();
      await advance(300);

      expect(update).not.toHaveBeenCalled();
      expect(slideTo).not.toHaveBeenCalled();
    });

    it('removes a photo quietly when the gallery closes while the file is deleted', async () => {
      installFakeClock();
      let deleted!: () => void;
      mockUIFileHelper.deleteInternalFile.and.returnValue(
        new Promise<void>((resolve) => (deleted = resolve)),
      );
      component.photoPaths.set(['a.jpg', 'b.jpg']);
      withSwiper();

      const removal = component.removePhoto(0);
      await drainMicrotasks();
      fixture.destroy();
      deleted();

      await expectAsync(removal).toBeResolved();
      await advance(300);
      expect(update).not.toHaveBeenCalled();
      expect(slideTo).not.toHaveBeenCalled();
    });
  });

  describe('adding the image of the clipboard', () => {
    function clipboardHolds(text: string): void {
      spyOn(navigator.clipboard, 'read').and.rejectWith(new Error('no item'));
      spyOn(navigator.clipboard, 'readText').and.resolveTo(text);
    }

    it('shows the stored photo and counts it', async () => {
      clipboardHolds('data:image/png;base64,AAAA');
      mockUIImage.showOptionChooser.and.resolveTo('CLIPBOARD');
      mockUIFileHelper.generateInternalPath.and.resolveTo('photo-1.png');
      mockUIFileHelper.writeInternalFileFromBase64.and.resolveTo({
        path: 'stored/photo-1.png',
      });

      await component.addPhoto();
      await fixture.whenStable();

      expect(component.photoPaths()).toEqual(['stored/photo-1.png']);
      const page: HTMLElement = fixture.nativeElement;
      expect(page.querySelectorAll('swiper-slide').length).toBe(1);
      expect(page.textContent).toContain('(1/4)');
    });

    it('tells when the clipboard holds no image', async () => {
      clipboardHolds('some text');
      mockUIImage.showOptionChooser.and.resolveTo('CLIPBOARD');

      await component.addPhoto();

      expect(mockUIAlert.showMessage).toHaveBeenCalledOnceWith(
        'NO_IMAGE_IN_CLIPBOARD',
      );
      expect(component.photoPaths()).toEqual([]);
    });
  });

  describe('attaching the photos', () => {
    it('follows the switch', async () => {
      const toggle: HTMLElement =
        fixture.nativeElement.querySelector('ion-toggle');

      toggle.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
      await fixture.whenStable();

      expect(component.attachPhotos()).toBeTrue();
      expect((toggle as HTMLElement & { checked: boolean }).checked).toBe(true);
    });
  });

  describe('removePhoto', () => {
    it('should delete file from internal storage', async () => {
      // Arrange
      component.photoPaths.set(['path/to/photo1.jpg', 'path/to/photo2.jpg']);
      mockUIFileHelper.deleteInternalFile.and.returnValue(Promise.resolve());

      // Act
      await component.removePhoto(0);

      // Assert
      expect(mockUIFileHelper.deleteInternalFile).toHaveBeenCalledWith(
        'path/to/photo1.jpg',
      );
    });

    it('should remove path from photoPaths array at given index', async () => {
      // Arrange
      component.photoPaths.set(['photo1.jpg', 'photo2.jpg', 'photo3.jpg']);
      mockUIFileHelper.deleteInternalFile.and.returnValue(Promise.resolve());

      // Act
      await component.removePhoto(1);

      // Assert
      expect(component.photoPaths()).toEqual(['photo1.jpg', 'photo3.jpg']);
    });

    it('should continue if file deletion fails', async () => {
      // WHY: File may not exist on disk, but we still want to remove from array

      // Arrange
      component.photoPaths.set(['photo1.jpg', 'photo2.jpg']);
      mockUIFileHelper.deleteInternalFile.and.returnValue(
        Promise.reject(new Error('File not found')),
      );

      // Act
      await component.removePhoto(0);

      // Assert - path should still be removed from array
      expect(component.photoPaths()).toEqual(['photo2.jpg']);
    });
  });

  describe('startAnalysis', () => {
    it('should dismiss modal with photoPaths, attachPhotos, confirm role, and component ID', () => {
      // Arrange
      component.photoPaths.set(['photo1.jpg', 'photo2.jpg']);
      component.attachPhotos.set(true);

      // Act
      component.startAnalysis();

      // Assert
      expect(mockModalCtrl.dismiss).toHaveBeenCalledWith(
        {
          photoPaths: ['photo1.jpg', 'photo2.jpg'],
          attachPhotos: true,
        },
        'confirm',
        AiImportPhotoGalleryComponent.COMPONENT_ID,
      );
    });
  });

  describe('cancel', () => {
    it('should delete all photos in photoPaths array', async () => {
      // WHY: Cleanup prevents orphaned temp files from consuming storage

      // Arrange
      component.photoPaths.set(['photo1.jpg', 'photo2.jpg', 'photo3.jpg']);
      mockUIFileHelper.deleteInternalFile.and.returnValue(Promise.resolve());

      // Act
      await component.cancel();

      // Assert
      expect(mockUIFileHelper.deleteInternalFile).toHaveBeenCalledTimes(3);
      expect(mockUIFileHelper.deleteInternalFile).toHaveBeenCalledWith(
        'photo1.jpg',
      );
      expect(mockUIFileHelper.deleteInternalFile).toHaveBeenCalledWith(
        'photo2.jpg',
      );
      expect(mockUIFileHelper.deleteInternalFile).toHaveBeenCalledWith(
        'photo3.jpg',
      );
    });

    it('should continue cleanup even if individual deletions fail', async () => {
      // Arrange
      component.photoPaths.set(['photo1.jpg', 'photo2.jpg']);
      let callCount = 0;
      mockUIFileHelper.deleteInternalFile.and.callFake(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.reject(new Error('File error'));
        }
        return Promise.resolve();
      });

      // Act
      await component.cancel();

      // Assert - should attempt to delete both files
      expect(mockUIFileHelper.deleteInternalFile).toHaveBeenCalledTimes(2);
    });

    it('should dismiss modal with null data, cancel role, and component ID', async () => {
      // Arrange
      component.photoPaths.set([]);

      // Act
      await component.cancel();

      // Assert
      expect(mockModalCtrl.dismiss).toHaveBeenCalledWith(
        null,
        'cancel',
        AiImportPhotoGalleryComponent.COMPONENT_ID,
      );
    });
  });
});
