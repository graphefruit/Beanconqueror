import { Bean } from '../../../classes/bean/bean';
import { AiImportPhotoGalleryComponent } from '../../../components/ai-import-photo-gallery/ai-import-photo-gallery.component';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { BeanFormComponent } from '../bean-form/bean-form.component';
import { BeansPage } from '../beans.page';

interface Gallery {
  role?: string;
  data?: { photoPaths?: string[]; attachPhotos?: boolean };
}

/** An import service, on the device or in the cloud: both look alike here. */
interface ImportService {
  checkReadiness: jasmine.Spy;
  captureAndExtractBeanData: jasmine.Spy;
  extractBeanDataFromImages: jasmine.Spy;
}

function importService(): ImportService {
  return {
    checkReadiness: jasmine.createSpy('checkReadiness'),
    captureAndExtractBeanData: jasmine.createSpy('captureAndExtractBeanData'),
    extractBeanDataFromImages: jasmine.createSpy('extractBeanDataFromImages'),
  };
}

describe('BeansPage AI import of a bean', () => {
  let page: BeansPage;
  let capacitor: boolean;
  let provider: AI_PROVIDER_ENUM;
  let onDevice: ImportService;
  let cloud: ImportService;
  let created: { component: unknown; componentProps?: unknown }[];
  let gallery: Gallery;
  let addRole: string | undefined;
  let showMessage: jasmine.Spy;
  let deleteInternalFile: jasmine.Spy;

  beforeEach(() => {
    capacitor = true;
    provider = AI_PROVIDER_ENUM.APPLE_INTELLIGENCE;
    onDevice = importService();
    cloud = importService();
    created = [];
    gallery = {
      role: 'confirm',
      data: { photoPaths: ['a.jpg', 'b.jpg'], attachPhotos: false },
    };
    addRole = undefined;
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    deleteInternalFile = jasmine
      .createSpy('deleteInternalFile')
      .and.resolveTo();
    page = Object.assign(Object.create(BeansPage.prototype), {
      platform: { is: () => capacitor },
      settings: () => ({ ai_provider: provider }),
      uiLog: { warn: () => undefined },
      uiAnalytics: { trackEvent: () => undefined },
      uiAlert: {
        showMessage,
        showLoadingSpinner: () => Promise.resolve(),
        hideLoadingSpinner: () => Promise.resolve(),
      },
      uiFileHelper: { deleteInternalFile },
      modalController: {
        create: (options: { component: unknown; componentProps?: unknown }) => {
          created.push(options);
          return Promise.resolve({
            present: () => Promise.resolve(),
            onDidDismiss: () => Promise.resolve(gallery),
            onWillDismiss: () => Promise.resolve({ role: addRole }),
          });
        },
      },
      uiBeanHelper: {
        openBeanForm: (componentProps: unknown) => {
          created.push({ component: BeanFormComponent, componentProps });
          return Promise.resolve(addRole);
        },
      },
      onDeviceImportService: onDevice,
      cloudAiBeanImportService: cloud,
    }) as BeansPage;
  });

  it('does nothing outside the app', async () => {
    capacitor = false;

    await page.aiImportBean();
    await page.aiImportBeanMulti();

    expect(onDevice.checkReadiness).not.toHaveBeenCalled();
    expect(created).toEqual([]);
  });

  for (const where of ['device', 'cloud'] as const) {
    describe(`on the ${where}`, () => {
      let service: ImportService;
      let other: ImportService;

      beforeEach(() => {
        provider =
          where === 'cloud'
            ? AI_PROVIDER_ENUM.OPENAI
            : AI_PROVIDER_ENUM.GEMINI_NANO;
        service = where === 'cloud' ? cloud : onDevice;
        other = where === 'cloud' ? onDevice : cloud;
        service.checkReadiness.and.returnValue({ ready: true });
      });

      it('tells why it cannot import yet', async () => {
        service.checkReadiness.and.returnValue({
          ready: false,
          message: 'NO_MODEL',
        });

        await page.aiImportBean();
        await page.aiImportBeanMulti();

        expect(showMessage.calls.allArgs()).toEqual([
          ['NO_MODEL', 'AI_IMPORT_NOT_AVAILABLE', undefined, true],
          ['NO_MODEL', 'AI_IMPORT_NOT_AVAILABLE', undefined, true],
        ]);
        expect(other.checkReadiness).not.toHaveBeenCalled();
        expect(created).toEqual([]);
      });

      it('opens the form with the bean read from one photo', async () => {
        const bean = new Bean();
        service.captureAndExtractBeanData.and.resolveTo(bean);

        await page.aiImportBean();

        expect(created).toEqual([
          jasmine.objectContaining({
            component: BeanFormComponent,
            componentProps: {
              template: bean,
              reuseAttachments: true,
              recognised: true,
            },
          }),
        ]);
      });

      it('opens nothing when the photo was not taken', async () => {
        service.captureAndExtractBeanData.and.resolveTo(null);

        await page.aiImportBean();

        expect(created).toEqual([]);
        expect(showMessage).not.toHaveBeenCalled();
      });

      it('tells when reading one photo failed', async () => {
        service.captureAndExtractBeanData.and.rejectWith(new Error('blurred'));

        await page.aiImportBean();

        expect(showMessage).toHaveBeenCalledOnceWith(
          'blurred',
          'ERROR_OCCURED',
          undefined,
          true,
        );
      });

      it('stops when the gallery is closed without photos', async () => {
        gallery = { role: 'cancel' };

        await page.aiImportBeanMulti();
        gallery = { role: 'confirm', data: { photoPaths: [] } };
        await page.aiImportBeanMulti();

        expect(created.map((one) => one.component)).toEqual([
          AiImportPhotoGalleryComponent,
          AiImportPhotoGalleryComponent,
        ]);
        expect(service.extractBeanDataFromImages).not.toHaveBeenCalled();
      });

      it('opens the form with the bean and its photos read from several', async () => {
        const bean = new Bean();
        gallery.data.attachPhotos = true;
        service.extractBeanDataFromImages.and.resolveTo({
          bean,
          attachmentPaths: ['beans/a.jpg'],
        });
        addRole = 'saved';

        await page.aiImportBeanMulti();

        expect(service.extractBeanDataFromImages).toHaveBeenCalledOnceWith(
          ['a.jpg', 'b.jpg'],
          true,
        );
        expect(created[1]).toEqual(
          jasmine.objectContaining({
            component: BeanFormComponent,
            componentProps: {
              template: bean,
              reuseAttachments: true,
              recognised: true,
              photoCount: 2,
            },
          }),
        );
        expect(bean.attachments).toEqual(['beans/a.jpg']);
        expect(deleteInternalFile).not.toHaveBeenCalled();
      });

      it('removes the attached photos when the form is left without saving', async () => {
        service.extractBeanDataFromImages.and.resolveTo({
          bean: new Bean(),
          attachmentPaths: ['beans/a.jpg', 'beans/b.jpg'],
        });
        deleteInternalFile.and.callFake((path: string) =>
          path === 'beans/a.jpg'
            ? Promise.reject(new Error('gone'))
            : Promise.resolve(),
        );

        await page.aiImportBeanMulti();

        expect(deleteInternalFile.calls.allArgs()).toEqual([
          ['beans/a.jpg'],
          ['beans/b.jpg'],
        ]);
      });

      it('removes the photos that were not to be kept when reading failed, and tells', async () => {
        service.extractBeanDataFromImages.and.rejectWith(new Error('timeout'));
        deleteInternalFile.and.rejectWith(new Error('gone'));

        await page.aiImportBeanMulti();

        expect(deleteInternalFile.calls.allArgs()).toEqual([
          ['a.jpg'],
          ['b.jpg'],
        ]);
        expect(showMessage).toHaveBeenCalledOnceWith(
          'timeout',
          'ERROR_OCCURED',
          undefined,
          true,
        );
      });

      it('keeps photos that were to be kept when reading failed', async () => {
        gallery.data.attachPhotos = true;
        service.extractBeanDataFromImages.and.rejectWith(new Error('timeout'));

        await page.aiImportBeanMulti();

        expect(deleteInternalFile).not.toHaveBeenCalled();
        expect(showMessage).toHaveBeenCalledTimes(1);
      });
    });
  }
});
