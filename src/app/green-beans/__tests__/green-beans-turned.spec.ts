import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NavController, Platform } from '@ionic/angular';

import { EMPTY } from 'rxjs';

import { GREEN_BEAN_ACTION } from '../../../enums/green-beans/greenBeanAction';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIGreenBeanHelper } from '../../../services/uiGreenBeanHelper';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { BeanPageHarness } from '../../../test-utils/bean-page-harness';
import { GreenBeanMenu } from '../green-bean-menu';
import { GreenBeansPage } from '../green-beans.page';

/** A tablet turned while a green bean is edited beside the list, with the real form. */
describe('GreenBeansPage on a tablet that is turned', () => {
  const split = signal(true);
  let harness: BeanPageHarness;
  let fixture: ComponentFixture<GreenBeansPage>;

  beforeEach(async () => {
    split.set(true);
    TestBed.overrideProvider(TabletLayoutService, {
      useValue: { tablet: signal(true), split },
    });
    TestBed.overrideProvider(Platform, {
      useValue: {
        is: () => false,
        pause: EMPTY,
        resume: EMPTY,
        backButton: {
          subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
        },
      },
    });
    TestBed.overrideProvider(GreenBeanMenu, {
      useValue: { hidden: signal(new Set<string>()) },
    });
    TestBed.overrideProvider(UIGreenBeanHelper, { useValue: {} });
    TestBed.overrideProvider(SettingsCommands, { useValue: {} });
    TestBed.overrideProvider(NavController, { useValue: {} });
    harness = new BeanPageHarness();
    await harness.setUp({
      GREEN_BEANS: [
        {
          name: 'Kenia',
          weight: 1000,
          config: { uuid: 'kenia', unix_timestamp: 1 },
        },
      ],
    });
    fixture = TestBed.createComponent(GreenBeansPage);
    document.body.append(element());
    const [kenia] = TestBed.inject(GreenBeanStore).entries();
    await fixture.componentInstance.act(kenia, GREEN_BEAN_ACTION.EDIT);
    await fixture.whenStable();
  });

  afterEach(() => element().remove());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  const nameField = () =>
    element().querySelector<HTMLInputElement>(
      '#bean-form-name input, #bean-form-name textarea',
    );
  const columns = () => [
    ...element().querySelector('app-split-view').classList,
  ];

  async function type(name: string): Promise<void> {
    nameField().value = name;
    nameField().dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  }

  async function turn(sideBySide: boolean): Promise<void> {
    split.set(sideBySide);
    await fixture.whenStable();
  }

  it('keeps the form with what was typed and its photos', async () => {
    const field = nameField();
    await type('Kenia Kiambu');

    // Upright there is room for one column: the form stays, alone.
    await turn(false);
    expect(nameField()?.value).toBe('Kenia Kiambu');
    expect(columns()).toContain('bq-split--detail');

    await turn(true);
    expect(nameField()).toBe(field);
    expect(field.value).toBe('Kenia Kiambu');
    expect(columns()).not.toContain('bq-split--detail');
    expect(harness.form.deleteAddedPhotos).not.toHaveBeenCalled();
  });

  it('asks before the page is left with changes, and shows the list once the form is closed', async () => {
    await type('Kenia Kiambu');
    await turn(false);
    harness.form.showConfirm.and.resolveTo('NO');

    expect(await fixture.componentInstance.mayLeave()).toBeFalse();
    expect(harness.form.showConfirm).toHaveBeenCalledTimes(1);

    fixture.componentInstance.formClosed();
    await fixture.whenStable();
    expect(nameField()).toBeNull();
    expect(columns()).toContain('bq-split--list');
  });
});
