import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BeanManageParameter } from '../../../../classes/parameter/beanManageParameter';
import { Settings } from '../../../../classes/settings/settings';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIToast } from '../../../../services/uiToast';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { PackGroupCommands } from '../../../../stores/beans/pack-group-commands';
import { GreenBeanCommands } from '../../../../stores/green-beans/green-bean-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanFormSaving } from '../bean-form-saving';

describe('BeanFormSaving', () => {
  let saving: BeanFormSaving;
  let toasts: string[];
  let analytics: jasmine.SpyObj<UIAnalytics>;
  let beans: jasmine.SpyObj<BeanCommands>;
  let greenBeans: jasmine.SpyObj<GreenBeanCommands>;

  beforeEach(() => {
    toasts = [];
    analytics = jasmine.createSpyObj<UIAnalytics>('UIAnalytics', [
      'trackEvent',
      'trackBulkEvents',
      'trackBulkContentImpressions',
    ]);
    beans = jasmine.createSpyObj<BeanCommands>('BeanCommands', [
      'add',
      'saveEdit',
    ]);
    greenBeans = jasmine.createSpyObj<GreenBeanCommands>('GreenBeanCommands', [
      'add',
      'edit',
    ]);
    const settings = new Settings();
    settings.bean_manage_parameters = Object.assign(new BeanManageParameter(), {
      ...Object.fromEntries(
        Object.keys(new BeanManageParameter()).map((key) => [key, false]),
      ),
      name: true,
      cost: true,
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: UIAnalytics, useValue: analytics },
        {
          provide: UIToast,
          useValue: {
            showInfoToast: (key: string) => {
              toasts.push(key);
              return Promise.resolve();
            },
          },
        },
        {
          provide: UIFileHelper,
          useValue: {
            duplicateInternalFile: (path: string) =>
              path === 'gone.jpg'
                ? Promise.reject(new Error('gone'))
                : Promise.resolve(`copy-${path}`),
          },
        },
        { provide: BeanCommands, useValue: beans },
        { provide: PackGroupCommands, useValue: {} },
        { provide: GreenBeanCommands, useValue: greenBeans },
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
      ],
    });
    saving = TestBed.runInInjectionContext(() => new BeanFormSaving());
  });

  it('copies the photos of a template and leaves out one that cannot be copied', async () => {
    expect(await saving.copyPhotos(['a.jpg', 'gone.jpg', 'b.jpg'])).toEqual([
      'copy-a.jpg',
      'copy-b.jpg',
    ]);
  });

  it('adds a new entry whole and writes only the changed fields of a stored one', async () => {
    beans.add.and.resolveTo(true);
    beans.saveEdit.and.resolveTo(true);
    greenBeans.add.and.resolveTo(true);
    greenBeans.edit.and.resolveTo(true);
    const stored = { config: { uuid: 'u', unix_timestamp: 1 } };

    await saving.write(false, { name: 'A' }, { roaster: 'R' });
    await saving.write(false, stored, { roaster: 'R' });
    await saving.write(true, { name: 'G' }, { note: 'n' });
    await saving.write(true, stored, { note: 'n' });

    expect(beans.add.calls.allArgs()).toEqual([
      [jasmine.objectContaining({ name: 'A', roaster: 'R' })],
    ]);
    expect(beans.saveEdit.calls.allArgs()).toEqual([['u', { roaster: 'R' }]]);
    expect(greenBeans.add.calls.allArgs()).toEqual([
      [jasmine.objectContaining({ name: 'G', note: 'n' })],
    ]);
    expect(greenBeans.edit.calls.allArgs()).toEqual([['u', { note: 'n' }]]);
  });

  it('says a new bean was added and counts it with its roaster and the fields in use', () => {
    saving.report(false, false, { name: 'Kiambu', roaster: 'Nord' }, false);

    expect(toasts).toEqual(['TOAST_BEAN_ADDED_SUCCESSFULLY']);
    expect(analytics.trackBulkEvents.calls.allArgs()).toEqual([
      [
        [
          { category: 'BEAN', action: 'ADD_FINISH', name: 'Kiambu_Nord' },
          { category: 'BEAN', action: 'ADD_ROASTER_Nord', name: 'Kiambu' },
          { category: 'BEAN', action: 'BEAN_PARAMETER_USED', name: 'name' },
          { category: 'BEAN', action: 'BEAN_PARAMETER_USED', name: 'cost' },
        ],
      ],
    ]);
    expect(analytics.trackBulkContentImpressions.calls.count()).toBe(1);
  });

  it('counts a bean without roaster with a dash, and says nothing where the opener says it', () => {
    saving.report(false, false, { name: 'Kiambu', roaster: '' }, true);

    expect(toasts).toEqual([]);
    expect(analytics.trackBulkEvents.calls.mostRecent().args[0][0]).toEqual({
      category: 'BEAN',
      action: 'ADD_FINISH',
      name: 'Kiambu_-',
    });
  });

  it('says an edited bean and a green bean were saved', () => {
    saving.report(false, true, { name: 'Kiambu', roaster: 'Nord' }, false);
    saving.report(true, false, { name: 'Raw' }, false);
    saving.report(true, true, { name: 'Raw' }, false);

    expect(toasts).toEqual([
      'TOAST_BEAN_EDITED_SUCCESSFULLY',
      'TOAST_GREEN_BEAN_ADDED_SUCCESSFULLY',
      'TOAST_GREEN_BEAN_EDITED_SUCCESSFULLY',
    ]);
    expect(analytics.trackEvent.calls.allArgs()).toContain([
      'BEAN',
      'EDIT_ROASTER_Nord',
      'Kiambu',
    ]);
  });

  it('counts the opening of the page', () => {
    saving.trackOpen(false, false);
    saving.trackOpen(true, true);

    expect(analytics.trackEvent.calls.allArgs().length).toBe(2);
  });
});
