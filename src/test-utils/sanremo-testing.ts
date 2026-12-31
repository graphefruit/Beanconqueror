import {
  Provider,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../assets/i18n/en.json';
import { Announcer } from '../services/a11y/announcer.service';
import { TabletLayoutService } from '../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../services/uiAlert';
import { UILog } from '../services/uiLog';
import { UIToast } from '../services/uiToast';
import { sanremoTestProfile } from '../stores/sanremo/__tests__/sanremo-test-profiles';
import { newOwnProfile } from '../stores/sanremo/own-profile-rules';
import { sanremoLibrary } from '../stores/sanremo/profile-library';
import { SANREMO_LIBRARY_ROWS } from '../stores/sanremo/profile-library-data';
import { SanremoRecipe } from '../stores/sanremo/profile-share';
import { SanremoLibraryStore } from '../stores/sanremo/sanremo-library.store';
import { SanremoMachines } from '../stores/sanremo/sanremo-machines.service';
import { SanremoProfileCommands } from '../stores/sanremo/sanremo-profile-commands';
import { SanremoProfileStorage } from '../stores/sanremo/sanremo-profile-storage';
import { SanremoProfileStore } from '../stores/sanremo/sanremo-profile.store';
import { SanremoSlotRecord } from '../stores/sanremo/slot-journal-rules';

export const RECIPE: SanremoRecipe = {
  name: 'Blooming 18 g',
  author: '',
  notes: '',
  doseGrams: 18,
  brewTempC: null,
  profile: sanremoTestProfile(),
};

export const LIBRARY = sanremoLibrary(SANREMO_LIBRARY_ROWS);

export function ownEntry(uuid: string, recipe: SanremoRecipe = RECIPE) {
  return { ...newOwnProfile(recipe, []), config: { uuid, unix_timestamp: 1 } };
}

export function slotEntry(
  values: Partial<SanremoSlotRecord>,
): SanremoSlotRecord {
  return {
    config: { uuid: `slot-${values.slot ?? 0}`, unix_timestamp: 1 },
    kind: 'slot',
    machine: 'you',
    slot: 0,
    state: 'sent',
    profile: 'own',
    name: 'Blooming 18 g',
    data: 'x',
    at: new Date(2026, 11, 3).getTime(),
    ...values,
  };
}

export interface SheetResult {
  readonly data?: unknown;
  readonly role?: string;
}

/** A ModalController whose sheets close at once with the results given, in turn. */
export class FakeModals {
  public readonly created: Record<string, unknown>[] = [];
  public readonly results: SheetResult[] = [];
  public readonly create = jasmine
    .createSpy('create')
    .and.callFake((options: Record<string, unknown>) => {
      this.created.push(options);
      const result = this.results.shift() ?? { role: 'cancel' };
      return Promise.resolve({
        present: () => Promise.resolve(),
        querySelector: () => null,
        onWillDismiss: () => Promise.resolve(result),
        onDidDismiss: () => Promise.resolve(result),
        dismiss: () => Promise.resolve(true),
      });
    });

  /** The props of the last sheet opened with this component. */
  public propsOf(component: unknown): Record<string, unknown> | undefined {
    return this.created
      .filter((options) => options.component === component)
      .map((options) => options.componentProps as Record<string, unknown>)
      .at(-1);
  }
}

export class FakeStore {
  public readonly profiles = signal<ReturnType<typeof ownEntry>[]>([]);
  public readonly slots = signal<SanremoSlotRecord[]>([]);
}

export class FakeCommands {
  public readonly addRecipe = jasmine
    .createSpy('addRecipe')
    .and.resolveTo('new');
  public readonly copyShipped = jasmine
    .createSpy('copyShipped')
    .and.resolveTo('copy');
  public readonly duplicate = jasmine
    .createSpy('duplicate')
    .and.resolveTo('dup');
  public readonly saveRecipe = jasmine
    .createSpy('saveRecipe')
    .and.resolveTo(true);
  public readonly remove = jasmine.createSpy('remove');
  public readonly restore = jasmine.createSpy('restore').and.resolveTo(true);
  public readonly recordSlot = jasmine
    .createSpy('recordSlot')
    .and.resolveTo(true);
}

export interface SanremoTestBed {
  readonly modals: FakeModals;
  readonly store: FakeStore;
  readonly commands: FakeCommands;
  readonly nav: {
    readonly back: jasmine.Spy;
    readonly navigateForward: jasmine.Spy;
    readonly navigateBack: jasmine.Spy;
  };
  readonly toast: {
    readonly showInfoToast: jasmine.Spy;
    readonly showNoteToast: jasmine.Spy;
    readonly showErrorToast: jasmine.Spy;
    readonly showUndoToast: jasmine.Spy;
  };
  readonly detected: ReturnType<typeof signal<boolean>>;
  readonly upload: jasmine.Spy;
}

/** Says nothing; a spec spies on it to see what would be said. */
const ALERT: Provider = {
  provide: UIAlert,
  useValue: { showMessage: () => Promise.resolve() },
};

function toastSpies() {
  return jasmine.createSpyObj<UIToast>('UIToast', {
    showInfoToast: Promise.resolve(),
    showNoteToast: Promise.resolve(),
    showErrorToast: Promise.resolve(),
    showUndoToast: Promise.resolve(false),
  });
}

/** The screens with fakes for storage, machine, navigation and sheets; texts in English. */
export function setUpSanremo(extra: Provider[] = []): SanremoTestBed {
  const modals = new FakeModals();
  const store = new FakeStore();
  const commands = new FakeCommands();
  const nav = {
    back: jasmine.createSpy('back'),
    navigateForward: jasmine.createSpy('navigateForward'),
    navigateBack: jasmine.createSpy('navigateBack'),
  };
  const toast = toastSpies();
  const detected = signal(true);
  const upload = jasmine.createSpy('upload').and.resolveTo();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      provideZonelessChangeDetection(),
      { provide: ModalController, useValue: modals },
      { provide: NavController, useValue: nav },
      { provide: UIToast, useValue: toast },
      ALERT,
      { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
      { provide: Announcer, useValue: { announce: () => undefined } },
      {
        provide: UILog,
        useValue: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
      },
      { provide: SanremoProfileStore, useValue: store },
      { provide: SanremoProfileCommands, useValue: commands },
      {
        provide: SanremoProfileStorage,
        useValue: { readOnce: () => Promise.resolve() },
      },
      {
        provide: SanremoLibraryStore,
        useValue: {
          profiles: signal(LIBRARY),
          builtins: signal(LIBRARY.filter((p) => p.group === 'builtin')),
          builtinNames: signal(
            LIBRARY.filter((p) => p.group === 'builtin').map((p) => p.name),
          ),
          find: (id: string) => LIBRARY.find((p) => p.id === id),
        },
      },
      {
        provide: SanremoMachines,
        useValue: {
          use: () => ({ detected: detected.asReadonly(), upload }),
        },
      },
      ...extra,
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', en);
  translate.use('en');
  return { modals, store, commands, nav, toast, detected, upload };
}

/** The text of the element with its white space folded. */
export function textOf(element: Element | null): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** The sheets close the ion-modal they sit in: one that records how. */
export const dismissed = jasmine.createSpy('dismiss');

/** Puts the element into an ion-modal that records how it was closed. */
export function inModal(element: HTMLElement): void {
  const modal = document.createElement('ion-modal') as HTMLElement & {
    dismiss: (data?: unknown, role?: string) => Promise<boolean>;
    canDismiss: boolean;
  };
  modal.dismiss = (data, role) => {
    dismissed(data, role);
    return Promise.resolve(true);
  };
  modal.canDismiss = true;
  document.body.appendChild(modal);
  modal.appendChild(element);
}
