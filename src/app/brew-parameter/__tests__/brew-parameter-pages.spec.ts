import { Type } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { NavController } from '@ionic/angular';

import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { ReorderButtonsComponent } from '../../../components/reorder-buttons/reorder-buttons.component';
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
  function harnessOf<T>(page: Type<T>): SectionHarness<T> {
    const harness = new SectionHarness<T>(page, [
      provideRouter([]),
      { provide: NavController, useValue: {} },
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
    expect(
      [...harness.element.querySelectorAll('ion-title[role="heading"]')].map(
        (heading) => heading.textContent,
      ),
    ).toEqual(
      [
        'SORT_PARAMETERS_BEFORE',
        'SORT_PARAMETERS_MEANWHILE',
        'SORT_PARAMETERS_AFTER',
      ].map((key) => harness.t(key)),
    );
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
    expect(cards()).toBe(4);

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
    const labels = (harness: SectionHarness<unknown>, card: number) =>
      [
        ...harness.element
          .querySelectorAll('ion-card')
          [card].querySelectorAll('ion-label'),
      ].map((label) => label.textContent.trim());

    async function render(): Promise<SectionHarness<SortParameterComponent>> {
      const harness = harnessOf(SortParameterComponent);
      await harness.render();
      return harness;
    }

    it('lists the fields of each phase in their order', async () => {
      const harness = await render();

      expect(labels(harness, 1)).toEqual(
        [
          'BREW_DATA_TEMPERATURE_TIME',
          'BREW_DATA_TIME',
          'BREW_DATA_COFFEE_BLOOMING_TIME',
          'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
        ].map((key) => harness.t(key)),
      );
    });

    it('stores a field moved with its buttons', async () => {
      const harness = await render();
      const buttons = harness.fixture.debugElement.queryAll(
        By.directive(ReorderButtonsComponent),
      );

      // The first field of the brew, moved one down.
      buttons[13].triggerEventHandler('moved', { from: 0, to: 1 });
      await until(
        () => harness.stored().brew_order.while.brew_temperature_time === 1,
      );
      await harness.settle();

      expect(harness.stored().brew_order.while).toEqual({
        brew_time: 0,
        brew_temperature_time: 1,
        coffee_blooming_time: 2,
        coffee_first_drip_time: 3,
      });
      expect(harness.stored().brew_order.before).toEqual(
        harness.initial.brew_order.before,
      );
      expect(labels(harness, 1).slice(0, 2)).toEqual(
        ['BREW_DATA_TIME', 'BREW_DATA_TEMPERATURE_TIME'].map((key) =>
          harness.t(key),
        ),
      );
    });

    it('stores a field dragged to its place', async () => {
      const harness = await render();
      const complete = jasmine.createSpy('complete');

      harness.fixture.debugElement
        .queryAll(By.css('ion-reorder-group'))[2]
        .triggerEventHandler('ionReorderEnd', {
          detail: { from: 1, to: 0, complete },
        });
      await until(
        () => harness.stored().brew_order.after.coffee_concentration === 0,
      );

      expect(complete).toHaveBeenCalledOnceWith();
      expect(harness.stored().brew_order.after.coffee_type).toBe(1);
    });

    it('reports an order that could not be stored and shows the stored one again', async () => {
      const harness = await render();
      harness.db.failingWrites.add('SETTINGS');
      const shown = StorageClass.getMessagesShown();
      const before = labels(harness, 2);

      harness.fixture.debugElement
        .queryAll(By.directive(ReorderButtonsComponent))[17]
        .triggerEventHandler('moved', { from: 0, to: 1 });
      await until(() => StorageClass.getMessagesShown() > shown);
      await harness.settle();

      expect(labels(harness, 2)).toEqual(before);
      expect(harness.stored().brew_order.after).toEqual(
        harness.initial.brew_order.after,
      );
    });
  });
});
