import { EnvironmentProviders, Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BeanFormComponent } from '../app/beans/bean-form/bean-form.component';
import { OriginSuggestions } from '../app/beans/bean-form/origin-suggestions';
import { RoastOpener } from '../app/roasting-section/roast/roast-opener';
import en from '../assets/i18n/en.json';
import { Announcer } from '../services/a11y/announcer.service';
import { TabletLayoutService } from '../services/tabletLayout/tablet-layout.service';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIGreenBeanStorage } from '../services/uiGreenBeanStorage';
import { UIRoastingMachineStorage } from '../services/uiRoastingMachineStorage';
import { UIToast } from '../services/uiToast';
import { BeanFormHarness } from './bean-form-harness';
import { MemoryDatabase } from './memory-database';

/**
 * The bean page rendered with its template on a memory database: the real
 * stores and commands, the services around it as spies.
 */
export class BeanPageHarness {
  public readonly db = new MemoryDatabase();
  public readonly form = new BeanFormHarness();
  public readonly announce = jasmine.createSpy('announce');
  public readonly create = jasmine
    .createSpy('create')
    .and.callFake((options: ModalOptions) => this.form.asked.create(options));
  public readonly roastEdit = jasmine.createSpy('edit').and.resolveTo(false);
  public readonly undo = jasmine
    .createSpy('showUndoToast')
    .and.resolveTo(false);

  /** The modal around the page; none beside a list. To be set before it opens. */
  public hostModal: HTMLIonModalElement | null = null;

  public async setUp(values: Record<string, unknown[]>): Promise<void> {
    TestBed.configureTestingModule({ providers: this.providers() });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    for (const [key, entries] of Object.entries(values)) {
      this.db.values.set(key, entries);
    }
    await TestBed.inject(UIBeanStorage).initializeStorage();
    await TestBed.inject(UIGreenBeanStorage).initializeStorage();
    await TestBed.inject(UIRoastingMachineStorage).initializeStorage();
  }

  /** What the page stands on, for a test that sets it up with parts of its own. */
  public providers(): (Provider | EnvironmentProviders)[] {
    return [
      ...this.db.providers(),
      ...this.form.providers(),
      provideTranslateService(),
      {
        provide: Announcer,
        useValue: {
          announce: this.announce,
          startProgress: () => ({
            update: () => undefined,
            end: () => undefined,
          }),
        },
      },
      { provide: TabletLayoutService, useValue: { tablet: () => false } },
      { provide: IonModalToken, useFactory: () => this.hostModal },
      { provide: RoastOpener, useValue: { edit: this.roastEdit } },
      // Provided by the page; here also for its parts on their own.
      OriginSuggestions,
      {
        provide: ModalController,
        useValue: {
          create: this.create,
          dismiss: () => Promise.resolve(true),
        },
      },
      {
        provide: UIToast,
        useValue: {
          showInfoToast: () => Promise.resolve(),
          showUndoToast: this.undo,
          announceUndone: () => undefined,
        },
      },
    ];
  }

  /** The page with `inputs`, rendered and entered as Ionic does. */
  public async open(inputs: Record<string, unknown>): Promise<{
    page: BeanFormComponent;
    element: HTMLElement;
    render: () => Promise<void>;
  }> {
    const fixture = TestBed.createComponent(BeanFormComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    document.body.append(fixture.nativeElement as HTMLElement);
    const render = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await render();
    await fixture.componentInstance.ionViewWillEnter();
    await render();
    return {
      page: fixture.componentInstance,
      element: fixture.nativeElement as HTMLElement,
      render,
    };
  }

  /** Opens everything the page folds: "More fields", freezing, details, origins, roast. */
  public static async unfold(
    element: HTMLElement,
    render: () => Promise<void>,
  ): Promise<void> {
    for (let round = 0; round < 6; round++) {
      const closed = [
        ...element.querySelectorAll<HTMLButtonElement>(
          'button[aria-expanded="false"]',
        ),
      ].filter((button) => !button.closest('[role="combobox"]'));
      if (closed.length === 0) {
        return;
      }
      closed.forEach((button) => button.click());
      await render();
    }
  }
}
