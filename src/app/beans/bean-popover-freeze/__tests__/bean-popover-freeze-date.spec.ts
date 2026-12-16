import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../../stores/beans/bean-usage.store';
import { BeanPopoverFreezeComponent } from '../bean-popover-freeze.component';

/** The dialog as the user sees it: a bean is frozen only on a chosen date. */
describe('BeanPopoverFreezeComponent freezing date', () => {
  let fixture: ComponentFixture<BeanPopoverFreezeComponent>;
  let component: BeanPopoverFreezeComponent;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [BeanPopoverFreezeComponent],
      providers: [
        provideTranslateService(),
        {
          provide: ModalController,
          useValue: {
            dismiss: () => Promise.resolve(true),
            create: () =>
              Promise.resolve({
                present: () => Promise.resolve(),
                onWillDismiss: () => Promise.resolve({}),
              }),
          },
        },
        {
          provide: UIBeanStorage,
          useValue: {
            applyChanges: () => Promise.resolve({ saved: true, added: [] }),
          },
        },
        {
          provide: UIBeanHelper,
          useValue: { generateFrozenId: () => 'frozen' },
        },
        {
          provide: BeanUsageStore,
          useValue: { usage: () => new Map([['bean', NO_USAGE]]) },
        },
        { provide: UIToast, useValue: {} },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
          },
        },
        { provide: UIFileHelper, useValue: {} },
        {
          provide: UIHelper,
          useValue: {
            toFixedIfNecessary: (value: unknown, digits: number) =>
              UIHelper.prototype.toFixedIfNecessary(value, digits),
            cloneData: <T>(data: T): T => structuredClone(data),
          },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
        // In the browser a tap on the date takes today.
        { provide: Platform, useValue: { is: () => false } },
        { provide: UILog, useValue: {} },
        {
          provide: UIAnalytics,
          useValue: { trackEvent: jasmine.createSpy('trackEvent') },
        },
      ],
    });
    fixture = TestBed.createComponent(BeanPopoverFreezeComponent);
    component = fixture.componentInstance;
    const bean = new Bean();
    bean.config.uuid = 'bean';
    bean.weight = 250;
    component.bean = bean;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function saveButton(): HTMLIonButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector(
      'ion-footer ion-button[type="submit"]',
    );
  }

  async function chooseDate(): Promise<void> {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('ion-input[pickerField]')
      .click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('cannot freeze the whole bag before a date is chosen', async () => {
    expect(saveButton().textContent.trim()).toBe('FREEZE_BEAN');
    expect(saveButton().disabled).toBeTrue();

    await chooseDate();

    expect(component.frozenDate).not.toBe('');
    expect(saveButton().disabled).toBeFalse();
  });

  it('cannot create frozen bags before a date is chosen', async () => {
    component.freezePartialBagGrams = 100;
    component.addOnePartialBag();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(saveButton().textContent.trim()).toBe('CREATE_FROZEN_BEANS');
    expect(saveButton().disabled).toBeTrue();

    await chooseDate();

    expect(saveButton().disabled).toBeFalse();
  });

  it('renders the bean it took the bags from without a changed-after-checked error', async () => {
    component.freezePartialBagGrams = 100;
    component.addOnePartialBag();
    component.addOnePartialBag();
    await chooseDate();
    // The Ionic inputs answer the render with late events that ask for one
    // more; they must be done, or that render hides the missing request.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await fixture.whenStable();

    await component.save();

    // Any later render, e.g. of the closing animation, checks the dialog
    // again: the bean it changed must have asked for that render.
    expect(() => TestBed.inject(ApplicationRef).tick()).not.toThrow();
    expect(component.bean.weight).toBe(50);
  });
});
