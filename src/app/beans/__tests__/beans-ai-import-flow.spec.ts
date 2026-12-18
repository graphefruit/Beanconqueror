import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import type { AiImportOutcome } from '../ai-import/ai-import.page';
import { BeansPage } from '../beans.page';

describe('BeansPage after the AI import', () => {
  let page: BeansPage;
  let outcome: AiImportOutcome | undefined;
  let formRole: string | undefined;
  let openBeanForm: jasmine.Spy;
  let deleteInternalFile: jasmine.Spy;
  let navigateByUrl: jasmine.Spy;

  beforeEach(() => {
    outcome = undefined;
    formRole = undefined;
    openBeanForm = jasmine
      .createSpy('openBeanForm')
      .and.callFake(() => Promise.resolve(formRole));
    deleteInternalFile = jasmine
      .createSpy('deleteInternalFile')
      .and.resolveTo();
    navigateByUrl = jasmine.createSpy('navigateByUrl').and.resolveTo(true);
    page = Object.assign(Object.create(BeansPage.prototype), {
      aiImportFlow: { run: () => Promise.resolve(outcome) },
      uiBeanHelper: { openBeanForm },
      uiFileHelper: { deleteInternalFile },
      router: { navigateByUrl },
    }) as BeansPage;
  });

  it('does nothing when the import was cancelled', async () => {
    await page.aiImport();

    expect(openBeanForm).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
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
    expect(deleteInternalFile).not.toHaveBeenCalled();
  });

  it('keeps the photos of the bean apart from the list it was handed', async () => {
    const photos = ['a.jpg'];
    const bean = new Bean();
    outcome = { kind: 'bean', bean, photos, photoCount: 1 };

    await page.aiImport();

    expect(bean.attachments).not.toBe(photos);
  });

  it('deletes the attached photos when the form is left without saving', async () => {
    outcome = {
      kind: 'bean',
      bean: new Bean(),
      photos: ['a.jpg', 'b.jpg'],
      photoCount: 2,
    };
    deleteInternalFile.and.callFake((path: string) =>
      path === 'a.jpg' ? Promise.reject(new Error('gone')) : Promise.resolve(),
    );

    await page.aiImport();

    expect(deleteInternalFile.calls.allArgs()).toEqual([['a.jpg'], ['b.jpg']]);
  });

  it('fills in by hand: an empty form, the photos attached, nothing marked as recognised', async () => {
    outcome = { kind: 'manual', photos: ['a.jpg'] };

    await page.aiImport();

    const props = openBeanForm.calls.mostRecent().args[0] as {
      template: IBean;
      reuseAttachments: boolean;
    };
    expect(props).toEqual({
      template: jasmine.any(Bean),
      reuseAttachments: true,
    });
    expect(props.template.name).toBe('');
    expect(props.template.attachments).toEqual(['a.jpg']);
  });

  it('fills in by hand without photos when they are not kept', async () => {
    outcome = { kind: 'manual', photos: [] };

    await page.aiImport();

    expect(openBeanForm).toHaveBeenCalledOnceWith({
      template: jasmine.any(Bean),
      reuseAttachments: false,
    });
  });

  it('opens the settings of the import at the setting to fix', async () => {
    outcome = { kind: 'settings', setting: 'ai.apiKey' };

    await page.aiImport();

    expect(navigateByUrl).toHaveBeenCalledOnceWith(
      '/home/profile/settings/datenschutz?focus=ai.apiKey',
    );
    expect(openBeanForm).not.toHaveBeenCalled();
  });
});
