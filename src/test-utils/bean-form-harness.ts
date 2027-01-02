import {
  EnvironmentProviders,
  Provider,
  provideZonelessChangeDetection,
  signal,
  Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  AlertController,
  ModalController,
  ModalOptions,
  Platform,
} from '@ionic/angular';

import { EMPTY } from 'rxjs';

import { Settings } from '../classes/settings/settings';
import { ISettings } from '../interfaces/settings/iSettings';
import { ScaleSwitch } from '../services/scale-switch.service';
import { UIAlert } from '../services/uiAlert';
import { UIAnalytics } from '../services/uiAnalytics';
import { UIFileHelper } from '../services/uiFileHelper';
import { UIImage } from '../services/uiImage';
import { UIToast } from '../services/uiToast';
import { SettingsStore } from '../stores/settings/settings.store';
import { AskedQuestions } from './asked-questions';

/**
 * The services around the bean page, as spies. Toasts, closing and photo
 * deletion are logged in `steps` in the order they happen. The commands are
 * the real ones on a `MemoryDatabase`.
 */
export class BeanFormHarness {
  public readonly steps: string[] = [];

  public readonly settings = signal<ISettings>(new Settings());
  public readonly updateSettings = jasmine
    .createSpy('update')
    .and.resolveTo(true);
  public readonly showMessage = jasmine
    .createSpy('showMessage')
    .and.resolveTo();
  /** The question before a form with changes closes; answered with "Discard". */
  public readonly asked = Object.assign(new AskedQuestions(), {
    atOnce: 'discard',
  });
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
  public readonly photoAdded = jasmine.createSpy('photoAdded');
  public readonly deleteAddedPhotos = jasmine
    .createSpy('deleteAddedPhotos')
    .and.resolveTo();

  /** Renders the forms without template: the tabs have their own specs. */
  public withoutTemplate(...forms: Type<unknown>[]): void {
    for (const form of forms) {
      TestBed.overrideComponent(form, { set: { template: '', imports: [] } });
    }
  }

  public providers(): (Provider | EnvironmentProviders)[] {
    return [
      provideZonelessChangeDetection(),
      {
        provide: SettingsStore,
        useValue: { settings: this.settings, update: this.updateSettings },
      },
      {
        provide: UIAlert,
        useValue: {
          showMessage: this.showMessage,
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
        provide: UIImage,
        useValue: {
          deleteAddedPhotos: this.deleteAddedPhotos,
          photoAdded: this.photoAdded,
          pickPhotos: () => Promise.resolve([]),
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
          create: (options: ModalOptions) => this.asked.create(options),
          dismiss: (_data: unknown, role: string, id: string) => {
            log(`dismiss ${role} ${id}`);
            return Promise.resolve(true);
          },
        },
      },
    ];
  }
}
