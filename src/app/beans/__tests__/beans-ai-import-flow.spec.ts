import { Bean } from '../../../classes/bean/bean';
import type { AiImportOutcome } from '../ai-import/ai-import.page';
import { BeansPage } from '../beans.page';

describe('BeansPage after the AI import', () => {
  let page: BeansPage;
  let outcome: AiImportOutcome | undefined;
  let formRole: string | undefined;
  let openBeanForm: jasmine.Spy;
  let deletePhoto: jasmine.Spy;
  let navigate: jasmine.Spy;

  beforeEach(() => {
    outcome = undefined;
    formRole = undefined;
    openBeanForm = jasmine
      .createSpy('openBeanForm')
      .and.callFake(() => Promise.resolve(formRole));
    deletePhoto = jasmine.createSpy('deletePhoto').and.resolveTo();
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    page = Object.assign(Object.create(BeansPage.prototype), {
      aiImportFlow: { run: () => Promise.resolve(outcome) },
      uiBeanHelper: { openBeanForm },
      uiImage: { deletePhoto },
      router: { navigate },
    }) as BeansPage;
  });

  it('does nothing when the import was cancelled', async () => {
    await page.aiImport();

    expect(openBeanForm).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the form with the bean read and the photos to attach', async () => {
    const bean = new Bean();
    outcome = {
      kind: 'bean',
      bean,
      photos: ['a.jpg', 'b.jpg'],
      photoCount: 2,
    };
    formRole = 'saved';

    await page.aiImport();

    expect(openBeanForm).toHaveBeenCalledOnceWith({
      template: bean,
      reuseAttachments: true,
      recognised: true,
      photoCount: 2,
    });
    expect(bean.attachments).toEqual(['a.jpg', 'b.jpg']);
    expect(deletePhoto).not.toHaveBeenCalled();
  });

  it('keeps the photos of the bean apart from the list it was handed', async () => {
    const photos = ['a.jpg'];
    const bean = new Bean();
    outcome = { kind: 'bean', bean, photos, photoCount: 1 };

    await page.aiImport();

    expect(bean.attachments).not.toBe(photos);
  });

  it('deletes the attached photos through the photo service when the form is left without saving', async () => {
    const bean = new Bean();
    outcome = { kind: 'bean', bean, photos: ['a.jpg', 'b.jpg'], photoCount: 2 };

    await page.aiImport();

    expect(deletePhoto.calls.allArgs()).toEqual([
      [bean, 'a.jpg'],
      [bean, 'b.jpg'],
    ]);
  });

  it('fills in by hand: an empty form with the photos attached, nothing marked as recognised', async () => {
    outcome = { kind: 'manual', photos: ['a.jpg'] };

    await page.aiImport();

    expect(openBeanForm).toHaveBeenCalledOnceWith({
      template: { attachments: ['a.jpg'] },
      reuseAttachments: true,
    });
  });

  it('hands on what came of the product page', async () => {
    const bean = new Bean();
    outcome = {
      kind: 'bean',
      bean,
      photos: [],
      photoCount: 1,
      page: 'unreadable',
    };

    await page.aiImport();

    expect(openBeanForm).toHaveBeenCalledOnceWith({
      template: bean,
      reuseAttachments: false,
      recognised: true,
      photoCount: 1,
      productPage: 'unreadable',
    });
  });

  it('keeps the product page typed for the import when filling in by hand', async () => {
    outcome = { kind: 'manual', photos: [], url: 'https://roaster.example/' };

    await page.aiImport();

    expect(openBeanForm).toHaveBeenCalledOnceWith({
      template: { attachments: [], url: 'https://roaster.example/' },
      reuseAttachments: false,
    });
  });

  it('fills in by hand without photos when they are not kept', async () => {
    outcome = { kind: 'manual', photos: [] };

    await page.aiImport();

    expect(openBeanForm).toHaveBeenCalledOnceWith({
      template: { attachments: [] },
      reuseAttachments: false,
    });
  });

  it('opens the settings of the import at the setting to fix', async () => {
    outcome = { kind: 'settings', setting: 'ai.apiKey' };

    await page.aiImport();

    expect(navigate).toHaveBeenCalledOnceWith(
      ['/home/profile/settings/datenschutz'],
      { queryParams: { focus: 'ai.apiKey' } },
    );
    expect(openBeanForm).not.toHaveBeenCalled();
  });
});
