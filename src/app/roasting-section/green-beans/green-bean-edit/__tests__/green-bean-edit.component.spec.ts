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
import { UIImage } from '../../../../../services/uiImage';
import { UIToast } from '../../../../../services/uiToast';
import {
  DeepReadonly,
  freezeInDev,
} from '../../../../../stores/core/read-only';
import { GreenBeanCommands } from '../../../../../stores/green-beans/green-bean-commands';
import { GreenBeanEditComponent } from '../green-bean-edit.component';

/** The template is left out: the tabs have their own specs. */
describe('GreenBeanEditComponent', () => {
  const sort = (country: string) => ({ country }) as IBeanInformation;
  let steps: string[];
  let saved: boolean;
  /** Messages the collection shows for the write. */
  let reported: number;
  let shown: number;
  let edit: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    steps = [];
    saved = true;
    reported = 0;
    shown = 0;
    spyOn(StorageClass, 'getMessagesShown').and.callFake(() => shown);
    edit = jasmine.createSpy('edit').and.callFake((greenBean: IGreenBean) => {
      steps.push(`edit ${greenBean.name}`);
      shown += reported;
      return Promise.resolve(saved);
    });
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.overrideComponent(GreenBeanEditComponent, {
      set: { template: '', imports: [] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: GreenBeanCommands, useValue: { edit } },
        { provide: RequiredFields, useValue: { report } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        {
          provide: UIImage,
          useValue: {
            deleteAddedPhotos: () => Promise.resolve(),
            deleteRemovedPhotos: () => {
              steps.push('delete removed photos');
              return Promise.resolve();
            },
          },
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

  /** A stored green bean as the store hands it out: frozen in dev mode. */
  function stored(fields: Partial<IGreenBean> = {}): DeepReadonly<IGreenBean> {
    const greenBean = Object.assign(new GreenBean(), {
      name: 'Kenya',
      bean_information: [sort('Kenya'), sort('Ethiopia')],
      ...fields,
    });
    greenBean.config.uuid = 'stored';
    return freezeInDev(JSON.parse(JSON.stringify(greenBean)) as IGreenBean);
  }

  function open(greenBean: DeepReadonly<IGreenBean>): GreenBeanEditComponent {
    const fixture = TestBed.createComponent(GreenBeanEditComponent);
    fixture.componentRef.setInput('greenBean', greenBean);
    const form = fixture.componentInstance;
    form.ionViewWillEnter();
    return form;
  }

  it('works on a copy, so the stored green bean stays as it is until it is saved', () => {
    const entry = stored();

    const form = open(entry);
    form.data().name = 'Brazil';
    form.data().bean_information[0].country = 'Brazil';
    form.data().bean_information.splice(1, 1);
    form.data().bean_information.push(sort('Peru'));

    expect(form.data()).toBeInstanceOf(GreenBean);
    expect(entry.name).toBe('Kenya');
    expect(entry.bean_information).toEqual([sort('Kenya'), sort('Ethiopia')]);
    expect(form.data().bean_information).toEqual([
      sort('Brazil'),
      sort('Peru'),
    ]);
    expect(trackEvent).toHaveBeenCalledOnceWith('GREEN_BEAN', 'EDIT');
  });

  it('saves the draft through the commands, then deletes removed photos, tells, tracks and closes', async () => {
    const form = open(stored());
    form.data().name = 'Brazil';

    await form.editBean();

    expect(edit).toHaveBeenCalledOnceWith(form.data());
    expect(steps).toEqual([
      'edit Brazil',
      'delete removed photos',
      'toast TOAST_GREEN_BEAN_EDITED_SUCCESSFULLY',
      'dismiss undefined green-bean-edit',
    ]);
    expect(trackEvent).toHaveBeenCalledWith('GREEN_BEAN', 'EDIT_FINISH');
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('stays open with one message, no toast and the removed photos kept when nothing was saved', async () => {
    saved = false;
    const form = open(stored());

    await form.editBean();

    expect(steps).toEqual(['edit Kenya']);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(trackEvent).not.toHaveBeenCalledWith('GREEN_BEAN', 'EDIT_FINISH');
  });

  it('stays open without a second message when the collection told of the failure', async () => {
    saved = false;
    reported = 1;
    const form = open(stored());

    await form.editBean();

    expect(steps).toEqual(['edit Kenya']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('saves nothing without a name and points to the general tab', async () => {
    const form = open(stored());
    form.data().name = ' ';
    form.segment.set('sortinformation');
    report.and.callFake((_host: HTMLElement, show: () => void) => {
      show();
      return Promise.resolve();
    });

    await form.editBean();

    expect(edit).not.toHaveBeenCalled();
    expect(form.segment()).toBe('general');
    expect(steps).toEqual([]);
  });

  it('closes without storing anything on cancel', () => {
    const form = open(stored());
    form.data().name = 'Dropped';

    form.dismiss();

    expect(edit).not.toHaveBeenCalled();
    expect(steps).toEqual(['dismiss undefined green-bean-edit']);
  });
});
