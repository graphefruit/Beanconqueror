import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Platform } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';
import { NgxStarsComponent } from 'ngx-stars';

import { GreenBean } from '../../../../classes/green-bean/green-bean';
import { Settings } from '../../../../classes/settings/settings';
import { TransformDateDirective } from '../../../../directive/transform-date';
import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { FakeValuePickerPort } from '../../../../test-utils/fake-value-picker-port';
import { PhotoAddComponent } from '../../../photo-add/photo-add.component';
import { GreenBeanGeneralInformationComponent } from '../green-bean-general-information.component';

describe('GreenBeanGeneralInformationComponent', () => {
  let component: GreenBeanGeneralInformationComponent;
  let fixture: ComponentFixture<GreenBeanGeneralInformationComponent>;
  let settings: Settings;
  let valuePicker: FakeValuePickerPort;
  let onDevice: boolean;

  beforeEach(() => {
    settings = new Settings();
    settings.date_format = 'DD.MM.YYYY';
    valuePicker = new FakeValuePickerPort();
    onDevice = false;

    TestBed.configureTestingModule({
      imports: [
        GreenBeanGeneralInformationComponent,
        TranslateModule.forRoot(),
      ],
      providers: [
        provideZonelessChangeDetection(),
        { provide: VALUE_PICKER_PORT, useValue: valuePicker },
        { provide: Platform, useValue: { is: () => onDevice } },
        { provide: SettingsStore, useValue: { settings: () => settings } },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    })
      // The photos of a green bean need the file system and play no part here.
      .overrideComponent(GreenBeanGeneralInformationComponent, {
        remove: { imports: [PhotoAddComponent] },
      });
  });

  async function open(fields: Partial<GreenBean> = {}): Promise<HTMLElement> {
    fixture = TestBed.createComponent(GreenBeanGeneralInformationComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput(
      'data',
      Object.assign(new GreenBean(), fields),
    );
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const dateField = () =>
    fixture.debugElement
      .query(By.directive(TransformDateDirective))
      .injector.get(TransformDateDirective);

  describe('the form', () => {
    it('starts from the green bean and leaves the fields nobody changed as they are', async () => {
      await open({ name: 'Sumatra', weight: 1000, rating: 3 });
      const before = JSON.stringify(component.data());

      expect(component.form.controls.name.value).toBe('Sumatra');
      expect(component.form.controls.weight.value).toBe(1000);
      expect(component.form.controls.rating.value).toBe(3);
      expect(JSON.stringify(component.data())).toBe(before);
    });

    it('writes a changed field into the green bean and shows the new rating', async () => {
      const element = await open({ name: 'Sumatra' });

      component.form.controls.name.setValue('Sumatra Mandheling');
      component.form.controls.note.setValue('wet hulled');
      component.form.controls.rating.setValue(4);
      await fixture.whenStable();

      expect(component.data().name).toBe('Sumatra Mandheling');
      expect(component.data().note).toBe('wet hulled');
      expect(component.data().rating).toBe(4);
      expect(element.querySelector('ion-badge').textContent.trim()).toBe('4');
    });

    it('starts again from another green bean it gets', async () => {
      await open({ name: 'Sumatra' });

      fixture.componentRef.setInput(
        'data',
        Object.assign(new GreenBean(), { name: 'Kenya' }),
      );
      await fixture.whenStable();

      expect(component.form.controls.name.value).toBe('Kenya');
    });

    it('fills the stars with the rating of the green bean it gets and of the slider', async () => {
      const stars = () =>
        fixture.debugElement
          .query(By.directive(NgxStarsComponent))
          .injector.get(NgxStarsComponent);
      await open();
      expect(stars().rating).toBe(0);

      fixture.componentRef.setInput(
        'data',
        Object.assign(new GreenBean(), { rating: 4 }),
      );
      await fixture.whenStable();
      expect(stars().rating).toBe(4);

      component.form.controls.rating.setValue(2);
      await fixture.whenStable();
      expect(stars().rating).toBe(2);
    });

    it('offers to finish only a stored green bean', async () => {
      const finished = (element: HTMLElement) =>
        element.querySelector('ion-checkbox:not([name])');
      expect(finished(await open())).toBeNull();

      const greenBean = new GreenBean();
      greenBean.config.uuid = 'stored';
      fixture.componentRef.setInput('data', greenBean);
      await fixture.whenStable();

      expect(finished(fixture.nativeElement as HTMLElement)).not.toBeNull();
    });

    it('shows the buy date in the date format of the settings', async () => {
      await open({ date: '2026-01-30T00:00:00.000Z' });

      expect(dateField().data).toBe('2026-01-30T00:00:00.000Z');
      expect(dateField().displayFormat).toBe('DD.MM.YYYY');
    });
  });

  describe('choosing the buy date', () => {
    const CHOSEN = new Date('2026-11-20T00:00:00.000Z');
    const click = (): Event => {
      const event = new Event('click');
      Object.defineProperty(event, 'target', {
        value: document.createElement('input'),
      });
      return event;
    };

    it('does nothing in the browser', async () => {
      await open({ date: '2026-01-01T00:00:00.000Z' });

      await component.chooseDate(click());

      expect(valuePicker.starts).toEqual([]);
      expect(component.data().date).toBe('2026-01-01T00:00:00.000Z');
    });

    describe('on a device', () => {
      beforeEach(async () => {
        onDevice = true;
        await open({ date: '2026-01-01T00:00:00.000Z' });
      });

      it('opens the picker on today and stores and shows the chosen date', async () => {
        valuePicker.answer = {
          ok: true,
          value: { kind: 'chosen', date: CHOSEN },
        };

        await component.chooseDate(click());
        await fixture.whenStable();

        expect(component.data().date).toBe('2026-11-20T00:00:00.000Z');
        expect(valuePicker.starts.length).toBe(1);
        expect(
          Math.abs(valuePicker.starts[0].getTime() - Date.now()),
        ).toBeLessThan(60_000);
        expect(dateField().data).toBe('2026-11-20T00:00:00.000Z');
      });

      it('empties the field once the date is cleared', async () => {
        valuePicker.answer = { ok: true, value: { kind: 'cleared' } };

        await component.chooseDate(click());

        expect(component.data().date).toBe('');
      });

      for (const answer of [
        { ok: true, value: { kind: 'cancelled' } },
        { ok: false, error: 'Activity destroyed' },
      ] as const) {
        it(`keeps the date when the pick is ${answer.ok ? 'cancelled' : 'failed'}`, async () => {
          valuePicker.answer = answer;

          await component.chooseDate(click());

          expect(component.data().date).toBe('2026-01-01T00:00:00.000Z');
        });
      }
    });
  });
});
