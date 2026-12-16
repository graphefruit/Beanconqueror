import {
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeansEditComponent } from '../beans-edit.component';

/** The template is left out: the tabs have their own specs. */
describe('BeansEditComponent', () => {
  const sort = (country: string) => ({ country }) as IBeanInformation;
  let steps: string[];
  let saved: boolean;
  /** Messages the collection shows for the write. */
  let reported: number;
  let shown: number;
  let settings: WritableSignal<ISettings>;
  let saveEdit: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    steps = [];
    saved = true;
    reported = 0;
    shown = 0;
    spyOn(StorageClass, 'getMessagesShown').and.callFake(() => shown);
    settings = signal<ISettings>(new Settings());
    saveEdit = jasmine.createSpy('saveEdit').and.callFake((bean: Bean) => {
      steps.push(`save ${bean.name}`);
      shown += reported;
      return Promise.resolve(saved);
    });
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.overrideComponent(BeansEditComponent, {
      set: { template: '', imports: [] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: BeanCommands, useValue: { saveEdit } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: RequiredFields, useValue: { report } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: Platform, useValue: {} },
        { provide: AlertController, useValue: {} },
        {
          provide: UIImage,
          useValue: {
            deleteAddedPhotos: () => Promise.resolve(),
            deleteRemovedPhotos: () => {
              steps.push('delete photos');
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

  function open(stored: Bean): BeansEditComponent {
    const fixture = TestBed.createComponent(BeansEditComponent);
    fixture.componentRef.setInput('bean', stored);
    fixture.componentInstance.ionViewWillEnter();
    return fixture.componentInstance;
  }

  function storedBean(fields: Partial<Bean> = {}): Bean {
    const bean = Object.assign(new Bean(), { name: 'Kenya' }, fields);
    bean.config.uuid = 'kenya';
    return bean;
  }

  it('tracks that it was opened', () => {
    open(storedBean());

    expect(trackEvent).toHaveBeenCalledOnceWith('BEAN', 'EDIT');
  });

  it('works on a deep copy: the stored bean stays as it is until it is saved', () => {
    const stored = storedBean({
      bean_information: [sort('Kenya'), sort('Ethiopia')],
    });
    stored.bean_roast_information.roaster_machine = 'r1';

    const form = open(stored);
    const data = form.data();
    data.bean_information[0].country = 'Brazil';
    data.bean_information.splice(1, 1);
    data.bean_roast_information.roaster_machine = 'r2';

    expect(stored.bean_information).toEqual([sort('Kenya'), sort('Ethiopia')]);
    expect(stored.bean_roast_information.roaster_machine).toBe('r1');
    expect(form.data()).toBe(data);
    expect(data).toBeInstanceOf(Bean);
  });

  it('saves the draft, deletes removed photos after that and closes', async () => {
    const form = open(storedBean());
    form.data().name = 'Kenya AA';
    form.data().roaster = 'Nord';

    await form.editBean();

    expect(saveEdit).toHaveBeenCalledOnceWith(form.data());
    expect(steps).toEqual([
      'save Kenya AA',
      'delete photos',
      'toast TOAST_BEAN_EDITED_SUCCESSFULLY',
      'dismiss undefined bean-edit',
    ]);
    expect(trackEvent.calls.allArgs()).toEqual([
      ['BEAN', 'EDIT'],
      ['BEAN', 'EDIT_FINISH'],
      ['BEAN', 'EDIT_ROASTER_Nord', 'Kenya AA'],
    ]);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('stays open with one message when nothing was saved and nobody said so', async () => {
    saved = false;
    const form = open(storedBean());

    await form.editBean();

    expect(steps).toEqual(['save Kenya']);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(trackEvent).toHaveBeenCalledTimes(1);
  });

  it('stays open without a second message when the collection told of the failure', async () => {
    saved = false;
    reported = 1;
    const form = open(storedBean());

    await form.editBean();

    expect(steps).toEqual(['save Kenya']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('saves nothing without a name and points to the general tab', async () => {
    const form = open(storedBean());
    form.data().name = '  ';
    form.segment.set('frozen');
    report.and.callFake((_host: HTMLElement, show: () => void) => {
      show();
      return Promise.resolve();
    });

    await form.editBean();

    expect(saveEdit).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledTimes(1);
    expect(form.segment()).toBe('general');
  });

  it('closes without asking when nothing was changed', async () => {
    const form = open(storedBean());

    await form.confirmDismiss();

    expect(steps).toEqual(['dismiss undefined bean-edit']);
  });

  for (const on of [false, true]) {
    it(`shows the tabs the bean and the settings ask for, all ${on ? 'on' : 'off'}`, () => {
      const next = new Settings();
      next.freeze_coffee_beans = on;
      next.bean_manage_parameters.bean_information = on;
      settings.set(next);
      const bean = storedBean();
      bean.bean_roast_information.bean_uuid = on ? 'green' : '';

      const form = open(bean);

      expect([form.showRoast(), form.showFrozen(), form.showSorts()]).toEqual([
        on,
        on,
        on,
      ]);
    });
  }
});
