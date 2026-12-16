import {
  EnvironmentProviders,
  Provider,
  provideZonelessChangeDetection,
  signal,
  Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { EMPTY } from 'rxjs';

import { Settings } from '../classes/settings/settings';
import { StorageClass } from '../classes/storageClass';
import { ISettings } from '../interfaces/settings/iSettings';
import { RequiredFields } from '../services/a11y/required-fields.service';
import { ScaleSwitch } from '../services/scale-switch.service';
import { UIAlert } from '../services/uiAlert';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIBeanHelper } from '../services/uiBeanHelper';
import { UIFileHelper } from '../services/uiFileHelper';
import { UIHelper } from '../services/uiHelper';
import { UIImage } from '../services/uiImage';
import { UIToast } from '../services/uiToast';
import { SettingsStore } from '../stores/settings/settings.store';

/**
 * The services around the bean and green bean add and edit forms, as spies.
 * Toasts, closing, photo deletion and commands are logged in `steps` in the
 * order they happen. The commands themselves are the spec's: a spy from
 * `command()` or the real ones on a `MemoryDatabase`.
 */
export class BeanFormHarness {
  public readonly steps: string[] = [];
  /** What a command from `command()` resolves. */
  public saved = true;
  /** Messages the collection shows when a command from `command()` runs. */
  public reported = 0;
  private shown = 0;
  private counting = false;

  public readonly settings = signal<ISettings>(new Settings());
  public readonly updateSettings = jasmine
    .createSpy('update')
    .and.resolveTo(true);
  public readonly showMessage = jasmine
    .createSpy('showMessage')
    .and.resolveTo();
  public readonly showConfirm = jasmine
    .createSpy('showConfirm')
    .and.resolveTo('YES');
  public readonly report = jasmine.createSpy('report').and.resolveTo();
  /** The answer to a question with own buttons, e.g. "Remove 1 origin?". */
  public readonly ask = jasmine
    .createSpy('showConfirmWithYesNoTranslation')
    .and.resolveTo('YES');
  public readonly duplicate = jasmine
    .createSpy('duplicateInternalFile')
    .and.callFake((path: string) => Promise.resolve(`copy-${path}`));
  public readonly trackEvent = jasmine.createSpy('trackEvent');
  public readonly trackBulkEvents = jasmine.createSpy('trackBulkEvents');
  public readonly trackBulkContentImpressions = jasmine.createSpy(
    'trackBulkContentImpressions',
  );
  public readonly deleteAddedPhotos = jasmine
    .createSpy('deleteAddedPhotos')
    .and.resolveTo();

  /** Renders the forms without template: the tabs have their own specs. */
  public withoutTemplate(...forms: Type<unknown>[]): void {
    for (const form of forms) {
      TestBed.overrideComponent(form, { set: { template: '', imports: [] } });
    }
  }

  /**
   * A command that logs `<name> <name of the bean>` and resolves `saved`;
   * the storage counts `reported` messages for it.
   */
  public command(name: string): jasmine.Spy {
    if (!this.counting) {
      this.counting = true;
      spyOn(StorageClass, 'getMessagesShown').and.callFake(() => this.shown);
    }
    return jasmine.createSpy(name).and.callFake((bean: { name: string }) => {
      this.steps.push(`${name} ${bean.name}`);
      this.shown += this.reported;
      return Promise.resolve(this.saved);
    });
  }

  public providers(): (Provider | EnvironmentProviders)[] {
    return [
      provideZonelessChangeDetection(),
      {
        provide: SettingsStore,
        useValue: { settings: this.settings, update: this.updateSettings },
      },
      { provide: RequiredFields, useValue: { report: this.report } },
      {
        provide: UIAlert,
        useValue: {
          showMessage: this.showMessage,
          showConfirm: this.showConfirm,
          showConfirmWithYesNoTranslation: this.ask,
        },
      },
      {
        provide: UIAnalytics,
        useValue: {
          trackEvent: this.trackEvent,
          trackBulkEvents: this.trackBulkEvents,
          trackBulkContentImpressions: this.trackBulkContentImpressions,
        },
      },
      {
        provide: UIHelper,
        useValue: { cloneData: (v: unknown) => StorageClass.cloneData(v) },
      },
      {
        provide: UIFileHelper,
        useValue: { duplicateInternalFile: this.duplicate },
      },
      {
        provide: Platform,
        useValue: { is: () => false, pause: EMPTY, resume: EMPTY },
      },
      { provide: ScaleSwitch, useValue: { forBeans: () => undefined } },
      { provide: AlertController, useValue: {} },
      ...this.loggedProviders(),
    ];
  }

  /** The services whose calls are logged in `steps`. */
  private loggedProviders(): Provider[] {
    const log = (step: string) => this.steps.push(step);
    return [
      {
        provide: UIBeanHelper,
        useValue: { logUsedBeanParameters: () => log('log parameters') },
      },
      {
        provide: UIImage,
        useValue: {
          deleteAddedPhotos: this.deleteAddedPhotos,
          deleteRemovedPhotos: () => {
            log('delete removed photos');
            return Promise.resolve();
          },
        },
      },
      {
        provide: UIToast,
        useValue: { showInfoToast: (key: string) => log(`toast ${key}`) },
      },
      {
        provide: ModalController,
        useValue: {
          dismiss: (_data: unknown, role: string, id: string) => {
            log(`dismiss ${role} ${id}`);
            return Promise.resolve(true);
          },
        },
      },
    ];
  }
}
