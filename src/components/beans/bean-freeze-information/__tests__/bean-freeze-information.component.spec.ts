import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { TransformDateDirective } from '../../../../directive/transform-date';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../../enums/beans/beanFreezingStorage';
import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { FakeValuePickerPort } from '../../../../test-utils/fake-value-picker-port';
import { BeanFreezeInformationComponent } from '../bean-freeze-information.component';

describe('BeanFreezeInformationComponent', () => {
  const STORED = '2026-01-01T00:00:00.000Z';
  const CHOSEN = new Date('2026-11-20T00:00:00.000Z');
  let component: BeanFreezeInformationComponent;
  let fixture: ComponentFixture<BeanFreezeInformationComponent>;
  let valuePicker: FakeValuePickerPort;
  let onDevice: boolean;
  let bean: Bean;

  const click = (): Event => {
    const event = new Event('click');
    Object.defineProperty(event, 'target', {
      value: document.createElement('input'),
    });
    return event;
  };

  beforeEach(async () => {
    valuePicker = new FakeValuePickerPort();
    onDevice = true;

    TestBed.configureTestingModule({
      imports: [BeanFreezeInformationComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: VALUE_PICKER_PORT, useValue: valuePicker },
        { provide: Platform, useValue: { is: () => onDevice } },
        {
          provide: SettingsStore,
          useValue: { settings: () => new Settings() },
        },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    });

    bean = new Bean();
    bean.frozenDate = STORED;
    bean.unfrozenDate = STORED;
    bean.frozenNote = 'Bottom drawer';
    fixture = TestBed.createComponent(BeanFreezeInformationComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', bean);
    await fixture.whenStable();
  });

  it('starts from the bean and leaves the fields nobody changed as they are', () => {
    const before = JSON.stringify(bean);

    expect(component.form.controls.frozenNote.value).toBe('Bottom drawer');
    expect(JSON.stringify(bean)).toBe(before);
  });

  it('writes the storage type and the note into the bean', () => {
    component.form.controls.frozenStorageType.setValue(
      BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
    );
    component.form.controls.frozenNote.setValue('Top drawer');

    expect(bean.frozenStorageType).toBe(
      BEAN_FREEZING_STORAGE_ENUM.VACUUM_SEALED,
    );
    expect(bean.frozenNote).toBe('Top drawer');
  });

  it('names its fields for the screen reader', () => {
    const element = fixture.nativeElement as HTMLElement;
    const labels = Array.from(
      element.querySelectorAll('ion-input, ion-select'),
      (field) => (field as { label?: string }).label,
    );

    expect(labels).toEqual([
      'BEAN_POPOVER_EDIT_FREEZE_DATE',
      'BEAN_POPOVER_EDIT_UNFREEZE_DATE',
      'BEAN_DATA_FROZEN_STORAGE_TYPE',
    ]);
    expect(element.querySelector('ion-label#frozenNote').textContent).toContain(
      'BEAN_DATA_FROZEN_NOTE',
    );
  });

  it('stores and shows the chosen freezing date', async () => {
    valuePicker.answer = { ok: true, value: { kind: 'chosen', date: CHOSEN } };

    await component.chooseDate(click(), 'frozenDate');
    await fixture.whenStable();

    expect(bean.frozenDate).toBe('2026-11-20T00:00:00.000Z');
    expect(bean.unfrozenDate).toBe(STORED);
    expect(
      fixture.debugElement
        .queryAll(By.directive(TransformDateDirective))[0]
        .injector.get(TransformDateDirective).data,
    ).toBe('2026-11-20T00:00:00.000Z');
  });

  it('empties the thawing date once it is cleared', async () => {
    valuePicker.answer = { ok: true, value: { kind: 'cleared' } };

    await component.chooseDate(click(), 'unfrozenDate');

    expect(bean.unfrozenDate).toBe('');
    expect(bean.frozenDate).toBe(STORED);
  });

  it('keeps both dates when the pick is cancelled', async () => {
    await component.chooseDate(click(), 'frozenDate');

    expect(bean.frozenDate).toBe(STORED);
    expect(valuePicker.starts.length).toBe(1);
  });

  it('in the browser stores the current time', async () => {
    onDevice = false;

    await component.chooseDate(click(), 'unfrozenDate');

    expect(
      Math.abs(new Date(bean.unfrozenDate).getTime() - Date.now()),
    ).toBeLessThan(60_000);
    expect(valuePicker.starts.length).toBe(0);
  });
});
