import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IBean } from '../../../../interfaces/bean/iBean';
import { PHOTO_REFERENCES } from '../../../../services/attachmentManifest/photo-references';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIImage } from '../../../../services/uiImage';
import { drainMicrotasks } from '../../../../test-utils';
import { BeanPageHarness } from '../../../../test-utils/bean-page-harness';
import { BeanFormComponent } from '../bean-form.component';

/**
 * Photos that came with a shared bean or an import belong to the form from
 * the moment it opens: their files are stored, but no bean refers to them.
 */
describe('BeanFormComponent with photos handed over to it', () => {
  let harness: BeanPageHarness;
  let deleteInternalFile: jasmine.Spy;

  const beans = () => harness.db.entries<IBean>('BEANS');

  beforeEach(async () => {
    harness = new BeanPageHarness();
    deleteInternalFile = jasmine
      .createSpy('deleteInternalFile')
      .and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PHOTO_REFERENCES,
          useValue: {
            isReferenced: (path: string) =>
              beans().some((bean) => bean.attachments.includes(path)),
          },
        },
      ],
    });
    TestBed.overrideProvider(UIFileHelper, {
      useValue: { deleteInternalFile },
    });
    TestBed.overrideProvider(UIImage, { useFactory: () => new UIImage() });
    await harness.setUp({ BEANS: [] });
  });

  async function open(): Promise<ComponentFixture<BeanFormComponent>> {
    const fixture = TestBed.createComponent(BeanFormComponent);
    fixture.componentRef.setInput('template', {
      name: 'Shared',
      attachments: ['a.jpg', 'b.jpg'],
    });
    fixture.componentRef.setInput('reuseAttachments', true);
    await fixture.whenStable();
    await fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();
    return fixture;
  }

  it('deletes their files, each once, when it is left without saving', async () => {
    const fixture = await open();
    expect(deleteInternalFile).not.toHaveBeenCalled();

    fixture.destroy();
    await drainMicrotasks();

    expect(deleteInternalFile.calls.allArgs()).toEqual([['a.jpg'], ['b.jpg']]);
  });

  it('keeps their files with the bean once it is saved', async () => {
    const fixture = await open();

    await fixture.componentInstance.save();
    fixture.destroy();
    await drainMicrotasks();

    expect(beans().map((bean) => bean.attachments)).toEqual([
      ['a.jpg', 'b.jpg'],
    ]);
    expect(deleteInternalFile).not.toHaveBeenCalled();
  });
});
