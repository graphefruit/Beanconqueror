import {
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import moment from 'moment';

import { Bean } from '../../../../classes/bean/bean';
import { BeanRoastInformation } from '../../../../classes/bean/beanRoastInformation';
import { GreenBean } from '../../../../classes/green-bean/green-bean';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeansAddComponent } from '../beans-add.component';

/** The template is left out: the tabs have their own specs. */
describe('BeansAddComponent', () => {
  const sort = (country: string) => ({ country }) as IBeanInformation;
  let steps: string[];
  let saved: boolean;
  /** Messages the collection shows for the write. */
  let reported: number;
  let shown: number;
  let settings: WritableSignal<ISettings>;
  let add: jasmine.Spy;
  let updateSettings: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let showConfirm: jasmine.Spy;
  let report: jasmine.Spy;
  let duplicate: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let trackBulkEvents: jasmine.Spy;
  let trackBulkContentImpressions: jasmine.Spy;

  beforeEach(() => {
    steps = [];
    saved = true;
    reported = 0;
    shown = 0;
    spyOn(StorageClass, 'getMessagesShown').and.callFake(() => shown);
    settings = signal<ISettings>(new Settings());
    add = jasmine.createSpy('add').and.callFake((bean: Bean) => {
      steps.push(`add ${bean.name}`);
      shown += reported;
      return Promise.resolve(saved);
    });
    updateSettings = jasmine.createSpy('update').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showConfirm = jasmine.createSpy('showConfirm').and.resolveTo('YES');
    report = jasmine.createSpy('report').and.resolveTo();
    duplicate = jasmine
      .createSpy('duplicateInternalFile')
      .and.callFake((path: string) => Promise.resolve(`copy-${path}`));
    trackEvent = jasmine.createSpy('trackEvent');
    trackBulkEvents = jasmine.createSpy('trackBulkEvents');
    trackBulkContentImpressions = jasmine.createSpy(
      'trackBulkContentImpressions',
    );
    TestBed.overrideComponent(BeansAddComponent, {
      set: { template: '', imports: [] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: BeanCommands, useValue: { add } },
        {
          provide: SettingsStore,
          useValue: { settings, update: updateSettings },
        },
        { provide: RequiredFields, useValue: { report } },
        { provide: UIAlert, useValue: { showMessage, showConfirm } },
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent,
            trackBulkEvents,
            trackBulkContentImpressions,
          },
        },
        {
          provide: UIBeanHelper,
          useValue: {
            logUsedBeanParameters: () => steps.push('log parameters'),
          },
        },
        {
          provide: UIHelper,
          useValue: { cloneData: (v: unknown) => StorageClass.cloneData(v) },
        },
        {
          provide: UIImage,
          useValue: { deleteAddedPhotos: () => Promise.resolve() },
        },
        {
          provide: UIFileHelper,
          useValue: { duplicateInternalFile: duplicate },
        },
        { provide: Platform, useValue: {} },
        { provide: AlertController, useValue: {} },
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

  function create(inputs: Record<string, unknown> = {}): BeansAddComponent {
    const fixture = TestBed.createComponent(BeansAddComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    return fixture.componentInstance;
  }

  async function open(
    inputs: Record<string, unknown> = {},
  ): Promise<BeansAddComponent> {
    const form = create(inputs);
    await form.ionViewWillEnter();
    return form;
  }

  it('starts with one empty variety and shows its tabs', async () => {
    const form = await open();

    expect(trackEvent).toHaveBeenCalledOnceWith('BEAN', 'ADD');
    expect(form.data.bean_information).toEqual([{} as IBeanInformation]);
    expect(form.loaded()).toBeTrue();
    expect(form.showRoast()).toBeFalse();
  });

  it('starts with the sorts of the green bean and leaves them as they are', async () => {
    const greenBean = new GreenBean();
    greenBean.config.uuid = 'green';
    greenBean.name = 'Raw Kenya';
    greenBean.bean_information = [sort('Kenya')];

    const form = await open({ greenBean });
    form.data.bean_information[0].country = 'Brazil';
    form.data.bean_information.push(sort('Peru'));

    expect(greenBean.bean_information).toEqual([sort('Kenya')]);
    expect(form.data.name).toBe('Raw Kenya');
    expect(form.data.bean_roast_information.bean_uuid).toBe('green');
    expect(form.showRoast()).toBeTrue();
  });

  it('shows the tabs of a repeated bean only once it is filled in, photos copied', async () => {
    const template = Object.assign(new Bean(), {
      name: 'Guji',
      attachments: ['photo.jpg'],
    });
    let copied: (path: string) => void;
    duplicate.and.callFake(
      () => new Promise<string>((resolve) => (copied = resolve)),
    );
    const form = create({ bean_template: template });

    const entered = form.ionViewWillEnter();
    await Promise.resolve();
    expect(form.data.name).toBe('Guji');
    expect(form.loaded()).toBeFalse();

    copied('copy.jpg');
    await entered;

    expect(form.loaded()).toBeTrue();
    expect(form.data.attachments).toEqual(['copy.jpg']);
  });

  it('takes over the photos of a bean read from a photo as they are', async () => {
    const template = Object.assign(new Bean(), {
      name: 'Guji',
      attachments: ['photo.jpg'],
    });

    const form = await open({
      bean_template: template,
      reuse_attachments: true,
    });

    expect(duplicate).not.toHaveBeenCalled();
    expect(form.data.attachments).toEqual(['photo.jpg']);
  });

  it('leaves out a photo that cannot be copied', async () => {
    duplicate.and.rejectWith(new Error('no file'));
    const template = Object.assign(new Bean(), {
      name: 'Guji',
      attachments: ['photo.jpg'],
    });

    const form = await open({ bean_template: template });

    expect(form.data.attachments).toEqual([]);
  });

  it('repeats the data of a bean, but not what belongs to the bag that was used', async () => {
    const cupping = { ...new Bean().cupping, body: 4, notes: 'Juicy' };
    const flavor = {
      predefined_flavors: { 3: true },
      custom_flavors: ['Plum'],
    };
    const template = Object.assign(new Bean(), {
      name: 'Guji',
      roaster: 'Nord',
      roastingDate: '2026-02-01T08:00:00.000Z',
      note: 'Fruity',
      roast: 'CITY_ROAST',
      roast_custom: 'House',
      roast_range: 2,
      beanMix: 'BLEND',
      aromatics: 'Berry',
      weight: 250,
      cost: 12.5,
      bean_roasting_type: 'FILTER',
      decaffeinated: true,
      url: 'https://roaster.example/guji',
      ean_article_number: '4006381333931',
      co2e_kg: 1.2,
      cupping_points: '88',
      bean_information: [sort('Ethiopia')],
      cupping,
      cupped_flavor: flavor,
      qr_code: 'QR-1',
      // What belongs to the bag that was used:
      rating: 4,
      favourite: true,
      finished: true,
      frozenDate: '2026-02-10T08:00:00.000Z',
      unfrozenDate: '2026-02-20T08:00:00.000Z',
      frozenId: 'F1',
      frozenGroupId: 'group-1',
      frozenNote: 'Top drawer',
      bean_roast_information: Object.assign(new BeanRoastInformation(), {
        bean_uuid: 'green',
        green_bean_weight: 300,
      }),
    });
    template.config.uuid = 'used-bag';

    const form = await open({ bean_template: template });

    expect(form.data).toEqual(
      jasmine.objectContaining({
        name: 'Guji',
        roaster: 'Nord',
        roastingDate: '2026-02-01T08:00:00.000Z',
        note: 'Fruity',
        roast: 'CITY_ROAST' as never,
        roast_custom: 'House',
        roast_range: 2,
        beanMix: 'BLEND' as never,
        aromatics: 'Berry',
        weight: 250,
        cost: 12.5,
        bean_roasting_type: 'FILTER' as never,
        decaffeinated: true,
        url: 'https://roaster.example/guji',
        ean_article_number: '4006381333931',
        co2e_kg: 1.2,
        cupping_points: '88',
        cupping,
        cupped_flavor: flavor,
        qr_code: 'QR-1',
      }),
    );
    expect(form.data.bean_information).toEqual([sort('Ethiopia')]);
    expect(form.data.bean_information).not.toBe(template.bean_information);
    const fresh = new Bean();
    expect(form.data.rating).toBe(fresh.rating);
    expect(form.data.favourite).toBeFalse();
    expect(form.data.finished).toBeFalse();
    expect(form.data.frozenDate).toBe(fresh.frozenDate);
    expect(form.data.unfrozenDate).toBe(fresh.unfrozenDate);
    expect(form.data.frozenId).toBe(fresh.frozenId);
    expect(form.data.frozenGroupId).toBe(fresh.frozenGroupId);
    expect(form.data.frozenNote).toBe(fresh.frozenNote);
    expect(form.data.bean_roast_information).toEqual(
      new BeanRoastInformation(),
    );
    expect(form.data.config.uuid).not.toBe('used-bag');
  });

  it('starts a bean roasted from a green bean today, linked to it and with its data', async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 2, 1, 19, 30));
    try {
      const greenBean = Object.assign(new GreenBean(), {
        name: 'Raw Kenya',
        cupping_points: '86',
        ean_article_number: '4001234',
        url: 'https://importer.example/kenya',
        decaffeinated: true,
        aromatics: 'Blackcurrant',
        note: 'Lot 7',
        bean_information: [sort('Kenya')],
      });
      greenBean.config.uuid = 'green';

      const form = await open({ greenBean });

      expect(form.data.bean_roast_information.bean_uuid).toBe('green');
      expect(form.data.name).toBe('Raw Kenya');
      expect(form.data.cupping_points).toBe('86');
      expect(form.data.ean_article_number).toBe('4001234');
      expect(form.data.url).toBe('https://importer.example/kenya');
      expect(form.data.decaffeinated).toBeTrue();
      expect(form.data.aromatics).toBe('Blackcurrant');
      expect(form.data.note).toBe('Lot 7');
      expect(form.data.bean_information).toEqual([sort('Kenya')]);
      expect(form.data.beanMix).toBe('SINGLE_ORIGIN' as never);
      expect(moment(form.data.roastingDate).format('YYYY-MM-DD')).toBe(
        '2026-03-01',
      );
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('turns the varieties on when a repeated bean has some and the user agrees', async () => {
    const next = new Settings();
    next.bean_manage_parameters.bean_information = false;
    settings.set(next);
    const template = Object.assign(new Bean(), {
      name: 'Guji',
      bean_information: [sort('Ethiopia')],
    });

    await open({ bean_template: template });

    expect(showConfirm).toHaveBeenCalledTimes(1);
    const change = updateSettings.calls.mostRecent().args[0] as (
      draft: ISettings,
    ) => void;
    const draft = new Settings();
    draft.bean_manage_parameters.bean_information = false;
    change(draft);
    expect(draft.bean_manage_parameters.bean_information).toBeTrue();
  });

  it('leaves the settings as they are when the user does not want the varieties', async () => {
    const next = new Settings();
    next.bean_manage_parameters.bean_information = false;
    settings.set(next);
    showConfirm.and.resolveTo('NO');

    await open({
      bean_template: Object.assign(new Bean(), {
        bean_information: [sort('Ethiopia')],
      }),
    });

    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('adds the bean, tracks it and closes as saved', async () => {
    const form = await open();
    form.data.name = 'Kenya';
    form.data.roaster = 'Nord';

    await form.addBean();

    expect(add).toHaveBeenCalledOnceWith(form.data);
    expect(steps).toEqual([
      'add Kenya',
      'log parameters',
      'dismiss saved bean-add',
      'toast TOAST_BEAN_ADDED_SUCCESSFULLY',
    ]);
    expect(trackBulkEvents).toHaveBeenCalledOnceWith([
      { category: 'BEAN', action: 'ADD_FINISH', name: 'Kenya_Nord' },
      { category: 'BEAN', action: 'ADD_ROASTER_Nord', name: 'Kenya' },
    ]);
    expect(trackBulkContentImpressions.calls.mostRecent().args[0].length).toBe(
      2,
    );
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('tracks a bean without roaster and shows no toast when asked not to', async () => {
    const form = await open({ hide_toast_message: true });
    form.data.name = 'Kenya';

    await form.addBean();

    expect(steps).toEqual([
      'add Kenya',
      'log parameters',
      'dismiss saved bean-add',
    ]);
    expect(trackBulkEvents).toHaveBeenCalledOnceWith([
      { category: 'BEAN', action: 'ADD_FINISH', name: 'Kenya_-' },
      { category: 'BEAN', action: 'ADD_ROASTER_-', name: 'Kenya' },
    ]);
    expect(trackBulkContentImpressions.calls.mostRecent().args[0]).toEqual([
      jasmine.objectContaining({ contentPiece: ' - | Kenya' }),
    ]);
  });

  it('stays open with one message when nothing was saved and nobody said so', async () => {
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
    expect(trackBulkEvents).not.toHaveBeenCalled();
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

  it('adds nothing without a name and points to the general tab', async () => {
    const form = await open();
    form.segment.set('frozen');
    report.and.callFake((_host: HTMLElement, show: () => void) => {
      show();
      return Promise.resolve();
    });

    await form.addBean();

    expect(add).not.toHaveBeenCalled();
    expect(form.segment()).toBe('general');
  });

  it('closes without asking when nothing was entered', async () => {
    const form = await open();

    await form.confirmDismiss();

    expect(steps).toEqual(['dismiss undefined bean-add']);
  });
});
