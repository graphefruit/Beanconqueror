import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { GreenBean } from '../../../../../classes/green-bean/green-bean';
import { StorageClass } from '../../../../../classes/storageClass';
import { IBeanInformation } from '../../../../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../../../../interfaces/green-bean/iGreenBean';
import { RequiredFields } from '../../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../../services/uiAlert';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { UIImage } from '../../../../../services/uiImage';
import { UIToast } from '../../../../../services/uiToast';
import {
  DeepReadonly,
  freezeInDev,
} from '../../../../../stores/core/read-only';
import { GreenBeanCommands } from '../../../../../stores/green-beans/green-bean-commands';
import { GreenBeanAddComponent } from '../green-bean-add.component';

/** The template is left out: the tabs have their own specs. */
describe('GreenBeanAddComponent', () => {
  const sort = (country: string) => ({ country }) as IBeanInformation;
  let steps: string[];
  let saved: boolean;
  /** Messages the collection shows for the write. */
  let reported: number;
  let shown: number;
  let add: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let duplicate: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let deleteAddedPhotos: jasmine.Spy;

  beforeEach(() => {
    steps = [];
    saved = true;
    reported = 0;
    shown = 0;
    spyOn(StorageClass, 'getMessagesShown').and.callFake(() => shown);
    add = jasmine.createSpy('add').and.callFake((greenBean: IGreenBean) => {
      steps.push(`add ${greenBean.name}`);
      shown += reported;
      return Promise.resolve(saved);
    });
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    duplicate = jasmine
      .createSpy('duplicateInternalFile')
      .and.callFake((path: string) => Promise.resolve(`copy-${path}`));
    trackEvent = jasmine.createSpy('trackEvent');
    deleteAddedPhotos = jasmine.createSpy('deleteAddedPhotos').and.resolveTo();
    TestBed.overrideComponent(GreenBeanAddComponent, {
      set: { template: '', imports: [] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: GreenBeanCommands, useValue: { add } },
        { provide: RequiredFields, useValue: { report } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UIImage, useValue: { deleteAddedPhotos } },
        {
          provide: UIFileHelper,
          useValue: { duplicateInternalFile: duplicate },
        },
        {
          provide: UIToast,
          useValue: {
            showInfoToast: (key: string) => steps.push(`toast ${key}`),
          },
        },
        {
          provide: ModalController,
          useValue: {
            dismiss: (_data: unknown, role: string, id: string) => {
              steps.push(`dismiss ${role} ${id}`);
              return Promise.resolve(true);
            },
          },
        },
      ],
    });
  });

  function create(template?: DeepReadonly<IGreenBean>): GreenBeanAddComponent {
    const fixture = TestBed.createComponent(GreenBeanAddComponent);
    if (template) {
      fixture.componentRef.setInput('green_bean_template', template);
    }
    return fixture.componentInstance;
  }

  async function open(
    template?: DeepReadonly<IGreenBean>,
  ): Promise<GreenBeanAddComponent> {
    const form = create(template);
    await form.ionViewWillEnter();
    return form;
  }

  /** A stored green bean as the store hands it out: frozen in dev mode. */
  function stored(fields: Partial<IGreenBean>): DeepReadonly<IGreenBean> {
    const greenBean = Object.assign(new GreenBean(), fields);
    greenBean.config.uuid = 'stored';
    return freezeInDev(JSON.parse(JSON.stringify(greenBean)) as IGreenBean);
  }

  it('starts with one variety of 100 % and shows its tabs', async () => {
    const form = await open();

    expect(trackEvent).toHaveBeenCalledOnceWith('GREEN_BEAN', 'ADD');
    expect(form.data.bean_information).toEqual([
      { percentage: 100 } as IBeanInformation,
    ]);
    expect(form.loaded()).toBeTrue();
  });

  it('repeats a green bean roastable, without its date, rating and change info', async () => {
    const template = stored({
      name: 'Sumatra',
      note: 'wet hulled',
      aromatics: 'Earthy',
      weight: 1000,
      cost: 20,
      decaffeinated: true,
      url: 'https://example.com',
      ean_article_number: '123',
      cupping_points: '84',
      date: '2026-01-01T00:00:00.000Z',
      rating: 4,
      finished: true,
      bean_information: [sort('Sumatra')],
    });

    const form = await open(template);

    expect(form.data).toEqual(
      jasmine.objectContaining({
        name: 'Sumatra',
        note: 'wet hulled',
        aromatics: 'Earthy',
        weight: 1000,
        cost: 20,
        decaffeinated: true,
        url: 'https://example.com',
        ean_article_number: '123',
        cupping_points: '84',
        date: '',
        rating: 0,
        finished: false,
        bean_information: [sort('Sumatra')],
      }),
    );
    expect(form.data.config.uuid).toBe('');
  });

  it('leaves the repeated green bean as it is when the form changes its varieties', async () => {
    const template = stored({ name: 'Kenya', bean_information: [] });

    const form = await open(template);
    form.data.bean_information[0].country = 'Brazil';
    form.data.bean_information.push(sort('Peru'));

    // A change to the template would throw, as store entries are frozen.
    expect(template.bean_information).toEqual([]);
    expect(form.data.bean_information).toEqual([
      { percentage: 100, country: 'Brazil' } as IBeanInformation,
      sort('Peru'),
    ]);
  });

  it('shows the tabs of a repeated green bean only once its photos are copied', async () => {
    let copied: (path: string) => void;
    duplicate.and.callFake(
      () => new Promise<string>((resolve) => (copied = resolve)),
    );
    const template = stored({ name: 'Guji', attachments: ['photo.jpg'] });
    const form = create(template);

    const entered = form.ionViewWillEnter();
    await Promise.resolve();
    expect(form.data.name).toBe('Guji');
    expect(form.loaded()).toBeFalse();

    copied('copy.jpg');
    await entered;

    expect(form.loaded()).toBeTrue();
    expect(form.data.attachments).toEqual(['copy.jpg']);
    expect(template.attachments).toEqual(['photo.jpg']);
  });

  it('leaves out a photo that cannot be copied', async () => {
    duplicate.and.callFake((path: string) =>
      path === 'gone.jpg'
        ? Promise.reject(new Error('no file'))
        : Promise.resolve(`copy-${path}`),
    );

    const form = await open(
      stored({ name: 'Guji', attachments: ['gone.jpg', 'photo.jpg'] }),
    );

    expect(form.data.attachments).toEqual(['copy-photo.jpg']);
  });

  it('adds the green bean through the commands, then tells, tracks and closes', async () => {
    const form = await open();
    form.data.name = 'Kenya';

    await form.addBean();

    expect(add).toHaveBeenCalledOnceWith(form.data);
    expect(steps).toEqual([
      'add Kenya',
      'toast TOAST_GREEN_BEAN_ADDED_SUCCESSFULLY',
      'dismiss undefined green-bean-add',
    ]);
    expect(trackEvent).toHaveBeenCalledWith('GREEN_BEAN', 'ADD_FINISH');
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('stays open with one message and no toast when nothing was saved and nobody said so', async () => {
    saved = false;
    const form = await open();
    form.data.name = 'Kenya';

    await form.addBean();

    expect(steps).toEqual(['add Kenya']);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(trackEvent).not.toHaveBeenCalledWith('GREEN_BEAN', 'ADD_FINISH');
  });

  it('stays open without a second message when the collection told of the failure', async () => {
    saved = false;
    reported = 1;
    const form = await open();
    form.data.name = 'Kenya';

    await form.addBean();

    expect(steps).toEqual(['add Kenya']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  for (const name of ['', '  ']) {
    it(`adds nothing with the name "${name}" and points to the general tab`, async () => {
      const form = await open();
      form.data.name = name;
      form.segment.set('sortinformation');
      report.and.callFake((_host: HTMLElement, show: () => void) => {
        show();
        return Promise.resolve();
      });

      await form.addBean();

      expect(add).not.toHaveBeenCalled();
      expect(form.segment()).toBe('general');
      expect(steps).toEqual([]);
    });
  }

  it('closes without storing anything on cancel', async () => {
    const form = await open();
    form.data.name = 'Dropped';

    form.dismiss();

    expect(add).not.toHaveBeenCalled();
    expect(steps).toEqual(['dismiss undefined green-bean-add']);
    // The photos added in it; a saved green bean keeps the files it refers to.
    expect(deleteAddedPhotos).toHaveBeenCalledOnceWith(form.data);
  });
});
