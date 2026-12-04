import { Type } from '@angular/core';
import { provideRouter } from '@angular/router';

import { NavController } from '@ionic/angular';
import { defineCustomElement as defineSegmentButton } from '@ionic/core/components/ion-segment-button.js';
import { defineCustomElement as defineSegment } from '@ionic/core/components/ion-segment.js';

import { StorageClass } from '../../../classes/storageClass';
import { ISettings } from '../../../interfaces/settings/iSettings';
import {
  SectionHarness,
  until,
} from '../../../test-utils/settings-section-harness';
import { BeanListViewParameterComponent } from '../bean-list-view-parameter/bean-list-view-parameter.component';
import { BeanManageParameterComponent } from '../bean-manage-parameter/bean-manage-parameter.component';

describe('bean parameter pages', () => {
  function harnessOf<T>(page: Type<T>): SectionHarness<T> {
    defineSegment();
    defineSegmentButton();
    const harness = new SectionHarness<T>(page, [
      provideRouter([]),
      { provide: NavController, useValue: {} },
    ]);
    harness.configure();
    return harness;
  }

  async function showVariety(harness: SectionHarness<unknown>): Promise<void> {
    harness
      .field<{ set(value: string): void }>('segment')
      .set('sortinformation');
    await harness.settle();
  }

  it('show the general parameters of the form in order, with the needed ones fixed', async () => {
    const harness = harnessOf(BeanManageParameterComponent);
    await harness.render();

    const names = harness.checkboxes().map((each) => each.textContent.trim());
    expect(names.length).toBe(21);
    expect(names[0]).toContain(harness.t('BEAN_DATA_NAME'));
    expect(names.at(-1)).toContain(harness.t('BREW_DATA_ATTACHMENTS'));
    const fixed = [...harness.element.querySelectorAll('ion-item')]
      .filter((item) => item.disabled)
      .map((item) => item.querySelector('.field-label').textContent);
    expect(fixed).toEqual(
      [
        'BEAN_DATA_NAME',
        'BEAN_DATA_ROASTER',
        'BEAN_DATA_ROASTING_DATE',
        'BEAN_DATA_WEIGHT',
      ].map((key) => harness.t(key)),
    );
    expect(
      [...harness.element.querySelectorAll('ion-title[role="heading"]')].map(
        (heading) => heading.textContent,
      ),
    ).toEqual([
      harness.t('BEAN_TAB_GENERAL_INFORMATION'),
      harness.t('BEAN_SORT_MORE_INFORMATION'),
    ]);
  });

  it('name each switch after its title and describe it with its explanation', async () => {
    const harness = harnessOf(BeanManageParameterComponent);
    await harness.render();
    const buyDate = harness
      .checkboxes()
      .find((each) =>
        each.textContent.includes(harness.t('BEAN_DATA_BUY_DATE')),
      );

    expect(buyDate.getAttribute('aria-label')).toBe(
      harness.t('BEAN_DATA_BUY_DATE'),
    );
    const described = harness.element.querySelector(
      `[id="${buyDate.getAttribute('aria-describedby')}"]`,
    );
    expect(described?.textContent.trim()).toBe(
      buyDate.querySelector('p').textContent.trim(),
    );
  });

  it('store a switched parameter of the form at once', async () => {
    const harness = harnessOf(BeanManageParameterComponent);
    await harness.render();
    const buyDate = harness
      .checkboxes()
      .find((each) =>
        each.textContent.includes(harness.t('BEAN_DATA_BUY_DATE')),
      );

    await harness.tap(buyDate);

    expect(harness.stored().bean_manage_parameters.buyDate).toBeTrue();
    expect(
      harness.stored().bean_visible_list_view_parameters.buyDate,
    ).toBeFalse();
  });

  it('report a switch that could not be stored and show the stored value again', async () => {
    const harness = harnessOf(BeanManageParameterComponent);
    await harness.render();
    harness.db.failingWrites.add('SETTINGS');
    const shown = StorageClass.getMessagesShown();
    const buyDate = harness
      .checkboxes()
      .find((each) =>
        each.textContent.includes(harness.t('BEAN_DATA_BUY_DATE')),
      );

    await harness.tap(buyDate);
    await until(() => StorageClass.getMessagesShown() > shown);
    await harness.settle();

    expect(StorageClass.getMessagesShown()).toBe(shown + 1);
    expect(buyDate.getAttribute('aria-checked')).toBe('false');
    expect(harness.stored().bean_manage_parameters.buyDate).toBeFalse();
  });

  it('show the variety parameters of the list once they are switched on', async () => {
    const harness = harnessOf(BeanListViewParameterComponent);
    await harness.render();
    expect(harness.checkboxes().length).toBe(20);
    await showVariety(harness);
    expect(harness.checkboxes().length).toBe(1);

    await harness.tap(harness.checkboxes()[0]);

    const stored: ISettings = harness.stored();
    expect(
      stored.bean_visible_list_view_parameters.bean_information,
    ).toBeTrue();
    expect(stored.bean_manage_parameters.bean_information).toBeFalse();
    expect(harness.checkboxes().length).toBe(13);
    expect(harness.checkboxes()[1].textContent).toContain(
      harness.t('BEAN_DATA_COUNTRY'),
    );
  });
});
