import { Type } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { NavController } from '@ionic/angular';

import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { ReorderButtonsComponent } from '../../../components/reorder-buttons/reorder-buttons.component';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import {
  SectionHarness,
  until,
} from '../../../test-utils/settings-section-harness';
import { DefaultParameterComponent } from '../default-parameter/default-parameter.component';
import { ListViewParameterComponent } from '../list-view-parameter/list-view-parameter.component';
import { ManageParameterComponent } from '../manage-parameter/manage-parameter.component';
import { RepeatParameterComponent } from '../repeat-parameter/repeat-parameter.component';
import { SortParameterComponent } from '../sort-parameter/sort-parameter.component';

describe('brew parameter pages', () => {
  let backupBeforeFirstFlatBrewOrder: jasmine.Spy;

  beforeEach(() => {
    backupBeforeFirstFlatBrewOrder = jasmine
      .createSpy('backupBeforeFirstFlatBrewOrder')
      .and.resolveTo(true);
  });

  function harnessOf<T>(page: Type<T>): SectionHarness<T> {
    const harness = new SectionHarness<T>(page, [
      provideRouter([]),
      { provide: NavController, useValue: {} },
      { provide: BackupCommands, useValue: { backupBeforeFirstFlatBrewOrder } },
    ]);
    harness.configure();
    return harness;
  }

  function checkboxOf(
    harness: SectionHarness<unknown>,
    label: string,
  ): HTMLElement {
    return harness
      .checkboxes()
      .find((each) =>
        each
          .querySelector('.ion-label')
          ?.textContent.includes(harness.t(label)),
      );
  }

  it('show the parameters of the form, with the needed ones fixed', async () => {
    const harness = harnessOf(ManageParameterComponent);
    await harness.render();

    expect(harness.checkboxes().length).toBe(26);
    const fixed = [...harness.element.querySelectorAll('ion-item')]
      .filter((item) => item.disabled)
      .map((item) => item.querySelector('.ion-label').textContent.trim());
    expect(fixed).toEqual(
      [
        'BREW_DATA_BEAN_TYPE',
        'BREW_DATA_MILL',
        'BREW_DATA_PREPARATION_METHOD',
      ].map((key) => harness.t(key)),
    );
    // One list without sections.
    expect(
      harness.element.querySelectorAll('ion-content [role="heading"]').length,
    ).toBe(0);
    expect(harness.element.querySelectorAll('ion-card').length).toBe(1);
  });

  it('store a switched parameter of the form at once, and only that one', async () => {
    const harness = harnessOf(ManageParameterComponent);
    await harness.render();

    await harness.tap(checkboxOf(harness, 'BREW_DATA_MILL_TIMER'));

    expect(harness.stored().manage_parameters.mill_timer).toBeTrue();
    expect(harness.stored().manage_parameters.grind_size).toBeTrue();
    expect(harness.stored().visible_list_view_parameters.mill_timer).toBe(
      harness.initial.visible_list_view_parameters.mill_timer,
    );
  });

  it('report a switch that could not be stored and show the stored value again', async () => {
    const harness = harnessOf(ManageParameterComponent);
    await harness.render();
    harness.db.failingWrites.add('SETTINGS');
    const shown = StorageClass.getMessagesShown();
    const timer = checkboxOf(harness, 'BREW_DATA_MILL_TIMER');

    await harness.tap(timer);
    await until(() => StorageClass.getMessagesShown() > shown);
    await harness.settle();

    expect(StorageClass.getMessagesShown()).toBe(shown + 1);
    expect(timer.getAttribute('aria-checked')).toBe('false');
    expect(harness.stored().manage_parameters.mill_timer).toBeFalse();
  });

  it('show the default parameters once presetting is switched on', async () => {
    const harness = harnessOf(DefaultParameterComponent);
    await harness.render();
    const cards = () =>
      [...harness.element.querySelectorAll('ion-card')].filter(
        (card) => !card.hidden,
      ).length;
    expect(cards()).toBe(1);

    await harness.tap(checkboxOf(harness, 'PAGE_SETTINGS_PRESET_LAST_BREW'));
    expect(
      (harness.stored() as unknown as Settings).manage_parameters
        .set_last_coffee_brew,
    ).toBeTrue();
    expect(cards()).toBe(2);

    await harness.tap(checkboxOf(harness, 'BREW_DATA_GRIND_SIZE'));
    expect(harness.stored().default_last_coffee_parameters.grind_size).toBe(
      !harness.initial.default_last_coffee_parameters.grind_size,
    );
  });

  it('store the repeat parameters, without the switch of a method', async () => {
    const harness = harnessOf(RepeatParameterComponent);
    await harness.render();
    expect(
      checkboxOf(harness, 'CUSTOM_REPEAT_PARAMETERS_DESCRIPTION'),
    ).toBeUndefined();

    await harness.tap(checkboxOf(harness, 'BREW_DATA_GRIND_SIZE'));

    expect(harness.stored().repeat_coffee_parameters.grind_size).toBe(
      !harness.initial.repeat_coffee_parameters.grind_size,
    );
  });

  it('store the parameters of the list', async () => {
    const harness = harnessOf(ListViewParameterComponent);
    await harness.render();

    await harness.tap(checkboxOf(harness, 'BREW_DATA_MILL_SPEED'));

    expect(harness.stored().visible_list_view_parameters.mill_speed).toBe(
      !harness.initial.visible_list_view_parameters.mill_speed,
    );
  });

  describe('sort', () => {
    const labels = (harness: SectionHarness<unknown>) =>
      [...harness.element.querySelectorAll('ion-card ion-label')].map((label) =>
        label.textContent.trim(),
      );

    async function render(): Promise<SectionHarness<SortParameterComponent>> {
      const harness = harnessOf(SortParameterComponent);
      await harness.render();
      return harness;
    }

    it('lists all fields as one list in the order of the form', async () => {
      const harness = await render();

      expect(harness.element.querySelectorAll('ion-reorder-group').length).toBe(
        1,
      );
      expect(labels(harness).length).toBe(26);
      expect(labels(harness).slice(13, 17)).toEqual(
        [
          'BREW_DATA_TEMPERATURE_TIME',
          'BREW_DATA_TIME',
          'BREW_DATA_COFFEE_BLOOMING_TIME',
          'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
        ].map((key) => harness.t(key)),
      );
    });

    it('stores a field moved with its buttons as one list and in the parts, after a backup', async () => {
      const harness = await render();
      const buttons = harness.fixture.debugElement.queryAll(
        By.directive(ReorderButtonsComponent),
      );

      // The temperature time, moved to the top of all fields.
      buttons[13].triggerEventHandler('moved', { from: 13, to: 0 });
      await until(() => harness.stored().brew_order.fields !== undefined);
      await harness.settle();

      expect(backupBeforeFirstFlatBrewOrder).toHaveBeenCalledTimes(1);
      expect(harness.stored().brew_order.fields[0]).toBe(
        'brew_temperature_time',
      );
      expect(harness.stored().brew_order.while).toEqual({
        brew_temperature_time: 1,
        brew_time: 2,
        coffee_blooming_time: 3,
        coffee_first_drip_time: 4,
      });
      expect(labels(harness)[0]).toBe(harness.t('BREW_DATA_TEMPERATURE_TIME'));
    });

    it('stores a field dragged to its place', async () => {
      const harness = await render();
      const complete = jasmine.createSpy('complete');

      harness.fixture.debugElement
        .query(By.css('ion-reorder-group'))
        .triggerEventHandler('ionReorderEnd', {
          detail: { from: 18, to: 17, complete },
        });
      await until(() => harness.stored().brew_order.fields !== undefined);

      expect(complete).toHaveBeenCalledOnceWith();
      expect(harness.stored().brew_order.after.coffee_concentration).toBe(1);
      expect(harness.stored().brew_order.after.coffee_type).toBe(2);
    });

    it('reports an order that could not be stored and shows the stored one again', async () => {
      const harness = await render();
      harness.db.failingWrites.add('SETTINGS');
      const shown = StorageClass.getMessagesShown();
      const before = labels(harness);

      harness.fixture.debugElement
        .queryAll(By.directive(ReorderButtonsComponent))[17]
        .triggerEventHandler('moved', { from: 17, to: 18 });
      await until(() => StorageClass.getMessagesShown() > shown);
      await harness.settle();

      expect(labels(harness)).toEqual(before);
      expect(harness.stored().brew_order).toEqual(harness.initial.brew_order);
    });
  });
});
