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

/** A green bean edited beside the list of a tablet, with the real form. */
describe('GreenBeansPage with the form beside the list', () => {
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
        {
          name: 'Brasil',
          weight: 2000,
          config: { uuid: 'brasil', unix_timestamp: 2 },
        },
      ],
    });
    fixture = TestBed.createComponent(GreenBeansPage);
    document.body.append(element());
    await edit('kenia');
  });

  afterEach(() => element().remove());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** "Edit" of the green bean `uuid`, on its card or beside the list. */
  async function edit(uuid: string): Promise<void> {
    const greenBean = TestBed.inject(GreenBeanStore)
      .entries()
      .find((entry) => entry.config.uuid === uuid);
    await fixture.componentInstance.act(greenBean, GREEN_BEAN_ACTION.EDIT);
    await fixture.whenStable();
  }

  const field = (key: string) =>
    element().querySelector<HTMLInputElement>(
      `#bean-form-${key} input, #bean-form-${key} textarea`,
    );
  const columns = () => [
    ...element().querySelector('app-split-view').classList,
  ];

  async function type(key: string, text: string): Promise<void> {
    field(key).value = text;
    field(key).dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  }

  async function turn(sideBySide: boolean): Promise<void> {
    split.set(sideBySide);
    await fixture.whenStable();
  }

  it('keeps the form with what was typed and its photos when the tablet is turned', async () => {
    const name = field('name');
    await type('name', 'Kenia Kiambu');

    // Upright there is room for one column: the form stays, alone.
    await turn(false);
    expect(field('name')?.value).toBe('Kenia Kiambu');
    expect(columns()).toContain('bq-split--detail');

    await turn(true);
    expect(field('name')).toBe(name);
    expect(name.value).toBe('Kenia Kiambu');
    expect(columns()).not.toContain('bq-split--detail');
    expect(harness.form.deleteAddedPhotos).not.toHaveBeenCalled();
  });

  it('asks before the page is left with changes, and shows the list once the form is closed', async () => {
    await type('name', 'Kenia Kiambu');
    await turn(false);
    harness.form.showConfirm.and.resolveTo('NO');

    expect(await fixture.componentInstance.mayLeave()).toBeFalse();
    expect(harness.form.showConfirm).toHaveBeenCalledTimes(1);

    fixture.componentInstance.formClosed();
    await fixture.whenStable();
    expect(field('name')).toBeNull();
    expect(columns()).toContain('bq-split--list');
  });

  it('shows the numbers stored for the green bean edited next, not those typed before', async () => {
    const numbers = () => [field('weight').value, field('cost').value];
    await type('weight', '500');
    await type('cost', '12');

    await edit('brasil');
    expect(field('name').value).toBe('Brasil');
    expect(numbers()).toEqual(['2000', '']);

    // Typed back to what is stored: nothing to ask about.
    await type('weight', '1900');
    await type('weight', '2000');
    await edit('kenia');
    expect(numbers()).toEqual(['1000', '']);
    expect(harness.form.showConfirm).toHaveBeenCalledTimes(1);
  });
});
